import assert from 'node:assert/strict';
import test from 'node:test';
import { awaitGpuDrain, createGpuDrain, type DrainableDevice } from '../../../src/client/engine/rendering/q2/gpu-drain';

const GL = {
  SYNC_GPU_COMMANDS_COMPLETE: 0x9117, ALREADY_SIGNALED: 0x911A, CONDITION_SATISFIED: 0x911C,
  TIMEOUT_EXPIRED: 0x911B, WAIT_FAILED: 0x911D,
} as const;

/** Minimal WebGL2 fence surface; `signalAfter` polls before reporting completion. */
function fakeGl(options: { signalAfter?: number; fail?: boolean; lost?: boolean; noFence?: boolean } = {}) {
  const state = { polls: 0, deleted: 0, flushed: 0, finished: 0 };
  const gl = {
    ...GL,
    isContextLost: () => Boolean(options.lost),
    flush: () => { state.flushed += 1; },
    finish: () => { state.finished += 1; },
    fenceSync: () => (options.noFence ? null : { id: state.polls }),
    clientWaitSync: () => {
      state.polls += 1;
      if (options.fail) return GL.WAIT_FAILED;
      return state.polls > (options.signalAfter ?? 0) ? GL.CONDITION_SATISFIED : GL.TIMEOUT_EXPIRED;
    },
    deleteSync: () => { state.deleted += 1; },
  };
  return { gl, state };
}

test('Q2-PREWARM unknown backend is unsupported and never claims a drain', () => {
  const drain = createGpuDrain({});
  assert.equal(drain.backend, 'unknown');
  assert.equal(drain.begin(), false);
  assert.equal(drain.status, 'unsupported');
  assert.equal(drain.poll(), 'unsupported');
  assert.equal(drain.drainedMs, null);
});

test('Q2-PREWARM WebGL2 drain polls without blocking and reports real elapsed time', () => {
  const { gl, state } = fakeGl({ signalAfter: 2 });
  let clock = 1000;
  const drain = createGpuDrain({ isWebGL2: true, gl } as DrainableDevice, () => clock);
  assert.equal(drain.begin(), true);
  assert.equal(drain.status, 'pending');
  // A pending fence must not be reported as drained, and must not delete the fence.
  assert.equal(drain.poll(), 'pending');
  assert.equal(state.deleted, 0);
  clock = 1010;
  assert.equal(drain.poll(), 'pending');
  clock = 1025;
  assert.equal(drain.poll(), 'drained');
  assert.equal(drain.drainedMs, 25);
  assert.equal(state.deleted, 1, 'the fence is released exactly once');
  assert.equal(state.finished, 0, 'finish() would block the main thread and is never used');
});

test('Q2-PREWARM WebGL2 drain reports a lost device instead of hanging', () => {
  const { gl } = fakeGl({ fail: true });
  const drain = createGpuDrain({ isWebGL2: true, gl } as DrainableDevice);
  drain.begin();
  assert.equal(drain.poll(), 'lost');
});

test('Q2-PREWARM a context lost before begin refuses to fence', () => {
  const { gl } = fakeGl({ lost: true });
  const drain = createGpuDrain({ isWebGL2: true, gl } as DrainableDevice);
  assert.equal(drain.begin(), false);
  assert.equal(drain.status, 'lost');
});

test('Q2-PREWARM WebGPU drain resolves through the queue promise, not by waiting', async () => {
  let resolveWork: (() => void) | undefined;
  let calls = 0;
  const device = {
    isWebGPU: true,
    wgpu: { queue: { onSubmittedWorkDone: () => { calls += 1; return new Promise<void>(resolve => { resolveWork = resolve; }); } } },
  } as unknown as DrainableDevice;
  const drain = createGpuDrain(device);
  assert.equal(drain.begin(), true);
  assert.equal(calls, 1);
  assert.equal(drain.poll(), 'pending');
  resolveWork?.();
  await Promise.resolve();
  assert.equal(drain.poll(), 'drained');
});

test('Q2-PREWARM a rejected queue promise is reported as lost, never as drained', async () => {
  const device = {
    isWebGPU: true,
    wgpu: { queue: { onSubmittedWorkDone: () => Promise.reject(new Error('device lost')) } },
  } as unknown as DrainableDevice;
  const drain = createGpuDrain(device);
  drain.begin();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(drain.poll(), 'lost');
});

test('Q2-PREWARM cancel drops an outstanding fence and a late WebGPU resolve cannot revive it', async () => {
  let resolveWork: (() => void) | undefined;
  const device = {
    isWebGPU: true,
    wgpu: { queue: { onSubmittedWorkDone: () => new Promise<void>(resolve => { resolveWork = resolve; }) } },
  } as unknown as DrainableDevice;
  const drain = createGpuDrain(device);
  drain.begin();
  drain.cancel();
  assert.equal(drain.status, 'idle');
  resolveWork?.();
  await Promise.resolve();
  assert.equal(drain.poll(), 'idle');
});

test('Q2-PREWARM awaitGpuDrain yields every frame and stops at the timeout', async () => {
  const { gl } = fakeGl({ signalAfter: 1 });
  let clock = 0;
  const drain = createGpuDrain({ isWebGL2: true, gl } as DrainableDevice, () => clock);
  let frames = 0;
  const result = await awaitGpuDrain(drain, async () => { frames += 1; clock += 5; }, { now: () => clock, timeoutMs: 1000 });
  assert.equal(result.status, 'drained');
  assert.ok(frames >= 1);
  assert.equal(result.drainedMs, 5);
});

test('Q2-PREWARM awaitGpuDrain gives up instead of spinning forever', async () => {
  const { gl } = fakeGl({ signalAfter: Number.MAX_SAFE_INTEGER });
  let clock = 0;
  const drain = createGpuDrain({ isWebGL2: true, gl } as DrainableDevice, () => clock);
  const result = await awaitGpuDrain(drain, async () => { clock += 10; }, { now: () => clock, timeoutMs: 50 });
  assert.equal(result.status, 'idle', 'a timed-out drain is cancelled, not reported as drained');
  assert.ok(result.waitedMs >= 50);
});
