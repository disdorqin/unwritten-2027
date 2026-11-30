import test from 'node:test';
import assert from 'node:assert/strict';
import {PerfEngine} from '../tools/voxel-tavern/town-blockout/engine-perf/core/engine';
import {meshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import type {ChunkDescriptor, MeshBuilder, MeshKey, RenderPort, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

/**
 * Long-run residency behaviour, not a frame-rate claim. The point is to prove
 * that moving across the map for hundreds of frames does not grow the decoded
 * geometry cache, the live GPU set or the build count without bound, and that a
 * still-resident revision is never rebuilt when the player returns.
 */

type Data = {label: string; bytes: number; disposals: {count: number}};
type Gpu = {label: string; bytes: number; live: {count: number}};

const CELL = 32;
const BYTES = 200_000;

function gridChunk(x: number, y: number): ChunkDescriptor {
  return {
    owner: 'town',
    id: `c${x}_${y}`,
    revision: 'r1',
    west: x * CELL,
    east: (x + 1) * CELL,
    south: y * CELL,
    north: (y + 1) * CELL,
    staticGeometry: true,
    coverageRequired: false,
  };
}

class SoakBuilder implements MeshBuilder<Data> {
  readonly builds: MeshKey[] = [];
  readonly disposals = {count: 0};
  async build(request: {key: MeshKey}): Promise<Resource<Data>> {
    this.builds.push(request.key);
    const disposals = this.disposals;
    return {
      value: {label: meshKey(request.key), bytes: BYTES, disposals},
      bytes: BYTES,
      dispose: () => {
        disposals.count += 1;
      },
    };
  }
}

class SoakPort implements RenderPort<Data, Gpu> {
  readonly uploads: MeshKey[] = [];
  readonly live = {count: 0};
  readonly hidden: MeshKey[] = [];
  upload(key: MeshKey, data: Data): Resource<Gpu> {
    this.uploads.push(key);
    const live = this.live;
    live.count += 1;
    return {
      value: {label: data.label, bytes: data.bytes, live},
      bytes: data.bytes,
      dispose: () => {
        live.count -= 1;
      },
    };
  }
  show(): void {}
  hide(key: MeshKey): void {
    this.hidden.push(key);
  }
}

function makeEngine(chunks: ChunkDescriptor[], cacheBytes: number) {
  const builder = new SoakBuilder();
  const port = new SoakPort();
  const engine = new PerfEngine<Data, Gpu>({
    builder,
    port,
    cacheBytes,
    budget: {ms: 4, bytes: 4 * BYTES},
    maxBuildsPerFrame: 8,
    maxBuildsInFlight: 8,
  });
  for (const chunk of chunks) engine.register(chunk);
  return {engine, builder, port};
}

let now = 0;

async function frame(engine: PerfEngine<Data, Gpu>, east: number, north: number) {
  engine.prepareFrame({east, north, frameMs: 16, nowMs: now});
  now += 16;
  await new Promise(resolve => setImmediate(resolve));
  return engine.commitReady({ms: 4, bytes: 4 * BYTES});
}

test('a long walk keeps the decoded cache under its byte budget', async () => {
  const chunks: ChunkDescriptor[] = [];
  for (let y = 0; y < 4; y += 1) for (let x = 0; x < 6; x += 1) chunks.push(gridChunk(x, y));
  const budget = 8 * BYTES;
  const {engine, builder} = makeEngine(chunks, budget);

  // Bounce between the near and middle rings for 400 frames.
  for (let i = 0; i < 400; i += 1) {
    const east = (i % 12) * 10;
    const north = (i % 7) * 18;
    await frame(engine, east, north);
    const stats = engine.stats();
    assert.ok(stats.cpuBytes <= budget, `cache exceeded budget at frame ${i}: ${stats.cpuBytes}`);
  }

  const stats = engine.stats();
  assert.ok(builder.builds.length > chunks.length, 'the walk should have loaded several chunks');
  assert.ok(builder.disposals.count > 0, 'a bounded cache must have evicted something');
  assert.ok(stats.cpuBytes <= budget);
  engine.dispose();
});

test('bumping one revision rebuilds only that chunk', async () => {
  const chunks = [gridChunk(0, 0), gridChunk(1, 0)];
  const {engine, builder} = makeEngine(chunks, 8 * BYTES);

  for (let i = 0; i < 6; i += 1) await frame(engine, 16, 16);
  const otherBuilds = builder.builds.filter(key => key.id === 'c1_0').length;
  assert.equal(otherBuilds, 1, 'both chunks should have been built once');

  engine.register({...gridChunk(0, 0), revision: 'r2'});
  for (let i = 0; i < 4; i += 1) await frame(engine, 16, 16);

  const bumped = builder.builds.filter(key => key.id === 'c0_0' && key.revision === 'r2');
  assert.equal(bumped.length, 1, 'the bumped revision must rebuild exactly once');
  assert.equal(
    builder.builds.filter(key => key.id === 'c1_0').length,
    otherBuilds,
    'an unchanged revision must not be rebuilt because a neighbour changed',
  );
  engine.dispose();
});

test('the live GPU set stays bounded and dispose releases every resource', async () => {
  const chunks: ChunkDescriptor[] = [];
  for (let y = 0; y < 5; y += 1) for (let x = 0; x < 5; x += 1) chunks.push(gridChunk(x, y));
  const {engine, port, builder} = makeEngine(chunks, 6 * BYTES);

  let peak = 0;
  for (let i = 0; i < 200; i += 1) {
    await frame(engine, (i % 10) * 25, (i % 5) * 40);
    peak = Math.max(peak, port.live.count);
  }
  // Near + middle rings over a 32m grid can hold more than the cache budget,
  // but the live set must stay in the same order of magnitude, not grow with time.
  assert.ok(peak <= 48, `live GPU resources grew unexpectedly: ${peak}`);
  engine.dispose();
  assert.equal(port.live.count, 0, 'dispose must release every uploaded resource');
  assert.equal(builder.disposals.count, builder.builds.length, 'every decoded resource must be disposed');
});
