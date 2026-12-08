import * as pc from 'playcanvas';

type Primitive = { type: number; count: number };
type Draw = (primitive: Primitive, index: unknown, instances?: number, commands?: unknown, ...args: unknown[]) => void;

/** Source-locked counters. Never substitute a scene mesh count for a submitted primitive count. */
export function observeDraws(device: pc.GraphicsDevice) {
  const raw = device as unknown as { draw: Draw; _drawCallsPerFrame: number };
  const original = raw.draw;
  const own = Object.getOwnPropertyDescriptor(raw, 'draw');
  let triangles: number | null = 0;
  let draws: number | null = 0;
  let instances: number | null = 0;
  const observed: Draw = function (this: typeof raw, primitive, index, count, commands, ...rest) {
    const before = raw._drawCallsPerFrame;
    original.call(this, primitive, index, count, commands, ...rest);
    const delta = raw._drawCallsPerFrame - before;
    if (!delta) return;
    // PC increments its counter on a WebGL zero-instance draw even when it skips the GL call.
    if (device.isWebGL2 && !commands && count === 0) return;
    if (commands || delta !== 1) { draws = null; triangles = null; instances = null; return; }
    if (draws !== null) draws += delta;
    // 2.24.3 uses negative numInstances as the ordinary WebGL drawArrays/drawElements sentinel.
    const n = count === undefined || (device.isWebGL2 && count < 0) ? 1 : count;
    if (instances !== null) instances += n;
    if (triangles === null) return;
    if (primitive.type === pc.PRIMITIVE_TRIANGLES) triangles += Math.floor(primitive.count / 3) * n;
    if (primitive.type === pc.PRIMITIVE_TRISTRIP || primitive.type === pc.PRIMITIVE_TRIFAN)
      triangles += Math.max(0, primitive.count - 2) * n;
  };
  raw.draw = observed;
  return () => {
    if (raw.draw === observed) {
      if (own) Object.defineProperty(raw, 'draw', own);
      else Reflect.deleteProperty(raw, 'draw');
    }
    return { draws, triangles, submittedInstancesAcrossPasses: instances };
  };
}

export function observeDriverCalls(device: pc.GraphicsDevice) {
  const raw = device as unknown as { gl?: object; wgpu?: { queue: object } };
  const restore: (() => void)[] = [];
  const stop = () => {
    for (const undo of restore.splice(0).reverse()) undo();
    return totals;
  };
  const totals = { upload: { calls: 0, cpuMs: 0 }, compile: { calls: 0, cpuMs: 0 } };
  const watch = (target: object | undefined, keys: string[], category: keyof typeof totals) => {
    if (!target) return;
    const obj = target as Record<string, (...args: unknown[]) => unknown>;
    for (const key of keys) {
      const original = obj[key];
      if (typeof original !== 'function') continue;
      const own = Object.getOwnPropertyDescriptor(obj, key);
      const measured = function(this: unknown, ...args: unknown[]) {
        const start = performance.now();
        try { return original.apply(this, args); }
        finally { totals[category].cpuMs += performance.now() - start; totals[category].calls++; }
      };
      obj[key] = measured;
      restore.push(() => { if (obj[key] !== measured) return; if (own) Object.defineProperty(obj, key, own); else delete obj[key]; });
    }
  };
  try {
    watch(raw.gl, ['bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D','compressedTexImage2D','compressedTexSubImage2D'], 'upload');
    watch(raw.gl, ['compileShader','linkProgram'], 'compile');
    watch(raw.wgpu?.queue, ['writeBuffer','writeTexture','copyExternalImageToTexture'], 'upload');
    watch(raw.wgpu, ['createShaderModule','createRenderPipeline','createRenderPipelineAsync'], 'compile');
  } catch (error) { stop(); throw error; }
  return stop;
}

/** WebGL timer readback is asynchronous. Disjoint, unavailable and timed out results stay null. */
export function startGpuTimer(device: pc.GraphicsDevice) {
  const gl = (device as unknown as {gl?: WebGL2RenderingContext}).gl;
  const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
  const query = gl && ext && !gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) ? gl.createQuery() : null;
  let active = false;
  let disposed = false;
  let pending: Promise<number | null> | undefined;
  function end() {
    if (active && gl) {
      active = false;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    try { end(); } finally { if (gl && query) gl.deleteQuery(query); }
  }
  try {
    if (gl && query) {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      active = true;
    }
  } catch (error) { dispose(); throw error; }
  async function read() {
    if (!gl || !query || disposed) return null;
    const deadline = performance.now() + 3000;
    try {
      do {
        if (disposed || gl.isContextLost() || gl.getParameter(ext.GPU_DISJOINT_EXT)) return null;
        if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
          return typeof ns === 'number' && Number.isFinite(ns) && ns >= 0 ? ns / 1e6 : null;
        }
        await new Promise(resolve => setTimeout(resolve, 8));
      } while (performance.now() < deadline);
      return null;
    } finally { dispose(); }
  }
  return Object.assign(() => {
    try { end(); } catch (error) { dispose(); throw error; }
    return () => pending ??= read();
  }, { dispose });
}
