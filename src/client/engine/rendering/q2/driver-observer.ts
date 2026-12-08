/**
 * Q2 driver-call attribution.
 *
 * Wraps the graphics device's upload and compile entry points and reports, per call site, how
 * many calls were issued and how much JS time they took. `mark()` returns the delta since the
 * previous mark, so a stall frame can be attributed to the calls it actually issued rather than
 * to the whole session.
 *
 * CPU time here is only the call into the command buffer. The GPU-process cost of compiling a
 * pipeline or uploading a texture is invisible to it; pair this with a GPU drain to see that.
 *
 * This lives in src, not tools, because the host consumes it: a diagnostic that only the harness
 * can import is not a deliverable.
 */

import type { GraphicsDevice } from 'playcanvas';

/**
 * Per-call-site driver attribution. `mark()` returns the delta since the previous mark so a
 * stall frame can be attributed to the calls it actually issued, not to the whole session.
 */
export interface DriverDelta {
  uploadCalls: number;
  uploadCpuMs: number;
  compileCalls: number;
  compileCpuMs: number;
  /** WebGPU shader module vs render pipeline creation, kept apart: only the latter blocks a draw. */
  shaderModuleCalls: number;
  renderPipelineCalls: number;
  /** WebGPU queue uploads. */
  writeBufferCalls: number;
  writeTextureCalls: number;
  externalImageCalls: number;
  /** WebGL2 uploads. */
  bufferDataCalls: number;
  texImageCalls: number;
  /** WebGL2 compile/link. */
  glCompileCalls: number;
}

const EMPTY_DELTA: DriverDelta = {
  uploadCalls: 0, uploadCpuMs: 0, compileCalls: 0, compileCpuMs: 0, shaderModuleCalls: 0, renderPipelineCalls: 0,
  writeBufferCalls: 0, writeTextureCalls: 0, externalImageCalls: 0, bufferDataCalls: 0, texImageCalls: 0, glCompileCalls: 0,
};

type Category = 'upload' | 'compile';
type Site = keyof Omit<DriverDelta, 'uploadCalls' | 'uploadCpuMs' | 'compileCalls' | 'compileCpuMs'>;

export function observeDriverCalls(device: GraphicsDevice) {
  const raw = device as unknown as { gl?: object; wgpu?: { queue: object } };
  const restore: (() => void)[] = [];
  const totals = { upload: { calls: 0, cpuMs: 0 }, compile: { calls: 0, cpuMs: 0 } };
  let running: DriverDelta = { ...EMPTY_DELTA };
  const stop = () => {
    for (const undo of restore.splice(0).reverse()) undo();
    return totals;
  };
  const watch = (target: object | undefined, entries: readonly (readonly [string, Category, Site])[]) => {
    if (!target) return;
    const obj = target as Record<string, (...args: unknown[]) => unknown>;
    for (const [key, category, site] of entries) {
      const original = obj[key];
      if (typeof original !== 'function') continue;
      const own = Object.getOwnPropertyDescriptor(obj, key);
      const measured = function(this: unknown, ...args: unknown[]) {
        const start = performance.now();
        try { return original.apply(this, args); }
        finally {
          const elapsed = performance.now() - start;
          totals[category].cpuMs += elapsed;
          totals[category].calls++;
          running[category === 'upload' ? 'uploadCalls' : 'compileCalls'] += 1;
          running[category === 'upload' ? 'uploadCpuMs' : 'compileCpuMs'] += elapsed;
          running[site] += 1;
        }
      };
      obj[key] = measured;
      restore.push(() => { if (obj[key] !== measured) return; if (own) Object.defineProperty(obj, key, own); else delete obj[key]; });
    }
  };
  try {
    watch(raw.gl, [
      ['bufferData', 'upload', 'bufferDataCalls'], ['bufferSubData', 'upload', 'bufferDataCalls'],
      ['texImage2D', 'upload', 'texImageCalls'], ['texSubImage2D', 'upload', 'texImageCalls'],
      ['texImage3D', 'upload', 'texImageCalls'], ['texSubImage3D', 'upload', 'texImageCalls'],
      ['compressedTexImage2D', 'upload', 'texImageCalls'], ['compressedTexSubImage2D', 'upload', 'texImageCalls'],
      ['compileShader', 'compile', 'glCompileCalls'], ['linkProgram', 'compile', 'glCompileCalls'],
    ]);
    watch(raw.wgpu?.queue, [
      ['writeBuffer', 'upload', 'writeBufferCalls'], ['writeTexture', 'upload', 'writeTextureCalls'],
      ['copyExternalImageToTexture', 'upload', 'externalImageCalls'],
    ]);
    watch(raw.wgpu, [
      ['createShaderModule', 'compile', 'shaderModuleCalls'],
      ['createRenderPipeline', 'compile', 'renderPipelineCalls'],
      ['createRenderPipelineAsync', 'compile', 'renderPipelineCalls'],
    ]);
  } catch (error) { stop(); throw error; }
  /** Deltas accumulated since the previous mark. Never mutates the running totals. */
  const mark = (): DriverDelta => {
    const delta = running;
    running = { ...EMPTY_DELTA };
    return delta;
  };
  return Object.assign(stop, { mark });
}

