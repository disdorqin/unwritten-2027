import test from 'node:test';
import assert from 'node:assert/strict';
import * as pc from 'playcanvas';
import { bindStaticIrradiance, decodeIrradiancePixels, Q2ResourcePool } from '../../../src/client/engine/rendering/q2/baked-material';
import { observeDraws, observeDriverCalls, startGpuTimer } from '../../../tools/voxel-tavern/q2-gpu-harness-frame';

test('linear RGB8 scale decodes into linear half-floats including HDR and zero', () => {
  const sidecar = { texCoord: 1, encoding: 'linear RGB8', atlasSize: 1, linearScale: 255 / 64 };
  const bytes = new Uint8ClampedArray([0, 64, 128, 0]);
  assert.deepEqual([...decodeIrradiancePixels(sidecar, bytes)], [0, 0x3c00, 0x4000, 0x3c00]);
  assert.throws(() => decodeIrradiancePixels({ ...sidecar, linearScale: 65536 }, bytes));
  assert.throws(() => decodeIrradiancePixels({ ...sidecar, texCoord: 0 }, bytes));
});

test('concurrent resource loads share failure, retry once and release on last lease', async () => {
  const destroyed: object[] = [];
  const pool = new Q2ResourcePool<object>((item) => destroyed.push(item));
  let creates = 0;
  const get = () => pool.acquire('sha256/linear/sampler', async () => {
    if (++creates === 1) throw new Error('decode failed');
    return {};
  });
  const failures = await Promise.allSettled([get(), get()]);
  assert.ok(failures.every((r) => r.status === 'rejected'));
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(creates, 2);
  assert.equal(a.resource, b.resource);
  a.release();
  a.release();
  assert.deepEqual(destroyed, []);
  b.release();
  assert.deepEqual(destroyed, [a.resource]);
  const c = await get();
  assert.notEqual(c.resource, a.resource);
  c.release();
});

test('shared receiver survives out-of-order release and restores each original once', () => {
  const original = new pc.StandardMaterial();
  const mesh = { vertexBuffer: { format: { hasUv: (n: number) => n === 1 } } };
  const a = { mesh, material: original } as unknown as pc.MeshInstance;
  const b = { mesh, material: original } as unknown as pc.MeshInstance;
  const atlas = {} as pc.Texture;
  const releaseBoth = bindStaticIrradiance([a, b, a], atlas);
  const copy = a.material;
  assert.equal(copy, b.material);
  assert.equal((copy as pc.StandardMaterial).lightMapUv, 1);
  assert.equal((copy as pc.StandardMaterial).lightMap, atlas);
  const releaseA = bindStaticIrradiance([a], atlas);
  assert.throws(() => bindStaticIrradiance([a], {} as pc.Texture), /different binding/);
  releaseBoth(); releaseBoth();
  assert.equal(a.material, copy);
  assert.equal(b.material, original);
  releaseA();
  assert.equal(a.material, original);
});

test('ordinary WebGL draws include negative sentinel, omit zero submission and restore inherited method', () => {
  class Device {
    isWebGL2 = true;
    _drawCallsPerFrame = 0;
    draw(_p: object, _index: unknown, _n?: number) { this._drawCallsPerFrame++; }
  }
  const raw = new Device();
  const finish = observeDraws(raw as unknown as pc.GraphicsDevice);
  for (const n of [-1, undefined, 2, 0]) raw.draw({ type: pc.PRIMITIVE_TRIANGLES, count: 9 }, null, n);
  assert.deepEqual(finish(), { draws: 3, triangles: 12, submittedInstancesAcrossPasses: 4 });
  assert.equal(Object.hasOwn(raw, 'draw'), false);
});

test('driver scope teardown preserves a newer observer after repeated stop', () => {
  class Context { compileShader() {} }
  const gl = new Context();
  const device = { gl } as unknown as pc.GraphicsDevice;
  const old = observeDriverCalls(device);
  old();
  const current = observeDriverCalls(device);
  old();
  gl.compileShader();
  assert.equal(current().compile.calls, 1);
  assert.equal(Object.hasOwn(gl, 'compileShader'), false);
});

test('GPU query can be abandoned before ending or read repeatedly without double delete', async () => {
  const calls: string[] = [];
  const gl = {
    getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }),
    getQuery: () => null, createQuery: () => ({}), beginQuery: () => { calls.push('begin'); },
    endQuery: () => { calls.push('end'); }, deleteQuery: () => { calls.push('delete'); },
    isContextLost: () => false, getParameter: () => false, QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4,
    getQueryParameter: (_query: object, id: number) => id === 3 ? true : 1e6,
  };
  const device = { gl } as unknown as pc.GraphicsDevice;
  const abandoned = startGpuTimer(device);
  abandoned.dispose(); abandoned.dispose();
  assert.equal(await abandoned()(), null);
  const sample = startGpuTimer(device);
  const read = sample();
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]);
  sample.dispose();
  assert.deepEqual(calls, ['begin','end','delete','begin','end','delete']);
});
