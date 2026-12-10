import test from 'node:test';
import assert from 'node:assert/strict';
import { ChunkStreamPlanner, StreamingResources } from '../../src/client/engine/world/streaming';
import { SupportIndex } from '../../src/client/engine/physics/support';
import { decideCompile } from '../../src/client/engine/rendering/materials';
import { ActivityRegistry, findInteractable, type AnchorPositions } from '../../src/client/engine/interaction/activities';
import { initialPerfPolicy } from '../../tools/voxel-tavern/town-blockout/engine-perf/residency';
import type { Resource } from '../../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

const chunk = (id: string, west: number, east: number, coverageRequired = false) => ({
  owner: 'test', id, revision: 'r1', west, east, south: 0, north: 64, staticGeometry: true, coverageRequired,
});

test('streaming: coverage-required chunk never unloads even when far', () => {
  const planner = new ChunkStreamPlanner({ ...initialPerfPolicy, near: 32, middle: 64, far: 128, hysteresis: 8 });
  planner.register(chunk('covered', 10000, 10064, true));
  planner.register(chunk('normal', 10000, 10064, false));
  const plans = planner.plan({ east: 0, north: 0 });
  assert.equal(plans.find((p) => p.chunkId === 'covered')?.tier, 'far');
  assert.equal(plans.find((p) => p.chunkId === 'normal')?.tier, 'unloaded');
});

test('mobile visual distance bias selects a coarser tier without shrinking support or far coverage',()=>{
  const planner=new ChunkStreamPlanner({...initialPerfPolicy,near:128,middle:320,far:768,hysteresis:48});
  planner.register(chunk('mid',250,260));planner.register(chunk('far',730,740));planner.register(chunk('required',2000,2010,true));
  const foot={east:0,north:32};
  assert.equal(planner.observeChunk('test','mid',foot)?.tier,'middle');
  const base=planner.visualResidencyPolicy();planner.setVisualDistanceScale(.7);
  const mobile=planner.visualResidencyPolicy();assert.equal(mobile.near,96);assert.equal(mobile.middle,224);
  assert.equal(mobile.far,base.far);assert.equal(mobile.simulation,base.simulation);assert.equal(mobile.hysteresis,base.hysteresis);
  assert.equal(planner.observeChunk('test','mid',foot)?.tier,'far');assert.equal(planner.observeChunk('test','far',foot)?.tier,'far');
  assert.equal(planner.observeChunk('test','required',foot)?.tier,'far');
  assert.throws(()=>planner.setVisualDistanceScale(0));planner.setVisualDistanceScale(1);
  assert.equal(planner.visualDistanceScale(),1);assert.deepEqual(planner.visualResidencyPolicy(),base);
});

test('streaming: hysteresis prevents tier churn at boundary', () => {
  const policy = { ...initialPerfPolicy, near: 100, middle: 200, far: 400, hysteresis: 50 };
  let tier = ChunkStreamPlanner.residency(chunk('c', 80, 90), { east: 0, north: 32 }, 'near', policy).tier;
  assert.equal(tier, 'near'); // still within near+hysteresis
  tier = ChunkStreamPlanner.residency(chunk('c', 180, 190), { east: 0, north: 32 }, 'near', policy).tier;
  assert.equal(tier, 'middle'); // demoted past buffer
});

test('resources: pinned lease cannot be evicted; overshoot is reported', () => {
  let clockVal = 0;
  const resources = new StreamingResources<string>({
    cacheBytes: 100,
    frameBudget: { ms: 5, bytes: 100 },
    clock: { now: () => clockVal },
  });
  const res = (bytes: number): Resource<string> => ({ value: 'v', bytes, dispose: () => {} });
  assert.equal(resources.put('a', res(60)), true);
  const lease = resources.acquire('a');
  assert.ok(lease);
  assert.equal(resources.put('b', res(60)), false); // pinned a cannot be evicted
  lease!.release();
  // Enqueue a job whose run() advances the mock clock past the frame budget;
  // overshoot must be reported, not hidden (engine-perf BudgetQueue contract).
  resources.queue.enqueue({ id: 'slow', priority: 1, bytes: 0, estimatedMs: 0, run: () => { clockVal = 20; } });
  const drained = resources.drainFrame();
  assert.equal(drained.completed, 1);
  assert.ok(drained.overshootMs >= 15); // real overshoot not hidden
});

