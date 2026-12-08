import assert from 'node:assert/strict';
import test from 'node:test';
import { runInThisContext } from 'node:vm';
import { Asset, EventHandler, type Application } from 'playcanvas';
import { profileAssetRoute } from '../../../tools/voxel-tavern/q2-gpu-harness-route';

/** Synthetic deterministic rAF only tests route sequencing and accounting. */
async function withFrames<T>(run: () => Promise<T>): Promise<T> {
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  let t = 0;
  const define = (name: string, value: unknown) => {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  };
  define('document', Object.assign(new EventTarget(), { hidden: false }));
  define('requestAnimationFrame', (fn: (t: number) => void) => {
    queueMicrotask(() => { t += 20; fn(t); });
    return 1;
  });
  try { return await run(); } finally {
    for (const [key, d] of descriptors) {
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('manual-render frame identity, GPU source frame, actual return and release evidence', async () => {
  let guest = false, visits = 0, leaves = 0, submissions = 0;
  const runs = await withFrames(() => profileAssetRoute({
    app: {} as Application, sessionId: 'synthetic', conditionId: 'fixture', iteration: 3, steady: true, roundtrips: true,
    homeAnchor: () => guest ? '' : 'a',
    visit: async () => { assert.equal(guest, false); guest = true; visits++; return { anchor: 'b' }; },
    leave: async () => { assert.equal(guest, true); guest = false; leaves++; return { anchor: 'a', releases: [{ resource: 'b' }] }; },
    pose() {}, render() { submissions++; return { draws: guest ? 9 : 5 }; }, memory: () => ({ gpuBytes: guest ? 200 : 32 }),
    beginGpuTimer: () => () => async () => 7,
  }));
  assert.equal(visits, 5);
  assert.equal(leaves, 5);
  assert.ok(submissions >= 3240);
  assert.equal(runs[0]?.active.count, 120);
  assert.equal(runs[1]?.active.gpuMs?.count, 4);
  assert.ok((runs[2]?.active.frameMs?.sum ?? 0) >= 60_000);
  for (const run of runs.slice(3)) {
    assert.deepEqual(run.trip, { from: 'a', via: 'b', returnedTo: 'a' });
    assert.equal(run.retainedDelta.gpuBytes, 0);
    assert.equal(run.memory[1]?.checkpoint, 'occupied');
    assert.equal(run.memory[1]?.gpuBytes, 200);
    assert.equal(run.releases?.[0]?.resource, 'b');
  }
});

test('failed host return runs cleanup and cannot report a successful roundtrip', async () => {
  let disposed = 0;
  await assert.rejects(withFrames(() => profileAssetRoute({
    app: {} as Application, sessionId: 'synthetic', conditionId: 'fixture', iteration: 1, roundtrips: true,
    homeAnchor: () => 'a', visit: async () => ({ anchor: 'b' }), leave: async () => ({ anchor: 'b' }),
    disposeVisit: async () => { disposed++; }, memory: () => ({}), pose() {}, render: () => ({}),
  })), /not restored/);
  assert.equal(disposed, 1);
});

test('formal CLI sampler pairs prior CPU/draw counters and detaches real engine event handles', async () => {
  const cliPath = '../../../tools/asset-pipeline/optimization/q2/q2-ab-route.mjs';
  const { beginWindow } = await import(cliPath);
  const asset = new Asset('fixture', 'container');
  const app = Object.assign(new EventHandler(), {
    frame: 1, stats: { frameTime: 13, cpuUpdateTime: 2, cpuRenderTime: 3, vramTotalBytes: 17, drawCallCount: 32 },
    assets: Object.assign(new EventHandler(), { list: () => [asset] }),
  });
  const slice = { host: { app }, containers: { loadedCount: 1, loadedResourceBytes: 20 }, streaming: { frameBudgetSummary: { samples: 2 } } };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const root = { __uw4Slice: slice } as { __uw4Slice: typeof slice; __q2RouteWindow?: { activeMs(): number; finish(): Promise<{
    frames: { frame: number; frameMs: number; phase: string; cpuRenderMs: number; draws: number }[]; releases: { resource: string }[] }> } };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: root });
  try {
    await withFrames(async () => {
      // Playwright serializes this function into the page without its lexical scope.
      await beginWindow({ evaluate: (fn: () => void) => runInThisContext('(' + fn.toString() + ')()') });
      app.fire('frameend');
      app.frame++;
      Object.assign(app.stats, { frameTime: 16, cpuRenderTime: 8, drawCallCount: 21 });
      asset.fire('unload');
      app.fire('frameend');
      assert.equal(root.__q2RouteWindow!.activeMs(), 16);
      document.dispatchEvent(new Event('visibilitychange'));
      const finished = root.__q2RouteWindow!.finish();
      app.frame++;
      Object.assign(app.stats, { frameTime: 1410, drawCallCount: 38 });
      app.fire('frameend');
      const window = await finished;
      assert.deepEqual(window.frames.map(f => [f.frame, f.frameMs, f.phase, f.cpuRenderMs, f.draws]),
        [[1, 16, 'active', 3, 21], [2, 1410, 'recovering', 8, 38]]);
      assert.deepEqual(window.releases, [{ resource: 'container/' + asset.id }]);
      assert.equal(root.__q2RouteWindow, undefined);
      assert.equal(app.hasEvent('frameend'), false);
    });
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
