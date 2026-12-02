import type { Camera, Scene, WebGLRenderer } from 'three';

/**
 * Arrival compiler: re-runs `renderer.compileAsync(scene, camera)` after the
 * scene graph grows (streaming chunks, landmark plots, district builds), so the
 * first render after a jump/turn finds warm programs instead of compiling and
 * linking dozens of materials inside that frame.
 *
 * The measured failure mode this targets: on a cold crater arrival the first
 * turn still spends 0.8-1.7s inside `renderer.render` because materials that
 * were only added to the scene during the 8-11s stream load have never been
 * compiled. Load-time `warmup`/`sweep` runs once, before those additions, which
 * is why the earlier prewarm experiments did not help.
 *
 * The compiler is opt-in and read-only with respect to scene content: it never
 * touches materials, never changes visibility and never removes objects. The
 * only renderer call is `compileAsync`, which prepares programs/textures for
 * the existing scene graph.
 */

export interface ArrivalCompileStats {
  readonly enabled: boolean;
  readonly calls: number;
  readonly skipped: number;
  readonly inFlight: boolean;
  readonly totalMs: number;
  readonly lastMs: number;
  readonly maxMs: number;
  readonly programs: number;
  readonly geometries: number;
  readonly disposed: boolean;
}

export interface ArrivalCompiler {
  readonly enabled: boolean;
  tick(nowMs: number): void;
  stats(): ArrivalCompileStats;
  dispose(): void;
}

export interface ArrivalCompileOptions {
  /** Minimum spacing between compile expeditions, in ms. */
  readonly intervalMs?: number;
  /** Stop scheduling after this many expeditions (0 = unlimited). */
  readonly maxCalls?: number;
  /** Only compile after programs/geometries actually grew. */
  readonly growthOnly?: boolean;
}

function snapshot(renderer: WebGLRenderer): { programs: number; geometries: number } {
  return {
    programs: renderer.info.programs?.length ?? 0,
    geometries: renderer.info.memory.geometries,
  };
}

export function createArrivalCompiler(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  options: ArrivalCompileOptions = {},
): ArrivalCompiler {
  const enabled = true;
  const intervalMs = Math.max(80, options.intervalMs ?? 500);
  const maxCalls = Math.max(0, options.maxCalls ?? 0);
  const growthOnly = options.growthOnly ?? true;
  let calls = 0;
  let skipped = 0;
  let totalMs = 0;
  let lastMs = 0;
  let maxMs = 0;
  let disposed = false;
  let inFlight = false;
  let lastAt = Number.NEGATIVE_INFINITY;
  let last = snapshot(renderer);

  const run = () => {
    inFlight = true;
    const startedAt = performance.now();
    let task: Promise<unknown>;
    try {
      task = renderer.compileAsync(scene, camera);
    } catch (error) {
      inFlight = false;
      skipped += 1;
      if (typeof console !== 'undefined') console.warn('[arrival-compile] compileAsync threw', error);
      return;
    }
    void Promise.resolve(task)
      .catch(error => {
        skipped += 1;
        if (typeof console !== 'undefined') console.warn('[arrival-compile] compileAsync rejected', error);
      })
      .finally(() => {
        const elapsed = performance.now() - startedAt;
        calls += 1;
        totalMs += elapsed;
        lastMs = elapsed;
        maxMs = Math.max(maxMs, elapsed);
        last = snapshot(renderer);
        inFlight = false;
      });
  };

  return {
    enabled,
    tick(nowMs: number): void {
      if (disposed || inFlight) return;
      if (calls + skipped >= maxCalls && maxCalls > 0) return;
      if (nowMs - lastAt < intervalMs) return;
      const current = snapshot(renderer);
      const grew = current.programs !== last.programs || current.geometries !== last.geometries;
      if (growthOnly && !grew) {
        skipped += 1;
        lastAt = nowMs;
        return;
      }
      lastAt = nowMs;
      run();
    },
    stats(): ArrivalCompileStats {
      return {
        enabled,
        calls,
        skipped,
        inFlight,
        totalMs: Math.round(totalMs * 100) / 100,
        lastMs: Math.round(lastMs * 100) / 100,
        maxMs: Math.round(maxMs * 100) / 100,
        programs: renderer.info.programs?.length ?? 0,
        geometries: renderer.info.memory.geometries,
        disposed,
      };
    },
    dispose(): void {
      disposed = true;
    },
  };
}
