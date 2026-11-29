/**
 * Shader and program warming for the town renderer.
 *
 * Measured problem (cold GPU process, Chrome/ANGLE-D3D11, plaza 360° turn):
 * three.js compiles and links a program the first time an object using it is
 * actually rendered. Objects outside the frustum therefore leave their programs
 * unbuilt, and the first 360° turn builds ~150 of them inside the visible
 * frames: 4.6 s of total stall, single frames of 0.9–2.3 s, each long frame
 * carrying 28–58 shader compiles and 13–29 new programs.
 *
 * `renderer.compile` alone does not fix this: it creates the program and issues
 * `gl.linkProgram`, but three.js defers the blocking part (uniform/attribute
 * enumeration) to the program's first real use, and on ANGLE the link itself
 * only finishes when the driver is asked for its result. Disabling
 * `debug.checkShaderErrors` removes the info-log round trips but the driver
 * still blocks on link completion. Both were measured (see
 * `.evidence/engine-perf/ab-shader-cold.json`).
 *
 * This warmup therefore does the three steps a real first use does, but in
 * time-sliced, off-visible-frame phases:
 *   1. `renderer.compile(object, camera)` for every renderable object, in slices;
 *   2. wait for `program.isReady()` (KHR_parallel_shader_compile, non-blocking)
 *      across host frames instead of inside a render call;
 *   3. force the link and populate uniforms/attributes with `getAttributes()`,
 *      one program per slice.
 *
 * With `KHR_parallel_shader_compile` unavailable the driver links synchronously
 * inside `gl.linkProgram`, so the same work still moves out of the visible frame
 * as long as the warmup itself runs before the player can turn.
 *
 * Everything is injectable (`now`, `yieldSlice`, `budgetMs`) so the scheduler is
 * deterministic under test. Warming is idempotent and safe to call again: three
 * caches both programs and their uniforms, so later calls only cover new content.
 */

import {WebGLRenderTarget} from 'three';

type AnyFunction = (...args: any[]) => any;

export type RendererLike = {
  compile?: (object: unknown, camera: unknown, targetScene?: unknown) => void;
  compileAsync?: (object: unknown, camera: unknown, targetScene?: unknown) => Promise<unknown>;
  info?: {programs?: ProgramLike[]};
  debug?: {checkShaderErrors?: boolean; onShaderError?: unknown};
  extensions?: {has?: (name: string) => boolean};
};

export type ProgramLike = {
  id?: number;
  name?: string;
  cacheKey?: string;
  usedTimes?: number;
  isReady?: () => boolean;
  getAttributes?: () => unknown;
  getUniforms?: () => unknown;
};

export type ObjectLike = {
  material?: unknown;
  visible?: boolean;
  children?: readonly ObjectLike[];
  traverse?: (callback: (object: ObjectLike) => void) => void;
};

export type ShaderWarmupStats = {
  ok: boolean;
  durationMs: number;
  programsBefore: number;
  programsAfter: number;
  addedPrograms: number;
  /** Renderable objects whose material was handed to the compiler. */
  compiledObjects: number;
  /** Distinct materials the compiler was asked to prepare. */
  materials: number;
  /** Programs force-linked in phase 3. */
  linkedPrograms: number;
  /** Programs that were already linked (or cached) before this call. */
  alreadyReady: number;
  /** Longest single phase-3 link, useful to prove it moved off the frame. */
  maxLinkMs: number;
  parallelShaderCompile: boolean;
  timedOut: boolean;
  error?: string;
};

export type ShaderWarmupOptions = {
  /** Millisecond slice, checked between objects/programs. Default 8. */
  budgetMs?: number;
  /** Hard cap for the whole warmup. Default 30000. */
  timeoutMs?: number;
  /** How long to wait for driver link completion before slicing anyway. Default 1000. */
  readyTimeoutMs?: number;
  /** Poll interval for `program.isReady()`. Default 16. */
  pollIntervalMs?: number;
  /** Force link/uniform enumeration. Default true; false measures phase 1 only. */
  forceLink?: boolean;
  /** Keep three.js shader error reflection enabled. Default false (production). */
  keepErrorReflection?: boolean;
  /** Clock injection for tests. */
  now?: () => number;
  /** Slice yield injection for tests. */
  yieldSlice?: () => Promise<void>;
};

