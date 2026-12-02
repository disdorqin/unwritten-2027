import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Object3D} from 'three';
import {PerfEngine} from '../tools/voxel-tavern/town-blockout/engine-perf/core/engine';
import {meshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import type {ChunkDescriptor, MeshBuilder, MeshKey, RenderPort, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import {ThreeRenderPort} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-render-port';

type Data = {label: string; bytes: number};
type Gpu = {label: string; bytes: number};

const OWNER = 'warm-test';
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function chunk(id: string): ChunkDescriptor {
  return {id, revision: 'r1', owner: OWNER, west: -32, east: 32, south: -32, north: 32, staticGeometry: true, coverageRequired: false};
}

class Builder implements MeshBuilder<Data> {
  build(request: {key: MeshKey}): Promise<Resource<Data>> {
    const id = meshKey(request.key);
    return Promise.resolve({value: {label: id, bytes: 1024}, bytes: 1024, dispose: () => {}});
  }
}

class WarmPort implements RenderPort<Data, Gpu> {
  readonly shown = new Set<string>();
  readonly warmed: string[] = [];
  readonly deferred: {key: MeshKey; resolve: () => void; reject: (error: Error) => void}[] = [];
  warmError: Error | undefined;
  blockWarm = false;

  upload(key: MeshKey, data: Data): Resource<Gpu> {
    return {value: {label: data.label, bytes: data.bytes}, bytes: data.bytes, dispose: () => {}};
  }

  show(key: MeshKey): void {
    this.shown.add(meshKey(key));
  }

  hide(key: MeshKey): void {
    this.shown.delete(meshKey(key));
  }

  warm(key: MeshKey): Promise<void> | void {
    this.warmed.push(meshKey(key));
    if (this.warmError) return Promise.reject(this.warmError);
    if (!this.blockWarm) return;
    return new Promise<void>((resolve, reject) => this.deferred.push({key, resolve, reject}));
  }

  settle(index = 0): void {
    this.deferred[index]?.resolve();
  }
}

type Harness = {
  advance: (ms: number) => void;
  engine: PerfEngine<Data, Gpu>;
  port: WarmPort;
  errors: import('../tools/voxel-tavern/town-blockout/engine-perf/core/engine').PerfEngineError[];
  frame: () => {east: number; north: number; frameMs: number; nowMs: number; camera: unknown};
};

function harness(options: {blockWarm?: boolean; warmError?: Error; keepTiers?: boolean} = {}): Harness {
  let clock = 0;
  const port = new WarmPort();
  port.blockWarm = options.blockWarm === true;
  port.warmError = options.warmError;
  const errors: import('../tools/voxel-tavern/town-blockout/engine-perf/core/engine').PerfEngineError[] = [];
  const engine = new PerfEngine<Data, Gpu>({
    builder: new Builder(),
    port,
    cacheBytes: 4 * 1024 * 1024,
    warmTimeoutMs: 3000,
    keepTiers: options.keepTiers === true,
    now: () => clock,
    onError: (error) => errors.push(error),
  });
  return {advance: (ms) => { clock += ms; }, engine, port, errors, frame: () => ({east: 0, north: 0, frameMs: 16.7, nowMs: clock, camera: {id: 'camera'}})};
}

test('warm: a tier is not shown until its warm step settles, then the swap happens', async () => {
  const h = harness({blockWarm: true});
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame());
  await flush();

  const first = h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(first.uploadsCompleted, 1);
  assert.equal(first.shows, 0, 'the uploaded tier is still warming');
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);
  assert.equal(h.port.shown.size, 0);
  assert.equal(h.port.warmed.length, 1);
  assert.equal(h.engine.stats().warming, 1);

  h.port.settle();
  await flush();
  const second = h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(second.shows, 1);
  assert.equal(second.warmsCompleted, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
  assert.equal(h.engine.stats().warming, 0);
});

test('warm: with a louder tier already shown, the old tier stays until the new one warms', async () => {
  const h = harness({blockWarm: true});
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame());
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  h.port.settle();
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');

  // 173 m: middle is wanted, built and uploaded, but its warm is still pending.
  const demote = h.engine.prepareFrame({east: 205, north: 0, frameMs: 16.7, nowMs: 16, camera: {id: 'camera'}});
  assert.equal(demote.desired.middle, 1);
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near', 'old tier remains while the middle tier warms');
  assert.equal(h.port.shown.size, 1);
  assert.ok(h.port.shown.has(meshKey({owner: OWNER, id: 'a', revision: 'r1', tier: 'near'})));

  h.port.settle(1);
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'middle');
  assert.equal(h.port.shown.size, 1, 'the old tier is hidden when the new one takes over');
});

test('warm: a rejected warm step is fail-open and counted', async () => {
  const h = harness({warmError: new Error('link failed')});
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame());
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined, 'never shown while the warm promise is unsettled');
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near', 'a failed warm must still show the tier');
  assert.equal(h.engine.stats().warmFailures, 1);
  assert.equal(h.errors.filter((error) => error.stage === 'warm').length, 1);
});

test('warm: a stuck warm step times out fail-open instead of hiding the tier forever', async () => {
  const h = harness({blockWarm: true});
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame());
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), undefined);

  h.advance(3001);
  const late = h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(late.warmTimeouts, 1);
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
  assert.equal(h.engine.stats().warming, 0);
});

test('warm: keepTiers retains the previous tier resource across a swap', async () => {
  const h = harness({keepTiers: true});
  h.engine.register(chunk('a'));
  h.engine.prepareFrame(h.frame());
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'near');
  assert.equal(h.engine.stats().gpuBytes, 1024);

  h.engine.prepareFrame({east: 205, north: 0, frameMs: 16.7, nowMs: 16, camera: {id: 'camera'}});
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  await flush();
  h.engine.commitReady({ms: 16, bytes: 1024 * 1024});
  assert.equal(h.engine.visibleTier(OWNER, 'a'), 'middle');
  assert.equal(h.port.shown.size, 1, 'only the visible tier is shown');
  assert.equal(h.engine.stats().gpuBytes, 2048, 'the hidden near tier stays resident');
});

test('warm: three render port delegates makeDrawReady and stays inert without a hook', async () => {
  const scene = new Scene();
  const calls: {object: Object3D; camera: unknown}[] = [];
  const port = new ThreeRenderPort({
    scene,
    makeDrawReady: (object, camera) => {
      calls.push({object, camera});
    },
    compileObject: () => {
      calls.push({object: new Object3D(), camera: 'compile'});
    },
  });
  const object = new Object3D();
  const key: MeshKey = {owner: OWNER, id: 'a', revision: 'r1', tier: 'near'};
  const handle = port.upload(key, {object}).value;
  port.warm(key, handle, {id: 'camera'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.object, object);
  assert.deepEqual(calls[0]?.camera, {id: 'camera'});

  const plain = new ThreeRenderPort({scene});
  const other = new Object3D();
  assert.equal(plain.warm(key, plain.upload(key, {object: other}).value, {id: 'camera'}), undefined);
  assert.equal(other.visible, true, 'no hook means no make-draw-ready work at all');
});
