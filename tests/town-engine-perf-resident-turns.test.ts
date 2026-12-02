import test from 'node:test';
import assert from 'node:assert/strict';
import {PerfEngine} from '../tools/voxel-tavern/town-blockout/engine-perf/core/engine';
import {meshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import type {ChunkDescriptor, MeshBuilder, MeshKey, RenderPort, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

type Data = {label: string; bytes: number};
type Gpu = {label: string; bytes: number};

class Builder implements MeshBuilder<Data> {
  readonly calls: MeshKey[] = [];
  builds = 0;
  async build(request: {key: MeshKey}): Promise<Resource<Data>> {
    this.calls.push(request.key);
    this.builds += 1;
    return {value: {label: meshKey(request.key), bytes: 512}, bytes: 512, dispose: () => {}};
  }
}

class Port implements RenderPort<Data, Gpu> {
  readonly uploads: MeshKey[] = [];
  readonly shown = new Set<string>();
  readonly hidden = new Set<string>();
  upload(key: MeshKey, data: Data): Resource<Gpu> {
    this.uploads.push(key);
    return {value: {label: data.label, bytes: data.bytes}, bytes: data.bytes, dispose: () => {}};
  }
  show(key: MeshKey): void { this.shown.add(meshKey(key)); }
  hide(key: MeshKey): void { this.hidden.add(meshKey(key)); }
}

const chunk: ChunkDescriptor = {
  owner: 'town', id: 'plaza', revision: 'r1',
  west: 0, east: 64, south: 0, north: 64, staticGeometry: true, coverageRequired: false,
};

function makeEngine() {
  const builder = new Builder();
  const port = new Port();
  const engine = new PerfEngine<Data, Gpu>({
    builder,
    port,
    cacheBytes: 8 * 1024 * 1024,
    budget: {ms: 100, bytes: 8 * 1024 * 1024},
    maxBuildsPerFrame: 4,
    maxBuildsInFlight: 4,
  });
  engine.register(chunk);
  return {engine, builder, port};
}

type Camera = {yaw: number; pitch: number};
let now = 0;

async function frame(engine: PerfEngine<Data, Gpu>, east: number, north: number, camera: Camera) {
  engine.prepareFrame({east, north, frameMs: 16, nowMs: now, camera});
  now += 16;
  await new Promise(resolve => setImmediate(resolve));
  return engine.commitReady({ms: 100, bytes: 8 * 1024 * 1024});
}

test('resident static chunk: turning the camera never rebuilds or re-uploads', async () => {
  const {engine, builder, port} = makeEngine();
  for (let index = 0; index < 8; index++) await frame(engine, 32, 32, {yaw: 0, pitch: 0});
  const settled = engine.stats();
  assert.equal(settled.resident, 1);
  assert.equal(settled.shown, 1);
  assert.equal(builder.builds, 1);
  assert.equal(port.uploads.length, 1);
  assert.equal(settled.failures, 0);

  const builds = builder.builds;
  const uploads = port.uploads.length;
  // A full 360° turn in place, plus a small in-band jitter: the chunk stays
  // resident, so no build, upload, show or hide may be repeated.
  for (let step = 0; step < 240; step++) {
    const camera = {yaw: (step / 240) * Math.PI * 2, pitch: Math.sin(step / 17) * 0.4};
    const east = 32 + Math.sin(step / 5) * 0.4;
    const north = 32 + Math.cos(step / 7) * 0.4;
    await frame(engine, east, north, camera);
  }
  const after = engine.stats();
  assert.equal(builder.builds, builds);
  assert.equal(port.uploads.length, uploads);
  assert.equal(after.buildsCompleted, settled.buildsCompleted);
  assert.equal(after.uploadsCompleted, settled.uploadsCompleted);
  assert.equal(after.showCount, settled.showCount);
  assert.equal(after.hideCount, settled.hideCount);
  assert.equal(after.resident, 1);
  assert.equal(after.failures, 0);
});

test('resident static chunk: crossing into the next band rebuilds once, returning reuses it', async () => {
  const {engine, builder, port} = makeEngine();
  for (let index = 0; index < 8; index++) await frame(engine, 32, 32, {yaw: 0, pitch: 0});
  const near = engine.stats();
  assert.equal(near.resident, 1);
  const nearBuilds = builder.builds;

  // Walk far enough to leave the near band but stay inside the middle band.
  for (let index = 0; index < 12; index++) await frame(engine, 32 + 200, 32, {yaw: 0, pitch: 0});
  const middle = engine.stats();
  assert.equal(middle.resident, 1);
  assert.equal(builder.builds, nearBuilds + 1);
  assert.equal(port.uploads.length, 2);

  // Walk back: the near tier resource is either still cached or rebuilt once.
  for (let index = 0; index < 12; index++) await frame(engine, 32, 32, {yaw: 0, pitch: 0});
  const back = engine.stats();
  assert.equal(back.resident, 1);
  assert.equal(back.failures, 0);
  assert.ok(builder.builds <= nearBuilds + 2, `unexpected rebuild churn: ${builder.builds - nearBuilds}`);
});
