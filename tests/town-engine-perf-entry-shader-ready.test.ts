import { createEntryShaderReady } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/entry-shader-ready';

/**
 * F-F06 entry readiness state machine: single flight, deadline, cancel/retry,
 * generation isolation and "ready only when every program is really ready".
 */

type Program = { isReady?: () => boolean };

const textureA = { isTexture: true, uuid: 'tex-1' };
const textureB = { isTexture: true, uuid: 'tex-2' };
const material = { map: textureA, normalMap: textureB, notATexture: {} };

function stub(options: {
  parallel?: boolean;
  programs?: Program[];
  compileAsync?: (state: StubState) => Promise<void>;
  compile?: (state: StubState) => void;
  geometries?: (state: StubState) => number;
  lights?: number;
  initTexture?: (texture: { uuid: string }, state: StubState) => void;
} = {}) {
  const state: StubState = {
    geometries: 7,
    compiled: 0,
    asyncCompiled: 0,
    uploaded: [] as string[],
    programs: options.programs ?? [{ isReady: () => true }],
  };
  const renderer = {
    extensions: { has: (name: string) => options.parallel !== false && name === 'KHR_parallel_shader_compile' },
    info: {
      programs: state.programs,
      get memory() { return { geometries: options.geometries ? options.geometries(state) : state.geometries }; },
    },
    compile: (stateArg: StubState) => { state.compiled += 1; options.compile?.(stateArg ?? state); },
    compileAsync: () => {
      state.asyncCompiled += 1;
      return options.compileAsync ? options.compileAsync(state) : Promise.resolve();
    },
    initTexture: (texture: { uuid: string }) => {
      if (options.initTexture) options.initTexture(texture, state);
      else state.uploaded.push(texture.uuid);
    },
  };
  const scene = {
    traverse(callback: (object: { material?: unknown; isLight?: boolean; visible?: boolean }) => void) {
      callback({ material });
      for (let i = 0; i < (options.lights ?? 1); i += 1) callback({ isLight: true, visible: true });
    },
  };
  const camera = { clone: () => ({ matrixAutoUpdate: true, updateMatrixWorld: () => {} }) };
  return { renderer, scene, camera, state };
}

type StubState = { geometries: number; compiled: number; asyncCompiled: number; uploaded: string[]; programs: Program[] };

const run = (name: string, fn: () => Promise<void>) => fn().then(
  () => { console.log(`ok ${name}`); },
  (error) => { console.error(`fail ${name}:`, error); process.exitCode = 1; },
);

const waitFor = async (predicate: () => boolean, timeoutMs = 3000) => {
  const startedAt = performance.now();
  while (!predicate()) {
    if (performance.now() - startedAt > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

await run('parallel preparation is ready only after every program reports ready', async () => {
  const { renderer, scene, camera, state } = stub();
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000, textureChunk: 1 });
  const stats = await ready.prepare();
  if (stats.phase !== 'ready') throw new Error(`phase ${stats.phase}`);
  if (!stats.hardDeadline) throw new Error('parallel run must advertise a hard deadline bound');
  if (state.asyncCompiled !== 1) throw new Error(`compileAsync ${state.asyncCompiled}`);
  if (state.compiled !== 0) throw new Error('sync compile used on the parallel path');
  if (state.uploaded.length !== 2) throw new Error(`uploaded ${state.uploaded.length}`);
  if (stats.programsPending !== 0) throw new Error(`pending ${stats.programsPending}`);
  if (stats.percent !== 100) throw new Error(`percent ${stats.percent}`);
});

await run('a second prepare joins the in-flight run instead of starting another', async () => {
  const { renderer, scene, camera, state } = stub();
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const first = ready.prepare();
  const second = ready.prepare();
  if (first !== second) throw new Error('duplicate prepare started a second run');
  const stats = await first;
  if (stats.runs !== 1) throw new Error(`runs ${stats.runs}`);
  if (state.asyncCompiled !== 1) throw new Error(`compileAsync ${state.asyncCompiled}`);
});

await run('programs that are not ready end the run as timeout, never ready', async () => {
  const { renderer, scene, camera } = stub({ programs: [{ isReady: () => false }] });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000, linkWaitMs: 150 });
  const stats = await ready.prepare();
  if (stats.phase !== 'timeout' || !stats.timedOut) throw new Error(`phase ${stats.phase} timedOut ${stats.timedOut}`);
  if (stats.programsPending !== 1) throw new Error(`pending ${stats.programsPending}`);
  if (stats.percent === 100) throw new Error('timeout must not report 100 percent');
});

