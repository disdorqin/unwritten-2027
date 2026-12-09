import * as pc from 'playcanvas';
import { awaitGpuDrain, createGpuDrain, type DrainableDevice } from '../../src/client/engine/rendering/q2/gpu-drain';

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

// Re-exported from src so the host can import it without reaching into tools/.
export { observeDriverCalls, type DriverDelta } from '../../src/client/engine/rendering/q2/driver-observer';

/**
 * Wait until the GPU process has finished everything already submitted, and report how long that
 * took. The elapsed time is the outstanding GPU-process backlog: shader/pipeline compilation,
 * texture and buffer uploads, and the draws themselves. JS-side call time cannot see any of it.
 */
export async function drainGpuWork(device: pc.GraphicsDevice) {
  const drain = createGpuDrain(device as unknown as DrainableDevice);
  const result = await awaitGpuDrain(drain, () => new Promise(resolve => requestAnimationFrame(resolve)));
  return { backend: drain.backend, ok: result.status === 'drained', status: result.status, ms: result.waitedMs, drainedMs: result.drainedMs };
}

/**
 * Settle the GPU without a frame boundary.
 *
 * `drainGpuWork` advances through rAF, so anything shorter than one frame is quantised up to about
 * 16.7 ms and sub-frame differences cannot be seen. WebGPU's own completion promise resolves
 * without a frame, so awaiting it directly measures sub-frame cost. WebGL2 has no non-blocking
 * equivalent, so it falls back to the rAF drain and reports that the result is quantised.
 */
export async function drainGpuWorkFast(device: pc.GraphicsDevice) {
  const raw = device as unknown as {
    isWebGPU?: boolean;
    wgpu?: { queue: { onSubmittedWorkDone(): Promise<void> } };
  };
  if (!(raw.isWebGPU && raw.wgpu)) return { ...(await drainGpuWork(device)), quantisedToFrame: true };
  const start = performance.now();
  let error: string | null = null;
  try { await raw.wgpu.queue.onSubmittedWorkDone(); } catch (err) { error = String(err); }
  const ms = performance.now() - start;
  return {
    backend: 'webgpu' as const, ok: error === null, status: error ? 'lost' : 'drained',
    ms, drainedMs: ms, quantisedToFrame: false, error,
  };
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
