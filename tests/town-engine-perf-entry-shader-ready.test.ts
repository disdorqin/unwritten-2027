import { createEntryShaderReady } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/entry-shader-ready';

const surface = { isTexture: true, uuid: 'tex-1' };
const material = { map: surface, normalMap: { isTexture: true, uuid: 'tex-2' }, notATexture: {} };

function rendererStub(options: { parallel?: boolean; hangCompile?: boolean } = {}) {
  const state = {
    compiled: 0,
    asyncCompiled: 0,
    uploaded: [] as string[],
    programs: [{ isReady: () => true }, { isReady: () => true }],
  };
  const renderer = {
    extensions: { has: (name: string) => options.parallel !== false && name === 'KHR_parallel_shader_compile' },
    info: { programs: state.programs, memory: { geometries: 7 } },
    compile: () => { state.compiled += 1; },
    compileAsync: () => {
      state.asyncCompiled += 1;
      return options.hangCompile ? new Promise(() => {}) : Promise.resolve();
    },
    initTexture: (texture: { uuid: string }) => { state.uploaded.push(texture.uuid); },
  };
  const scene = {
    traverse(callback: (object: { material?: unknown }) => void) {
      callback({ material });
    },
  };
  const camera = { clone: () => ({ matrixAutoUpdate: true, updateMatrixWorld: () => {} }) };
  return { renderer, scene, camera, state };
}

const run = (name: string, fn: () => Promise<void>) => fn().then(
  () => { console.log(`ok ${name}`); },
  (error) => { console.error(`fail ${name}:`, error); process.exitCode = 1; },
);

await run('parallel preparation waits for readiness and uploads textures', async () => {
  const { renderer, scene, camera, state } = rendererStub();
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000, textureChunk: 1 });
  const stats = await ready.prepare();
  if (stats.supported !== 'parallel') throw new Error('expected parallel support');
  if (stats.phase !== 'ready') throw new Error(`phase ${stats.phase}`);
  if (state.asyncCompiled !== 1) throw new Error(`compileAsync ${state.asyncCompiled}`);
  if (state.compiled !== 0) throw new Error('sync compile used on parallel path');
  if (!state.uploaded.includes('tex-1') || !state.uploaded.includes('tex-2')) throw new Error('textures not uploaded');
  if (state.uploaded.length !== 2) throw new Error(`uploaded ${state.uploaded.length}`);
  if (stats.percent !== 100) throw new Error(`percent ${stats.percent}`);
});

await run('sync fallback is recorded when the extension is missing', async () => {
  const { renderer, scene, camera, state } = rendererStub({ parallel: false });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const stats = await ready.prepare();
  if (stats.supported !== 'sync-fallback') throw new Error('expected sync fallback');
  if (state.compiled !== 1) throw new Error(`sync compile ${state.compiled}`);
  if (state.asyncCompiled !== 0) throw new Error('compileAsync used without extension');
});

await run('cancel stops preparation before compiling', async () => {
  const { renderer, scene, camera, state } = rendererStub();
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 5000 });
  const pending = ready.prepare();
  ready.cancel();
  const stats = await pending;
  if (stats.phase !== 'cancelled') throw new Error(`phase ${stats.phase}`);
  if (state.asyncCompiled !== 0) throw new Error('compiled after cancel');
});

await run('deadline releases the wait with a timeout flag', async () => {
  const { renderer, scene, camera } = rendererStub({ hangCompile: true });
  const ready = createEntryShaderReady(renderer as never, scene as never, camera as never, { settleMs: 0, deadlineMs: 400 });
  const startedAt = performance.now();
  const stats = await ready.prepare();
  const elapsed = performance.now() - startedAt;
  if (stats.phase !== 'timeout' || !stats.timedOut) throw new Error(`phase ${stats.phase} timedOut ${stats.timedOut}`);
  if (elapsed > 2000) throw new Error(`deadline overrun ${elapsed}`);
});

console.log('town-engine-perf-entry-shader-ready: ok');