await run('compile failure is reported as failed and retry can reach ready', async () => {
  let fail = true;
  const { renderer, scene, camera } = stub({
    compileAsync: () => (fail ? Promise.reject(new Error('link boom')) : Promise.resolve()),
  });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const first = await ready.prepare();
  if (first.phase !== 'failed' || first.lastError !== 'link boom') throw new Error(`first ${first.phase} ${first.lastError}`);
  fail = false;
  ready.reset();
  const second = await ready.prepare();
  if (second.phase !== 'ready') throw new Error(`retry ${second.phase}`);
});

await run('a superseded late compile resolution cannot flip the next run to ready', async () => {
  let releaseFirst: (() => void) | undefined;
  let calls = 0;
  const { renderer, scene, camera } = stub({
    compileAsync: () => {
      calls += 1;
      if (calls === 1) return new Promise<void>((resolve) => { releaseFirst = resolve; });
      return Promise.resolve();
    },
  });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 150, linkWaitMs: 100 });
  const first = await ready.prepare();
  if (first.phase !== 'timeout') throw new Error(`first ${first.phase}`);
  ready.reset();
  const second = await ready.prepare();
  if (second.phase !== 'ready') throw new Error(`second ${second.phase}`);
  releaseFirst?.();
  await new Promise((resolve) => setTimeout(resolve, 120));
  const after = ready.stats();
  if (after.phase !== 'ready' || after.timedOut) throw new Error(`late resolve changed stats to ${after.phase}/${after.timedOut}`);
});

await run('cancel during compile resolves cancelled and late work stays inert', async () => {
  let release: (() => void) | undefined;
  const { renderer, scene, camera, state } = stub({
    compileAsync: () => new Promise<void>((resolve) => { release = resolve; }),
  });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const pending = ready.prepare();
  await waitFor(() => state.asyncCompiled === 1);
  ready.cancel();
  const stats = await pending;
  if (stats.phase !== 'cancelled' || !stats.cancelled) throw new Error(`phase ${stats.phase} cancelled ${stats.cancelled}`);
  release?.();
  await new Promise((resolve) => setTimeout(resolve, 80));
  if (ready.stats().phase !== 'cancelled') throw new Error(`late compile changed phase to ${ready.stats().phase}`);
});

await run('a changing scene keeps the entry wait unsettled until the deadline', async () => {
  const { renderer, scene, camera } = stub({ geometries: (state) => { state.geometries += 1; return state.geometries; } });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 300, deadlineMs: 600 });
  const stats = await ready.prepare();
  if (stats.phase !== 'timeout') throw new Error(`phase ${stats.phase}`);
});

await run('streaming new content during compile triggers a bounded second round', async () => {
  let compiledOnce = false;
  const { renderer, scene, camera } = stub({
    compileAsync: (state) => {
      if (!compiledOnce) { compiledOnce = true; state.geometries += 2; }
      return Promise.resolve();
    },
  });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000, maxRounds: 2 });
  const stats = await ready.prepare();
  if (stats.phase !== 'ready') throw new Error(`phase ${stats.phase}`);
  if (stats.runs !== 1) throw new Error(`runs ${stats.runs}`);
  if (stats.rounds < 2) throw new Error(`rounds ${stats.rounds}`);
  if (stats.programsPending !== 0) throw new Error(`pending ${stats.programsPending}`);
});

await run('texture upload failure is failed, not a partial ready', async () => {
  const { renderer, scene, camera } = stub({ initTexture: () => { throw new Error('texture boom'); } });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const stats = await ready.prepare();
  if (stats.phase !== 'failed' || stats.lastError !== 'texture boom') throw new Error(`phase ${stats.phase} ${stats.lastError}`);
  if (stats.uploaded !== 0) throw new Error(`uploaded ${stats.uploaded}`);
});

await run('sync fallback is recorded and does not claim a hard deadline', async () => {
  const { renderer, scene, camera, state } = stub({ parallel: false });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const stats = await ready.prepare();
  if (stats.supported !== 'sync-fallback') throw new Error('expected sync fallback');
  if (stats.hardDeadline) throw new Error('sync fallback cannot honour a hard deadline');
  if (state.compiled !== 1 || state.asyncCompiled !== 0) throw new Error(`sync ${state.compiled} async ${state.asyncCompiled}`);
});

await run('reset clears a finished timeout so a later run starts clean', async () => {
  const { renderer, scene, camera } = stub({ compileAsync: () => new Promise<void>(() => {}) });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 120, linkWaitMs: 60 });
  const first = await ready.prepare();
  if (first.phase !== 'timeout') throw new Error(`first ${first.phase}`);
  ready.reset();
  const cleared = ready.stats();
  if (cleared.timedOut || cleared.phase !== 'idle' || cleared.percent !== 0) {
    throw new Error(`reset left ${cleared.phase}/${cleared.timedOut}/${cleared.percent}`);
  }
});

console.log('town-engine-perf-entry-shader-ready: ok');
