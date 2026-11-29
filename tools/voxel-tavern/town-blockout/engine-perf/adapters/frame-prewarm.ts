/**
 * Loading-gate prewarm by spinning the *real* frame loop.
 *
 * Measured on the plaza (`.evidence/engine-perf/ab-spin.json`, cold + isolated
 * arms, 1280×720, smooth): the first 360° turn after arrival cost up to
 * 1733 ms in one frame and created 370 shader programs — every lazily created
 * view batch, geometry chunk and material variant was built and linked only
 * when the player first looked at it. Driving the loop through a full rotation
 * *before* the turn (24 directions × 2 frames, 7.5 s, programs 42 → 220) made
 * the measured turn cost 66.6 ms max / 16.8 ms p95 with 14 compiles left.
 *
 * This helper is the host-agnostic half of that: it schedules the rotation and
 * frame waits. The host supplies `turn` (set the camera yaw — and, if it keeps
 * them, the retention/culling inputs) and may supply `nextFrame` (default: one
 * `requestAnimationFrame`). Nothing here imports three.js or touches the DOM,
 * so it can drive any renderer loop, including a worker-fed one.
 *
 * Honesty: this does not make anything faster, it moves work out of the
 * gameplay frame budget into the loading gate. Report the added load time next
 * to the removed stall time.
 */

export type FramePrewarmOptions = {
  /** Rotation samples around the full circle. Default 24. */
  directions?: number;
  /** Frames to let the loop run per direction. Default 2. */
  framesPerDirection?: number;
  /** Heading to restore afterwards; omit to leave the loop where it ends. */
  startYaw?: number;
  /** Applies a heading in host space (yaw or equivalent). */
  turn?: (yaw: number) => void;
  /** One frame of the host loop. Default: a single requestAnimationFrame. */
  nextFrame?: () => Promise<void> | void;
  onProgress?: (done: number, total: number) => void;
  /** Stop after this long. Default 60000. */
  timeoutMs?: number;
  now?: () => number;
};

export type FramePrewarmStats = {
  ok: boolean;
  directions: number;
  framesPerDirection: number;
  totalFrames: number;
  frames: number;
  durationMs: number;
  timedOut: boolean;
  error?: string;
};

function defaultNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      setTimeout(resolve, 16);
      return;
    }
    requestAnimationFrame(() => resolve());
  });
}

export async function runFramePrewarm(options: FramePrewarmOptions = {}): Promise<FramePrewarmStats> {
  const directions = Math.max(1, Math.floor(options.directions ?? 24));
  const framesPerDirection = Math.max(1, Math.floor(options.framesPerDirection ?? 2));
  const timeoutMs = Math.max(1, options.timeoutMs ?? 60_000);
  const now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const nextFrame = options.nextFrame ?? defaultNextFrame;
  const turn = options.turn;
  const totalFrames = directions * framesPerDirection;
  const startedAt = now();
  let frames = 0;
  let timedOut = false;
  let error: string | undefined;

  try {
    for (let direction = 0; direction < directions; direction += 1) {
      if (now() - startedAt > timeoutMs) {
        timedOut = true;
        break;
      }
      if (turn) {
        const target = (options.startYaw ?? 0) + (Math.PI * 2 * direction) / directions;
        turn(target);
      }
      for (let frame = 0; frame < framesPerDirection; frame += 1) {
        if (now() - startedAt > timeoutMs) {
          timedOut = true;
          break;
        }
        await nextFrame();
        frames += 1;
        options.onProgress?.(direction + 1, directions);
      }
      if (timedOut) break;
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    if (options.startYaw !== undefined && turn) {
      try {
        turn(options.startYaw);
      } catch {
        /* restore failures must not mask the prewarm result */
      }
    }
  }

  return {
    ok: error === undefined,
    directions,
    framesPerDirection,
    totalFrames,
    frames,
    durationMs: Math.round(now() - startedAt),
    timedOut,
    ...(error === undefined ? {} : {error}),
  };
}
