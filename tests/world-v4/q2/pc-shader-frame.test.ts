import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunks, type GraphicsDevice, type Shader } from 'playcanvas';
import {
  createPcFrameCompilePort, createPcWebglPrecompilePort, observePcShaderFrame, readPcCapabilities,
  specsFromSceneMaterials,
} from '../../../src/client/engine/rendering/q2/pc-shader-adapter';
import { buildVariantSignature } from '../../../src/client/engine/rendering/q2/shader-variants';

const variant = buildVariantSignature({
  materialId: 'oak', lightCount: 0, shadows: false, vertexFeatures: [], textureSlots: [],
});
function glFixture() {
  const queries: number[] = [];
  let complete = false;
  const raw = {
    on() {}, once() {},
    isWebGL2: true, isWebGPU: false, _drawCallsPerFrame: 0,
    gl: {
      LINK_STATUS: 1,
      isContextLost: () => false,
      getExtension: (name: string) => name.startsWith('KHR') ? { COMPLETION_STATUS_KHR: 2 } : null,
      getProgramParameter: (_program: object, token: number) => { queries.push(token); return token === 1 || complete; },
    },
    shader: { id: 3, name: 'fixture', impl: { glProgram: {} } },
    draw(..._args: unknown[]) { this._drawCallsPerFrame++; },
  };
  return { raw, device: raw as unknown as GraphicsDevice, queries, complete: () => { complete = true; } };
}

test('engine version, per-language installed chunk sources and material overrides are independent', () => {
  const { device } = glFixture();
  ShaderChunks.get(device, 'glsl').set('test', 'float test;');
  const caps = readPcCapabilities(device);
  assert.equal(caps.engineVersion, '2.24.3');
  assert.equal(caps.shaderChunksVersion, '2.24');
  assert.equal(caps.versionMatchesLock, true);
  assert.equal(caps.glslChunksDeclared, true);
  assert.equal(caps.wgslChunksDeclared, false);
  const [spec] = specsFromSceneMaterials([{
    materialId: 'custom', customChunks: true, lightCount: 0, vertexFeatures: [], textureSlots: [], shadows: false,
  }], caps);
  assert.equal(spec.glslChunksDeclared, undefined);
  assert.equal(spec.shaderChunksVersion, undefined);
});

test('WebGL frame sees each issued shader/program, deduplicates calls and waits for KHR before LINK_STATUS', async () => {
  const fix = glFixture();
  const originalDraw = fix.raw.draw;
  const observer = observePcShaderFrame(fix.device, 21);
  fix.raw.draw();
  fix.raw.draw();
  fix.raw.shader = { id: 4, name: 'other', impl: { glProgram: {} } };
  fix.raw.draw();
  observer.finish();
  const result = observer.results();
  await Promise.resolve();
  assert.deepEqual(fix.queries, [2, 2]);
  assert.equal(fix.raw.draw, originalDraw);
  fix.complete();
  const rows = await result;
  assert.deepEqual(rows.map((row) => [row.frame, row.shaderId, row.draws, row.source, row.linkStatus]), [
    [21, 3, 2, 'webgl2-link-status', true], [21, 4, 1, 'webgl2-link-status', true],
  ]);
  const port = createPcFrameCompilePort(fix.device, () => ({
    frame: 22, expectedVariantKey: rows[0].variantKey, evidence: Promise.resolve(rows),
  }));
  const attempt = port.beginCompile(variant, 'glsl');
  await Promise.resolve();
  assert.equal(port.poll(attempt), 'failed');
});

test('precompile dispatch uses the returned shader only and does not query LINK_STATUS while pending', () => {
  const fix = glFixture();
  const port = createPcWebglPrecompilePort(fix.device, () => ({ ...fix.raw.shader, device: fix.device }) as unknown as Shader);
  const attempt = port.beginCompile(variant, 'glsl');
  assert.equal(port.poll(attempt), 'pending');
  assert.deepEqual(fix.queries, [2]);
  fix.complete();
  assert.equal(port.poll(attempt), 'complete');
  assert.equal(port.evidence(attempt).linkStatus, true);
  assert.deepEqual(fix.queries, [2, 2, 1]);
  port.release(attempt);
  assert.equal(port.poll(attempt), 'failed');
});

