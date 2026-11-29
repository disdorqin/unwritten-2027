/**
 * Shader/program warm-up for Three.js hosts.
 *
 * Measured root cause of the worst first-view frames in the town: each program
 * a camera meets for the first time costs a synchronous driver round trip
 * (link, `getProgramInfoLog`, `getShaderInfoLog`, uniform/attribute reflection)
 * inside `renderer.render`. turning the camera over ~500 unseen programs turns
 * a 60 fps walk into a chain of multi-second frames.
 *
 * This adapter moves that work into an explicit, cancellable preparation step
 * that a host performs while its loading gate is still up:
 *
 *  - `prepare()` uses `renderer.compileAsync`, which relies on
 *    `KHR_parallel_shader_compile`; it never busy-polls on the GL thread.
 *  - program diagnostics can be turned off for production builds
 *    (`configureShaderDiagnostics`) so first use does not read info logs back.
 *  - every call is idempotent per in-flight promise, reports honest stats and
 *    never throws into the render loop.
 *
 * The adapter touches no game state: it only asks the renderer to create the
 * programs the host's scene already owns.
 */
import type {Camera, Scene, WebGLRenderer} from 'three';

export type ShaderWarmupStats = Readonly<{
  ok: boolean;
  durationMs: number;
  programsBefore: number;
  programsAfter: number;
  addedPrograms: number;
  parallelShaderCompile: boolean;
  timedOut: boolean;
  error?: string;
}>;

export type ShaderWarmupOptions = Readonly<{
  /** Keep `renderer.debug.checkShaderErrors` untouched when true (debug hosts). */
  keepErrorReflection?: boolean;
  /** Upper bound for one prepare; the compile keeps running after a timeout. */
  timeoutMs?: number;
}>;

type RendererLike = Pick<WebGLRenderer, 'compileAsync' | 'info' | 'debug'> & {
  extensions?: {has(name: string): boolean};
  compile?: WebGLRenderer['compile'];
};

const DEFAULT_TIMEOUT_MS = 30_000;

function programCount(renderer: RendererLike): number {
  const programs = (renderer.info as {programs?: unknown[]}).programs;
  return Array.isArray(programs) ? programs.length : 0;
}

/**
 * Production builds should not pay a synchronous info-log read per program.
 * Debug hosts can keep the default reflection by never calling this helper.
 */
export function configureShaderDiagnostics(renderer: RendererLike, checkShaderErrors: boolean): boolean {
  if (!renderer.debug) return false;
  renderer.debug.checkShaderErrors = Boolean(checkShaderErrors);
  return renderer.debug.checkShaderErrors;
}

export class ShaderWarmup {
  private readonly options: Required<ShaderWarmupOptions>;
  private inFlight: Promise<ShaderWarmupStats> | undefined;
  private lastStats: ShaderWarmupStats | undefined;

  constructor(options: ShaderWarmupOptions = {}) {
    this.options = {
      keepErrorReflection: options.keepErrorReflection ?? false,
      timeoutMs: Math.max(0, options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    };
  }

  /** Latest completed preparation, or undefined before the first one. */
  get stats(): ShaderWarmupStats | undefined {
    return this.lastStats;
  }

  get busy(): boolean {
    return this.inFlight !== undefined;
  }

  /**
   * Compiles every reachable program once. Repeated calls share the running
   * promise; a cancelled/timed-out call is not retried automatically.
   */
  prepare(renderer: RendererLike, scene: Scene, camera: Camera): Promise<ShaderWarmupStats> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.run(renderer, scene, camera).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async run(renderer: RendererLike, scene: Scene, camera: Camera): Promise<ShaderWarmupStats> {
    const before = programCount(renderer);
    const parallelShaderCompile = renderer.extensions?.has?.('KHR_parallel_shader_compile') === true;
    if (!this.options.keepErrorReflection) configureShaderDiagnostics(renderer, false);
    const startedAt = performance.now();
    let timedOut = false;
    let error: string | undefined;
    try {
      const compile = renderer.compileAsync?.(scene, camera) ??
        Promise.resolve(renderer.compile?.(scene, camera));
      if (this.options.timeoutMs > 0) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<void>((resolve) => {
          timer = setTimeout(() => { timedOut = true; resolve(); }, this.options.timeoutMs);
        });
        try {
          await Promise.race([compile, timeout]);
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      } else {
        await compile;
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    const after = programCount(renderer);
    const stats: ShaderWarmupStats = Object.freeze({
      ok: error === undefined && !timedOut,
      durationMs: performance.now() - startedAt,
      programsBefore: before,
      programsAfter: after,
      addedPrograms: Math.max(0, after - before),
      parallelShaderCompile,
      timedOut,
      ...(error === undefined ? {} : {error}),
    });
    this.lastStats = stats;
    return stats;
  }
}