const defaultYield = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export function configureShaderDiagnostics(renderer: RendererLike, checkShaderErrors: boolean): boolean {
  if (!renderer || !renderer.debug) return false;
  const previous = renderer.debug.checkShaderErrors;
  renderer.debug.checkShaderErrors = checkShaderErrors;
  return previous !== checkShaderErrors;
}

function renderableObjects(root: ObjectLike | readonly ObjectLike[]): ObjectLike[] {
  const out: ObjectLike[] = [];
  const visit = (object: ObjectLike | undefined): void => {
    if (!object) return;
    if (object.material !== undefined && object.material !== null) out.push(object);
    const children = object.children;
    if (!children) return;
    for (const child of children) visit(child);
  };
  if (Array.isArray(root)) for (const item of root as readonly ObjectLike[]) visit(item);
  else visit(root as ObjectLike);
  return out;
}

function isParallelShaderCompile(renderer: RendererLike): boolean {
  return typeof renderer.extensions?.has === 'function' && renderer.extensions.has('KHR_parallel_shader_compile') === true;
}

export class ShaderWarmup {
  private readonly budgetMs: number;
  private readonly timeoutMs: number;
  private readonly readyTimeoutMs: number;
  private readonly pollIntervalMs: number;
  private readonly forceLink: boolean;
  private readonly keepErrorReflection: boolean;
  private readonly now: () => number;
  private readonly yieldSlice: () => Promise<void>;
  private running = false;

  constructor(options: ShaderWarmupOptions = {}) {
    this.budgetMs = Math.max(0, options.budgetMs ?? 8);
    this.timeoutMs = Math.max(1, options.timeoutMs ?? 30_000);
    this.readyTimeoutMs = Math.max(0, options.readyTimeoutMs ?? 1_000);
    this.pollIntervalMs = Math.max(1, options.pollIntervalMs ?? 16);
    this.forceLink = options.forceLink ?? true;
    this.keepErrorReflection = options.keepErrorReflection ?? false;
    this.now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.yieldSlice = options.yieldSlice ?? defaultYield;
  }

  get busy(): boolean {
    return this.running;
  }

  /**
   * Warm everything renderable under `root` (a scene or an array of roots).
   * Safe to call repeatedly; concurrent calls share the same run.
   */
  async prepare(renderer: RendererLike, root: ObjectLike | readonly ObjectLike[], camera: unknown): Promise<ShaderWarmupStats> {
    if (this.running) return this.stats('already running');
    this.running = true;
    const startedAt = this.now();
    if (!this.keepErrorReflection) configureShaderDiagnostics(renderer, false);
    const programsBefore = renderer.info?.programs?.length ?? 0;
    let compiledObjects = 0;
    const materials = new Set<unknown>();
    let timedOut = false;
    let error: string | undefined;

    try {
      const objects = renderableObjects(root);
      let sliceStart = this.now();
      for (const object of objects) {
        if (this.now() - startedAt > this.timeoutMs) {
          timedOut = true;
          break;
        }
        const material = object.material;
        if (material && typeof renderer.compile === 'function') {
          renderer.compile(object, camera);
          compiledObjects += 1;
          if (Array.isArray(material)) for (const item of material) materials.add(item);
          else materials.add(material);
        }
        if (this.now() - sliceStart >= this.budgetMs) {
          await this.yieldSlice();
          sliceStart = this.now();
        }
      }

      const programs = renderer.info?.programs ?? [];
      const parallelShaderCompile = isParallelShaderCompile(renderer);
      let linkedPrograms = 0;
      let alreadyReady = 0;
      let maxLinkMs = 0;

      if (this.forceLink) {
        // Phase 2: let the driver finish linking without blocking the frame.
        if (parallelShaderCompile) await this.awaitReady(renderer, startedAt);

        // Phase 3: enumerate uniforms/attributes (this is what a first render does).
        sliceStart = this.now();
        for (const program of renderer.info?.programs ?? []) {
          if (this.now() - startedAt > this.timeoutMs) {
            timedOut = true;
            break;
          }
          if (typeof program.getAttributes !== 'function') continue;
          const began = this.now();
          try {
            program.getAttributes();
            linkedPrograms += 1;
          } catch (caught) {
            error ??= caught instanceof Error ? caught.message : String(caught);
            break;
          }
          maxLinkMs = Math.max(maxLinkMs, this.now() - began);
          if (this.now() - sliceStart >= this.budgetMs) {
            await this.yieldSlice();
            sliceStart = this.now();
          }
        }
        alreadyReady = Math.max(0, programs.length - linkedPrograms);
      }

      const programsAfter = renderer.info?.programs?.length ?? 0;
      return {
        ok: error === undefined,
        durationMs: Math.round(this.now() - startedAt),
        programsBefore,
        programsAfter,
        addedPrograms: Math.max(0, programsAfter - programsBefore),
        compiledObjects,
        materials: materials.size,
        linkedPrograms,
        alreadyReady,
        maxLinkMs: Math.round(maxLinkMs * 10) / 10,
        parallelShaderCompile,
        timedOut,
        ...(error === undefined ? {} : {error}),
      };
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
      return this.stats(error, {startedAt, programsBefore, compiledObjects, materials: materials.size});
    } finally {
      this.running = false;
    }
  }

