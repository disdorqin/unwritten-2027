import test from 'node:test';
import assert from 'node:assert/strict';
import {PerfEngine} from '../tools/voxel-tavern/town-blockout/engine-perf/core/engine';
import type {PerfEngineError} from '../tools/voxel-tavern/town-blockout/engine-perf/core/engine';
import {meshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import type {ChunkDescriptor, MeshBuilder, MeshKey, RenderPort, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

type Data = {label: string; bytes: number};
type Gpu = {label: string; bytes: number};

class FakeBuilder implements MeshBuilder<Data> {
  readonly calls: MeshKey[] = [];
  readonly pending = new Map<string, (resource: Resource<Data> | Promise<Resource<Data>>) => void>();
  manual = false;
  failOnce = new Set<string>();
  disposals = 0;
  bytesFor = new Map<string, number>();

  build(request: {key: MeshKey}): Promise<Resource<Data>> {
    this.calls.push(request.key);
    const id = meshKey(request.key);
    if (this.failOnce.has(id)) {
      this.failOnce.delete(id);
      return Promise.reject(new Error(`build failed: ${id}`));
    }
    if (!this.manual) return Promise.resolve(this.make(request.key));
    return new Promise((resolve) => this.pending.set(id, resolve));
  }

  make(key: MeshKey, bytes?: number): Resource<Data> {
    const id = meshKey(key);
    const size = bytes ?? this.bytesFor.get(id) ?? 1024;
    return {value: {label: id, bytes: size}, bytes: size, dispose: () => { this.disposals += 1; }};
  }

  resolve(key: MeshKey, bytes?: number): void {
    const resolve = this.pending.get(meshKey(key));
    if (!resolve) throw new Error(`nothing pending for ${meshKey(key)}`);
    this.pending.delete(meshKey(key));
    resolve(this.make(key, bytes));
  }
}

class FakePort implements RenderPort<Data, Gpu> {
  readonly shown = new Set<string>();
  readonly uploads: string[] = [];
  readonly hides: string[] = [];
  readonly uploaded = new Map<string, Gpu>();
  disposals = 0;
  failNext = false;

  upload(key: MeshKey, data: Data): Resource<Gpu> {
    this.uploads.push(meshKey(key));
    if (this.failNext) {
      this.failNext = false;
      throw new Error('upload failed');
    }
    return {
      value: {label: data.label, bytes: data.bytes},
      bytes: data.bytes,
      dispose: () => { this.disposals += 1; },
    };
  }

  show(key: MeshKey, resource: Gpu): void {
    this.shown.add(meshKey(key));
    this.uploaded.set(meshKey(key), resource);
  }

  hide(key: MeshKey): void {
    this.shown.delete(meshKey(key));
    this.hides.push(meshKey(key));
  }
}

const OWNER = 'test';

function chunk(id: string, revision = 'r1', extra: Partial<ChunkDescriptor> = {}): ChunkDescriptor {
  return {id, revision, owner: OWNER, west: -32, east: 32, south: -32, north: 32, staticGeometry: true, coverageRequired: false, ...extra};
}

function box(id: string, west: number, east: number, south: number, north: number, revision = 'r1'): ChunkDescriptor {
  return {id, revision, owner: OWNER, west, east, south, north, staticGeometry: true, coverageRequired: false};
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type Harness = {
  now: () => number;
  advance: (ms: number) => void;
  engine: PerfEngine<Data, Gpu>;
  builder: FakeBuilder;
  port: FakePort;
  frame: (east: number, north: number) => {east: number; north: number; frameMs: number; nowMs: number};
  errors: import('../tools/voxel-tavern/town-blockout/engine-perf/core/engine').PerfEngineError[];
};

function harness(): Harness {
  let clock = 0;
  const builder = new FakeBuilder();
  const port = new FakePort();
  const errors: import('../tools/voxel-tavern/town-blockout/engine-perf/core/engine').PerfEngineError[] = [];
  const engine = new PerfEngine<Data, Gpu>({
    builder,
    port,
    cacheBytes: 8 * 1024 * 1024,
    retryDelayMs: 5000,
    now: () => clock,
    onError: (error) => errors.push(error),
  });
  return {
    now: () => clock,
    advance: (ms) => { clock += ms; },
    engine,
    builder,
    port,
    errors,
    frame: (east, north) => ({east, north, frameMs: 16.7, nowMs: clock}),
  };
}

test('executor: near chunk is built asynchronously, uploaded under budget and shown', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  const plan = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(plan.desired.near, 1);
  assert.equal(plan.scheduled, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined, 'no drawable representation while the build is in flight');

  await flush();
  assert.equal(h.builder.calls.length, 1, 'builds are dispatched on a microtask, never inside the planner');
  const commit = h.engine.commitReady({ms: 16, bytes: 4 * 1024 * 1024});
  assert.equal(commit.uploadsCompleted, 1);
  assert.equal(commit.shows, 1);
  assert.equal(commit.uploadBytes, 1024);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
  assert.deepEqual(h.port.uploads, [meshKey({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'})]);
});

test('executor: replanning an unchanged foot starts no new work', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  const before = h.builder.calls.length;

  for (let i = 0; i < 5; i += 1) {
    const plan = h.engine.prepareFrame(h.frame(0, 0));
    assert.equal(plan.scheduled, 0);
  }
  assert.equal(h.builder.calls.length, before, 'a still foot must not rebuild geometry');
  assert.equal(h.engine.commitReady({ms: 16, bytes: 1024 * 1024}).shows, 0);
});

test('executor: 32 m hysteresis holds near, then demotion keeps the old tier until the replacement is ready', async () => {
  const h = harness();
  h.builder.manual = true;
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.builder.resolve({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'});
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');

  const held = h.engine.prepareFrame(h.frame(162, 0)); // 130 m: inside near + hysteresis
  assert.equal(held.desired.near, 1);
  assert.equal(held.scheduled, 0);

  const demote = h.engine.prepareFrame(h.frame(205, 0)); // 173 m: middle requested
  assert.equal(demote.desired.middle, 1);
  assert.equal(demote.scheduled, 1);
  const early = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(early.shows, 0);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near', 'never blank the chunk while middle builds');

  await flush();
  h.builder.resolve({owner: OWNER, id: 'a', revision: 'r1', tier: 'middle'});
  await flush();
  const swap = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(swap.shows, 1);
  assert.equal(swap.hides, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'middle');
  assert.deepEqual([...h.port.shown], [meshKey({owner: OWNER, id: 'a', revision: 'r1', tier: 'middle'})]);
  assert.equal(h.engine.stats().gpuBytes, 1024, 'the near tier is released after the swap');
});

test('executor: leaving the reach budget hides the chunk and reserves nothing', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');

  const plan = h.engine.prepareFrame(h.frame(4000, 0));
  assert.equal(plan.desired.unloaded, 1);
  const commit = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(commit.hides, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);
  assert.equal(h.port.shown.size, 0);
  assert.equal(h.engine.stats().gpuBytes, 0);
});

test('executor: upload budget splits work across frames instead of blowing the frame', async () => {
  const h = harness();
  const big = 600 * 1024;
  h.builder.bytesFor.set(meshKey({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'}), big);
  h.builder.bytesFor.set(meshKey({owner: OWNER, id: 'b', revision: 'r1', tier: 'near'}), big);
  h.engine.register(box('a', -32, 32, -32, 32));
  h.engine.register(box('b', 64, 128, -32, 32));
  const plan = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(plan.desired.near, 2);
  assert.equal(plan.scheduled, 2);
  await flush();

  const first = h.engine.commitReady({ms: 100, bytes: 700 * 1024});
  assert.equal(first.uploadsCompleted, 1);
  assert.equal(first.pendingUploads, 1);
  assert.equal(first.shows, 1);

  const second = h.engine.commitReady({ms: 100, bytes: 700 * 1024});
  assert.equal(second.uploadsCompleted, 1);
  assert.equal(second.pendingUploads, 0);
  assert.equal(second.shows, 1);
  assert.equal(h.port.shown.size, 2);
});

test('executor: a queued upload for a no-longer-wanted tier is pruned', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush(); // upload queued, not committed
  assert.equal(h.engine.stats().uploadsPending, 1);

  const plan = h.engine.prepareFrame(h.frame(4000, 0));
  assert.equal(plan.pruned, 1);
  const commit = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(commit.uploadsCompleted, 0);
  assert.equal(commit.pendingUploads, 0);
  assert.equal(h.port.uploads.length, 0);
});

test('executor: an aborted build result is disposed and never uploaded', async () => {
  const h = harness();
  h.builder.manual = true;
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  const key: MeshKey = {owner: OWNER, id: 'a', revision: 'r1', tier: 'near'};
  h.engine.prepareFrame(h.frame(4000, 0)); // prunes and aborts the in-flight build
  h.builder.resolve(key);
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.builder.disposals, 1, 'stale CPU geometry is disposed, not cached');
  assert.equal(h.port.uploads.length, 0);
});

test('executor: revision change releases the old representation before rebuilding', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');

  h.engine.register(chunk('a', 'r2'));
  assert.equal(h.port.shown.size, 0, 'revising a chunk hides its stale geometry immediately');
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);
  assert.equal(h.port.disposals, 1);

  const plan = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(plan.scheduled, 1);
  await flush();
  const commit = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(commit.shows, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
  assert.deepEqual([...h.port.shown], [meshKey({owner: OWNER, id: 'a', revision: 'r2', tier: 'near'})]);
});

test('executor: a demoted-then-returned chunk reuses cached CPU geometry', async () => {
  const h = harness();
  h.builder.manual = true;
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.builder.resolve({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'});
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});

  const callsAfterNear = h.builder.calls.length;
  h.engine.prepareFrame(h.frame(205, 0));
  await flush();
  h.builder.resolve({owner: OWNER, id: 'a', revision: 'r1', tier: 'middle'});
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});

  const back = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(back.scheduled, 0, 'the cached near tier is re-uploaded, not rebuilt');
  assert.equal(h.builder.calls.length, callsAfterNear + 1, 'only the middle tier was ever built');
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
});

test('executor: build failure is reported once, then retried after the delay', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.builder.failOnce.add(meshKey({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'}));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  assert.equal(h.errors.length, 1);
  assert.equal(h.errors[0]?.stage, 'build');
  assert.equal(h.engine.stats().failures, 1);

  const blocked = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(blocked.scheduled, 0, 'failed work waits out its retry delay');

  h.advance(6000);
  const retried = h.engine.prepareFrame(h.frame(0, 0));
  assert.equal(retried.scheduled, 1);
  await flush();
  const commit = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(commit.shows, 1);
});

test('executor: upload failure keeps the frame alive and falls back to the host', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.port.failNext = true;
  const commit = h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(commit.uploadsCompleted, 0);
  assert.equal(commit.failures.length, 1, 'a failed upload is reported, not counted as completed');
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);
  assert.equal(h.errors.at(-1)?.stage, 'upload');
});

test('executor: remove and dispose release every tracked resource', async () => {
  const h = harness();
  h.engine.register(chunk('a'));
  h.engine.register(box('b', 64, 128, -32, 32));
  h.engine.prepareFrame(h.frame(0, 0));
  await flush();
  h.engine.commitReady({ms: 100, bytes: 1024 * 1024});
  assert.equal(h.port.shown.size, 2);

  assert.equal(h.engine.remove(OWNER, 'a'), true);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);
  assert.equal(h.port.shown.size, 1);
  assert.equal(h.engine.remove(OWNER, 'missing'), false);

  h.engine.dispose();
  assert.equal(h.port.shown.size, 0);
  assert.equal(h.engine.stats().chunks, 0);
  assert.equal(h.engine.stats().gpuBytes, 0);
  assert.throws(() => h.engine.prepareFrame(h.frame(0, 0)), /disposed/);
  assert.equal(h.engine.stats().shown, 0);
});

test('executor: invalid input and same-revision re-registration are rejected', () => {
  const h = harness();
  assert.throws(() => h.engine.prepareFrame({east: Number.NaN, north: 0, frameMs: 16, nowMs: 0}), RangeError);
  h.engine.register(chunk('a'));
  assert.throws(() => h.engine.register(chunk('a')), /Duplicate chunk revision/);
});