test('A35 frame queue runs real synchronous scene-stage tasks under frame budget and cancels stale work', async () => {
  const resources = new StreamingResources<string>({
    cacheBytes: 1024,
    frameBudget: { ms: 2, bytes: 16 },
    clock: { now: () => 0 },
  });
  let ran = 0;
  const result = resources.scheduleFrameTask({ id: 'chunk-1:placement-1', priority: 100,
    bytes: 0, estimatedMs: 0.25, run: () => ++ran });
  assert.equal(ran, 0, 'staging is deferred until the host tick drains its budget queue');
  assert.equal(resources.pending, 1);
  const frame = resources.drainFrame();
  assert.equal(frame.completed, 1);
  assert.equal(await result, 1);
  assert.equal(resources.lastFrameBudgetResult?.pending, 0);
  assert.equal(resources.frameBudgetSummary.completed, 1);
  assert.equal(resources.frameBudgetSummary.samples, 1);

  const controller = new AbortController();
  const stale = resources.scheduleFrameTask({ id: 'stale-placement', priority: 1,
    bytes: 0, estimatedMs: 0.25, signal: controller.signal, run: () => ++ran });
  controller.abort();
  await assert.rejects(stale, (error: Error) => error.name === 'AbortError');
  assert.equal(resources.pending, 0, 'cancelled work is removed from the queue');
  resources.drainFrame();
  assert.equal(ran, 1, 'cancelled stale work never runs after a later frame drain');
  resources.clear();
});

test('physics: support query returns highest walkable surface, never drives state', () => {
  const idx = new SupportIndex();
  idx.insert({ id: 'ground', canonicalId: 'uw:ground', footprint: { west: 0, east: 10, south: 0, north: 10 }, topH: 0, bottomH: -0.4, walkable: true });
  idx.insert({ id: 'step', canonicalId: 'uw:step', footprint: { west: 2, east: 4, south: 2, north: 4 }, topH: 0.5, bottomH: 0.4, walkable: true });
  idx.insert({ id: 'deco', canonicalId: 'uw:deco', footprint: { west: 2, east: 4, south: 2, north: 4 }, topH: 99, bottomH: 98, walkable: false });
  const hit = idx.query({ east: 3, north: 3, heightH: 1.0, maxDrop: 2 });
  assert.equal(hit?.canonicalId, 'uw:step');
  assert.ok(Math.abs(hit!.drop - 0.5) < 1e-6);
  assert.equal(idx.findByCanonical('uw:ground')?.id, 'ground');
  assert.equal(idx.query({ east: 3, north: 3, heightH: 0.2, maxDrop: 2 })?.canonicalId, 'uw:ground');
});

test('rendering compile decisions are conservative', () => {
  const base = { chunk: 'c', material: 'm', staticGeometry: true, transparent: false, interactive: false, skinned: false };
  assert.equal(decideCompile('repeated-static', base), 'instance');
  assert.equal(decideCompile('fixed-static', base), 'merge');
  assert.equal(decideCompile('dynamic-interactive', base), 'passthrough');
  assert.equal(decideCompile('unresolved', base), 'passthrough');
  assert.equal(decideCompile('fixed-static', { ...base, transparent: true }), 'passthrough');
  assert.equal(decideCompile('fixed-static', { ...base, ineligibleReason: 'custom-shader' }), 'passthrough');
});

test('interaction: nearest in-range semantic binding maps to authority action', () => {
  const reg = new ActivityRegistry();
  reg.register({ semanticId: 'door.use', actionId: 'presence:tavern:door.toggle', radius: 1.5 });
  const anchors: AnchorPositions = new Map([['door.use', [3, 4, 1]]]);
  assert.equal(findInteractable(reg, anchors, 3.5, 4, 1)?.actionId, 'presence:tavern:door.toggle');
  assert.equal(findInteractable(reg, anchors, 10, 10, 1), null);
});