  /** Poll `program.isReady()` across host slices, non-blocking. */
  private async awaitReady(renderer: RendererLike, startedAt: number): Promise<void> {
    const deadline = Math.min(startedAt + this.timeoutMs, startedAt + this.readyTimeoutMs);
    for (;;) {
      const programs = renderer.info?.programs ?? [];
      const pending = programs.filter((program) => typeof program.isReady === 'function' && !program.isReady());
      if (pending.length === 0) return;
      if (this.now() >= deadline) return;
      await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
    }
  }

  private stats(reason: string, extra: {startedAt?: number; programsBefore?: number; compiledObjects?: number; materials?: number} = {}): ShaderWarmupStats {
    return {
      ok: false,
      durationMs: extra.startedAt === undefined ? 0 : Math.round(this.now() - extra.startedAt),
      programsBefore: extra.programsBefore ?? 0,
      programsAfter: extra.programsBefore ?? 0,
      addedPrograms: 0,
      compiledObjects: extra.compiledObjects ?? 0,
      materials: extra.materials ?? 0,
      linkedPrograms: 0,
      alreadyReady: 0,
      maxLinkMs: 0,
      parallelShaderCompile: false,
      timedOut: false,
      error: reason,
    };
  }
}

/** Convenience: warm a scene and report; never throws. */
export async function warmScene(renderer: RendererLike, scene: ObjectLike, camera: unknown, options: ShaderWarmupOptions = {}): Promise<ShaderWarmupStats> {
  try {
    return await new ShaderWarmup(options).prepare(renderer, scene, camera);
  } catch (caught) {
    return {
      ok: false,
      durationMs: 0,
      programsBefore: 0,
      programsAfter: 0,
      addedPrograms: 0,
      compiledObjects: 0,
      materials: 0,
      linkedPrograms: 0,
      alreadyReady: 0,
      maxLinkMs: 0,
      parallelShaderCompile: false,
      timedOut: false,
      error: caught instanceof Error ? caught.message : String(caught),
    };
  }
}

/**
 * Sweep warmup: render the scene once from several directions into a tiny
 * offscreen target, during the loading gate, so every program that the first
 * turn will need is compiled *and linked* before the player can move.
 *
 * Why a render and not `compile()`: measured on a cold ANGLE/D3D11 process, the
 * expensive part is the driver link (30–60 ms per program), which three.js only
 * completes when a program is actually used for a draw. `compile()` creates the
 * program but leaves the link blocking at the first real draw, which is why the
 * cold AB run showed no improvement from `compileAsync` (`.evidence/engine-perf/
 * ab-linkwarm.json`: first-turn max 5.5 s default vs 6.5 s warmed). A 64×36
 * render per direction performs the real draws — including the shadow pass —
 * so linking happens here instead of inside a gameplay frame.
 *
 * The camera rotation and render target are saved and restored; nothing in the
 * scene is mutated. `steps` × `pitches.length` renders are sliced at `budgetMs`
 * so the loading gate stays responsive and can report progress.
 */

export type SweepCameraLike = {
  rotation?: {
    order?: string;
    x?: number;
    y?: number;
    z?: number;
    set: (x: number, y: number, z: number, order?: string) => void;
  };
  updateMatrixWorld?: (force?: boolean) => void;
};

