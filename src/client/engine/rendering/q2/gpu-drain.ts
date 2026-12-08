/**
 * Q2 first-turn prewarm, part 1: non-blocking GPU drain.
 *
 * Measured on the isolated Q2 harness (AMD Radeon 780M, WebGPU/Dawn-D3D12, 960x540):
 * the tavern cold first turn stalls 266-383 ms and the forest 466-600 ms, but the stalling
 * frame issues ZERO driver calls and only ~4 ms of JS. All uploads (219 calls) and all
 * compile/pipeline calls (18: 12 shader modules + 6 render pipelines) were issued by the
 * single warm-up frame before the turn. The stall is the GPU process still executing that
 * backlog, so JS-side timing and `observeDriverCalls` CPU time cannot see it at all.
 *
 * Awaiting the same work before the player can interact removes the stall completely
 * (tavern cold turn max 17.4 ms, 0 long frames, 60.00 FPS) without changing a pixel.
 *
 * This module never blocks the main thread. WebGPU drains through the queue's own
 * completion promise; WebGL2 drains through a fence that is polled, never waited on.
 */

export type GpuDrainStatus = 'idle' | 'pending' | 'drained' | 'unsupported' | 'lost';

export interface DrainableDevice {
  isWebGPU?: boolean;
  isWebGL2?: boolean;
  contextLost?: boolean;
  wgpu?: { queue: { onSubmittedWorkDone(): Promise<void> } };
  gl?: {
    isContextLost(): boolean;
    flush(): void;
    finish(): void;
    fenceSync(condition: number, flags: number): object | null;
    clientWaitSync(sync: object, flags: number, timeout: number): number;
    deleteSync(sync: object): void;
    readonly SYNC_GPU_COMMANDS_COMPLETE: number;
    readonly ALREADY_SIGNALED: number;
    readonly CONDITION_SATISFIED: number;
    readonly TIMEOUT_EXPIRED: number;
    readonly WAIT_FAILED: number;
  };
}

export interface GpuDrain {
  readonly status: GpuDrainStatus;
  readonly backend: 'webgpu' | 'webgl2' | 'unknown';
  /** Real wall time from begin() to the observed completion. null until drained. */
  readonly drainedMs: number | null;
  /** Fence everything submitted so far. Returns false when the backend cannot be drained. */
  begin(): boolean;
  /** Non-blocking. Must never sleep or spin; call once per host frame. */
  poll(): GpuDrainStatus;
  /** Drop an outstanding fence without waiting for it. */
  cancel(): void;
}

/**
 * Poll-based drain for one device. `now` is injected so the elapsed time is testable.
 * A fence covers everything submitted before `begin()`, which is what a prewarm needs:
 * it is issued after the last warm-up draw, not per draw.
 */
export function createGpuDrain(device: DrainableDevice, now: () => number = () => performance.now()): GpuDrain {
  const backend: GpuDrain['backend'] = device.isWebGPU && device.wgpu ? 'webgpu' : device.isWebGL2 && device.gl ? 'webgl2' : 'unknown';
  let status: GpuDrainStatus = 'idle';
  let startedAt: number | null = null;
  let drainedMs: number | null = null;
  let webgpuDone = false;
  let webgpuFailed = false;
  let fence: object | null = null;

  function releaseFence() {
    if (fence && device.gl) {
      try { device.gl.deleteSync(fence); } catch { /* device already gone */ }
    }
    fence = null;
  }

  return {
    get status() { return status; },
    get backend() { return backend; },
    get drainedMs() { return drainedMs; },
    begin() {
      if (status === 'pending') return true;
      if (status === 'unsupported') return false;
      if (backend === 'unknown') { status = 'unsupported'; return false; }
      if (device.contextLost || (device.gl && device.gl.isContextLost())) { status = 'lost'; return false; }
      startedAt = now();
      drainedMs = null;
      if (backend === 'webgpu') {
        webgpuDone = false;
        webgpuFailed = false;
        status = 'pending';
        // The queue promise resolves on the GPU process, never on the main thread.
        device.wgpu!.queue.onSubmittedWorkDone().then(
          () => { webgpuDone = true; },
          () => { webgpuFailed = true; },
        );
        return true;
      }
      const gl = device.gl!;
      releaseFence();
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) { status = 'lost'; return false; }
      gl.flush();
      status = 'pending';
      return true;
    },
    poll() {
      if (status !== 'pending') return status;
      if (device.contextLost || (device.gl && device.gl.isContextLost())) {
        releaseFence();
        status = 'lost';
        return status;
      }
      let finished = false;
      if (backend === 'webgpu') {
        if (webgpuFailed) { status = 'lost'; return status; }
        finished = webgpuDone;
      } else {
        const gl = device.gl!;
        // Timeout 0: never block. Only the already-signalled states count as complete.
        const result = gl.clientWaitSync(fence!, 0, 0);
        if (result === gl.WAIT_FAILED) { releaseFence(); status = 'lost'; return status; }
        finished = result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED;
      }
      if (!finished) return status;
      releaseFence();
      drainedMs = startedAt === null ? null : now() - startedAt;
      status = 'drained';
      return status;
    },
    cancel() {
      if (status !== 'pending') return;
      releaseFence();
      // A cancelled WebGPU promise may still resolve later; ignore it.
      status = 'idle';
      startedAt = null;
    },
  };
}

/**
 * Drive a drain to completion across host frames without blocking any of them.
 * `nextFrame` must yield to the event loop (rAF in a browser). Returns the real status.
 */
export async function awaitGpuDrain(
  drain: GpuDrain,
  nextFrame: () => Promise<unknown>,
  options: { timeoutMs?: number; now?: () => number } = {},
): Promise<{ status: GpuDrainStatus; drainedMs: number | null; waitedMs: number }> {
  const now = options.now ?? (() => performance.now());
  const timeoutMs = options.timeoutMs ?? 20000;
  const started = now();
  if (!drain.begin()) return { status: drain.status, drainedMs: drain.drainedMs, waitedMs: 0 };
  let status = drain.poll();
  while (status === 'pending' && now() - started < timeoutMs) {
    await nextFrame();
    status = drain.poll();
  }
  // Re-read after a timeout: cancel() moves the drain out of 'pending', and returning the
  // stale loop value would let a caller mistake an abandoned drain for a finished one.
  if (status === 'pending') drain.cancel();
  return { status: drain.status, drainedMs: drain.drainedMs, waitedMs: now() - started };
}
