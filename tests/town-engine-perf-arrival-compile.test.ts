import assert from 'node:assert/strict';
import { createArrivalCompiler } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/arrival-compile';

/** The adapter only reads renderer.info and calls compileAsync; a stub keeps the test WebGL-free. */
function stubRenderer() {
  const calls: number[] = [];
  const renderer = {
    info: { programs: [] as unknown[], memory: { geometries: 1 } },
    compileAsync: (_scene: unknown, _camera: unknown) => {
      calls.push(performance.now());
      return Promise.resolve();
    },
  };
  return { renderer: renderer as unknown as Parameters<typeof createArrivalCompiler>[0], calls };
}

const scene = {} as never;
const camera = {} as never;

{
  const { renderer, calls } = stubRenderer();
  const compiler = createArrivalCompiler(renderer, scene, camera, { intervalMs: 100 });
  compiler.tick(0);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.length, 0, 'first tick must only seed the growth snapshot');
  assert.equal(compiler.stats().skipped, 1);
}

{
  const { renderer, calls } = stubRenderer();
  const compiler = createArrivalCompiler(renderer, scene, camera, { intervalMs: 100 });
  compiler.tick(0);
  renderer.info.programs!.push({} as never);
  compiler.tick(150);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.length, 1, 'growth must trigger one compileAsync');
  const after = compiler.stats();
  assert.equal(after.calls, 1);
  assert.equal(after.programs, 1);
}

{
  const { renderer, calls } = stubRenderer();
  const compiler = createArrivalCompiler(renderer, scene, camera, { intervalMs: 100 });
  compiler.tick(0);
  renderer.info.memory.geometries = 2;
  compiler.tick(150);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.length, 1, 'geometry growth must trigger a compile');
  compiler.dispose();
  renderer.info.memory.geometries = 3;
  compiler.tick(300);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.length, 1, 'dispose must stop scheduling');
  assert.equal(compiler.stats().disposed, true);
}

{
  const { renderer, calls } = stubRenderer();
  renderer.compileAsync = () => Promise.reject(new Error('context lost'));
  const compiler = createArrivalCompiler(renderer, scene, camera, { intervalMs: 100 });
  compiler.tick(0);
  renderer.info.programs!.push({} as never);
  compiler.tick(150);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(compiler.stats().skipped >= 1, true, 'rejections are counted, not thrown');
  assert.equal(calls.length, 0);
}

console.log('town-engine-perf-arrival-compile: ok');