export type SweepTargetLike = {dispose?: () => void};

export type SweepRendererLike = RendererLike & {
  getRenderTarget?: () => unknown;
  setRenderTarget?: (target: unknown) => void;
  render?: (scene: unknown, camera: unknown) => void;
};

export type WarmSweepOptions = {
  /** Horizontal directions around the camera. Default 8. */
  steps?: number;
  /** Vertical angles in radians. Default [0.18, -0.18]. */
  pitches?: readonly number[];
  /** Offscreen target edge in pixels. Default 48. */
  resolution?: number;
  /** Slice budget between renders. Default 8. */
  budgetMs?: number;
  /** Stop after this many milliseconds. Default 30000. */
  timeoutMs?: number;
  createTarget?: (size: number) => SweepTargetLike;
  now?: () => number;
  yieldSlice?: () => Promise<void>;
};

export type WarmSweepStats = {
  ok: boolean;
  directions: number;
  renders: number;
  durationMs: number;
  programsBefore: number;
  programsAfter: number;
  addedPrograms: number;
  /** Per-render wall time in ms; the max is the cost of one direction. */
  renderMs: number[];
  timedOut: boolean;
  error?: string;
};

export async function warmBySweep(
  renderer: SweepRendererLike,
  scene: unknown,
  camera: SweepCameraLike,
  options: WarmSweepOptions = {},
): Promise<WarmSweepStats> {
  const steps = Math.max(1, Math.floor(options.steps ?? 8));
  const pitches = options.pitches ?? [0.18, -0.18];
  const budgetMs = Math.max(0, options.budgetMs ?? 8);
  const timeoutMs = Math.max(1, options.timeoutMs ?? 30_000);
  const now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const yieldSlice = options.yieldSlice ?? defaultYield;
  const startedAt = now();
  const programsBefore = renderer.info?.programs?.length ?? 0;
  const renderMs: number[] = [];
  const rotation = camera?.rotation;
  const saved = rotation ? {x: rotation.x ?? 0, y: rotation.y ?? 0, z: rotation.z ?? 0, order: rotation.order ?? 'XYZ'} : undefined;
  const target = (options.createTarget ?? ((size: number) => new WebGLRenderTarget(size, size)))(Math.max(4, Math.floor(options.resolution ?? 48)));
  const previousTarget = renderer.getRenderTarget ? renderer.getRenderTarget() : undefined;
  let renders = 0;
  let timedOut = false;
  let error: string | undefined;

  try {
    if (typeof renderer.render !== 'function' || !rotation) return {ok: false, directions: steps * pitches.length, renders: 0, durationMs: 0, programsBefore, programsAfter: programsBefore, addedPrograms: 0, renderMs, timedOut: false, error: 'renderer.render or camera.rotation unavailable'};
    renderer.setRenderTarget?.(target);
    let sliceStart = now();
    outer: for (const pitch of pitches) {
      for (let i = 0; i < steps; i += 1) {
        if (now() - startedAt > timeoutMs) {
          timedOut = true;
          break outer;
        }
        const began = now();
        rotation.set(pitch, (Math.PI * 2 * i) / steps, 0, 'YXZ');
        camera.updateMatrixWorld?.(true);
        renderer.render(scene, camera);
        renderMs.push(Math.round((now() - began) * 10) / 10);
        renders += 1;
        if (now() - sliceStart >= budgetMs) {
          await yieldSlice();
          sliceStart = now();
        }
      }
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    if (saved && rotation) {
      rotation.set(saved.x, saved.y, saved.z, saved.order);
      camera?.updateMatrixWorld?.(true);
    }
    renderer.setRenderTarget?.(previousTarget ?? null);
    try {
      target.dispose?.();
    } catch {
      /* ignore */
    }
  }

  const programsAfter = renderer.info?.programs?.length ?? 0;
  return {
    ok: error === undefined,
    directions: steps * pitches.length,
    renders,
    durationMs: Math.round(now() - startedAt),
    programsBefore,
    programsAfter,
    addedPrograms: Math.max(0, programsAfter - programsBefore),
    renderMs,
    timedOut,
    ...(error === undefined ? {} : {error}),
  };
}