test('WebGPU requires the command buffer finished by the observed draw encoder to reach the real queue', async () => {
  const queue = { submit(_buffers: readonly object[]) {}, async onSubmittedWorkDone() {} };
  const scope: string[] = [];
  const encoder = { finish: () => ({}) };
  const raw = {
    isWebGPU: true, isWebGL2: false, _drawCallsPerFrame: 0,
    wgpu: {
      queue,
      pushErrorScope(filter: string) { scope.push(filter); },
      popErrorScope: async () => { scope.pop(); return null; },
    },
    commandEncoder: encoder, shader: { id: 10 }, pipeline: {}, draw() { this._drawCallsPerFrame++; },
  };
  const originalFinish = encoder.finish;
  const originalSubmit = queue.submit;
  const capture = observePcShaderFrame(raw as unknown as GraphicsDevice, 31);
  raw.draw();
  queue.submit([{}]);
  const matched = encoder.finish();
  queue.submit([matched]);
  raw.pipeline = {};
  raw.commandEncoder = { finish: () => ({}) };
  raw.draw();
  capture.finish();
  const results = await capture.results();
  assert.deepEqual(results.map((row) => [row.shaderId, row.submitted, row.linkStatus]), [[10, true, true], [10, false, null]]);
  assert.deepEqual(results.map((row) => row.submittedDraws), [1, 0]);
  assert.notEqual(results[0].variantKey, results[1].variantKey);
  assert.equal(encoder.finish, originalFinish);
  assert.equal(queue.submit, originalSubmit);
  assert.deepEqual(scope, []);
});
test('a failed native draw restores inherited methods immediately and invalidates earlier rows', async () => {
  const fix = glFixture();
  const fail = new Error('native draw failed');
  const proto = { draw(this: typeof fix.raw) {
    if (this._drawCallsPerFrame > 0) throw fail;
    this._drawCallsPerFrame++;
  } };
  Reflect.deleteProperty(fix.raw, 'draw');
  Object.setPrototypeOf(fix.raw, proto);
  const frame = observePcShaderFrame(fix.device, 17);
  fix.raw.draw();
  assert.throws(() => fix.raw.draw(), fail);
  assert.equal(Object.hasOwn(fix.raw, 'draw'), false);
  fix.complete();
  const [row] = await frame.results();
  assert.equal(row.linkStatus, null);
  assert.match(row.error ?? '', /native draw failed/);
  const next = observePcShaderFrame(fix.device, 18);
  next.finish();
});

test('WebGPU validation and queue completion failures retain submitted counts and veto readiness', async () => {
  for (const failure of ['bad-command', 'lost-queue']) {
    const queue = {
      submit(_buffers: readonly object[]) {},
      async onSubmittedWorkDone() { if (failure === 'lost-queue') throw new Error(failure); },
    };
    const encoder = { finish: () => ({}) };
    const raw = {
      isWebGPU: true, isWebGL2: false, _drawCallsPerFrame: 0,
      wgpu: {
        queue, pushErrorScope() {}, popErrorScope: async () => failure === 'bad-command' ? { message: failure } : null,
      },
      commandEncoder: encoder, shader: { id: 1 }, pipeline: {}, draw() { this._drawCallsPerFrame++; },
    };
    const frame = observePcShaderFrame(raw as unknown as GraphicsDevice, 12);
    raw.draw();
    queue.submit([encoder.finish()]);
    frame.finish();
    const [row] = await frame.results();
    assert.equal(row.submittedDraws, 1);
    assert.equal(row.linkStatus, false);
    assert.match(row.error ?? '', new RegExp(failure));
  }
});

test('WebGL zero-instance direct draw increments the PC counter but provides no program evidence', async () => {
  const fix = glFixture();
  const observer = observePcShaderFrame(fix.device, 23);
  fix.raw.draw({ count: 3 }, null, 0);
  fix.raw.shader = { id: 4, name: 'ordinary', impl: { glProgram: {} } };
  fix.raw.draw({ count: 3 }, null, -1);
  fix.raw.shader = { id: 5, name: 'multi', impl: { glProgram: {} } };
  fix.raw.draw({ count: 3 }, null, 0, { count: 2 });
  observer.finish();
  fix.complete();
  assert.equal(fix.raw._drawCallsPerFrame, 3);
  const rows = await observer.results();
  assert.deepEqual(rows.map(row => [row.shaderId, row.draws]), [[4, 1], [5, 1]]);
});
