import type { Camera, Material, Object3D, Scene, Texture, WebGLRenderer } from 'three';

/**
 * F-F06 entry shader readiness (candidate, default off).
 *
 * The cold first turn renders new materials for the first time and three links
 * each program synchronously inside `renderer.render`, which is what the cold
 * trace attributes to `getProgramInfoLog` (6.07s / 10,893 hits). This adapter
 * moves that work into the entry/loading window:
 *
 * 1. wait until the scene content around the player has settled (no new
 *    geometries/materials for `settleMs`),
 * 2. `renderer.compileAsync(scene, camera)` which initialises every material in
 *    the scene and resolves only when every program reports `isReady()` (the
 *    KHR_parallel_shader_compile path), not merely when the compile calls were
 *    submitted,
 * 3. upload the textures those materials reference via `renderer.initTexture`,
 *    so the first visible draw does not trigger texture uploads,
 * 4. report real progress, honour a deadline, and stop if the player cancels.
 *
 * It never renders a frame and never rotates the real camera: it uses a clone,
 * so 360-degree readiness cannot change what the player sees. Without
 * KHR_parallel_shader_compile the wait falls back to a bounded synchronous
 * `compile()` and records that fact.
 */

export interface EntryShaderReadyStats {
  enabled: boolean;
  supported: 'parallel' | 'sync-fallback';
  phase: 'idle' | 'waiting' | 'compile' | 'textures' | 'ready' | 'timeout' | 'cancelled' | 'failed';
  runs: number;
  percent: number;
  materials: number;
  textures: number;
  uploaded: number;
  geometries: number;
  programsBefore: number;
  programsAfter: number;
  programsPending: number;
  settleMs: number;
  compileMs: number;
  textureMs: number;
  totalMs: number;
  deadlineMs: number;
  timedOut: boolean;
  cancelled: boolean;
  lastError?: string;
}

export interface EntryShaderReadyOptions {
  /** How long the scene must stay unchanged before compiling. */
  settleMs?: number;
  /** Hard deadline for the whole preparation. */
  deadlineMs?: number;
  /** Yield to the browser every N textures so the loading UI can paint. */
  textureChunk?: number;
  /** Called whenever the phase or counters change. */
  onProgress?: (stats: EntryShaderReadyStats) => void;
}

const TEXTURE_KEYS = [
  'map', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap',
  'roughnessMap', 'metalnessMap', 'alphaMap', 'envMap', 'specularMap', 'gradientMap',
  'clearcoatMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap',
  'anisotropyMap', 'specularColorMap', 'specularIntensityMap', 'clearcoatNormalMap',
] as const;

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

export function createEntryShaderReady(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  options: EntryShaderReadyOptions = {},
) {
  const settleMs = options.settleMs ?? 900;
  const deadlineMs = options.deadlineMs ?? 20000;
  const textureChunk = options.textureChunk ?? 12;
  const supported: EntryShaderReadyStats['supported'] =
    renderer.extensions.has('KHR_parallel_shader_compile') ? 'parallel' : 'sync-fallback';
  let cancelled = false;
  let running: Promise<EntryShaderReadyStats> | undefined;
  let disposed = false;
  const stats: EntryShaderReadyStats = {
    enabled: true,
    supported,
    phase: 'idle',
    runs: 0,
    percent: 0,
    materials: 0,
    textures: 0,
    uploaded: 0,
    geometries: 0,
    programsBefore: 0,
    programsAfter: 0,
    programsPending: 0,
    settleMs: 0,
    compileMs: 0,
    textureMs: 0,
    totalMs: 0,
    deadlineMs,
    timedOut: false,
    cancelled: false,
  };

  function publish() {
    options.onProgress?.({ ...stats });
  }

  function setPhase(phase: EntryShaderReadyStats['phase']) {
    stats.phase = phase;
    publish();
  }

  function uniqueMaterials(): Material[] {
    const seen = new Set<Material>();
    scene.traverse((object: Object3D & { material?: Material | Material[] }) => {
      if (!object.material) return;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) seen.add(material);
    });
    return [...seen];
  }

  function uniqueTextures(materials: Material[]): Texture[] {
    const seen = new Set<Texture>();
    for (const material of materials) {
      for (const key of TEXTURE_KEYS) {
        const texture = (material as unknown as Record<string, unknown>)[key];
        if (texture && typeof texture === 'object' && 'isTexture' in texture) {
          seen.add(texture as Texture);
        }
      }
    }
    return [...seen];
  }

  function pendingPrograms(): number {
    const programs = renderer.info.programs ?? [];
    return programs.reduce((count, program) => {
      const isReady = (program as unknown as { isReady?: () => boolean }).isReady;
      return count + (typeof isReady === 'function' && isReady() ? 0 : 1);
    }, 0);
  }

  async function waitForSettledScene(startedAt: number): Promise<boolean> {
    const stable = { geometries: 0, materials: 0, since: performance.now() };
    stats.geometries = renderer.info.memory.geometries;
    while (performance.now() - startedAt < deadlineMs) {
      if (cancelled) return false;
      await sleep(120);
      const geometries = renderer.info.memory.geometries;
      const materials = uniqueMaterials().length;
      stats.geometries = geometries;
      stats.materials = materials;
      stats.percent = Math.min(10, ((performance.now() - startedAt) / deadlineMs) * 10);
      if (geometries !== stable.geometries || materials !== stable.materials) {
        stable.geometries = geometries;
        stable.materials = materials;
        stable.since = performance.now();
      } else if (performance.now() - stable.since >= settleMs) {
        stats.settleMs = performance.now() - startedAt;
        return true;
      }
      publish();
    }
    stats.settleMs = performance.now() - startedAt;
    return !cancelled;
  }

  async function prepare(): Promise<EntryShaderReadyStats> {
    const startedAt = performance.now();
    stats.runs += 1;
    stats.timedOut = false;
    stats.cancelled = false;
    stats.percent = 0;
    setPhase('waiting');
    const settled = await waitForSettledScene(startedAt);
    if (!settled || cancelled) {
      stats.totalMs = performance.now() - startedAt;
      setPhase(cancelled ? 'cancelled' : 'timeout');
      stats.cancelled = cancelled;
      stats.timedOut = !cancelled;
      return { ...stats };
    }

    const probe = camera.clone();
    probe.matrixAutoUpdate = false;
    probe.updateMatrixWorld(true);
    const materials = uniqueMaterials();
    stats.materials = materials.length;
    stats.programsBefore = renderer.info.programs?.length ?? 0;
    stats.percent = 15;
    setPhase('compile');
    const compileStartedAt = performance.now();
    try {
      if (supported === 'parallel') {
        await Promise.race([
          renderer.compileAsync(scene, probe),
          sleep(Math.max(0, deadlineMs - (performance.now() - startedAt))).then(() => { stats.timedOut = true; }),
        ]);
      } else {
        renderer.compile(scene, probe);
        await sleep(0);
      }
      stats.programsAfter = renderer.info.programs?.length ?? 0;
      stats.programsPending = pendingPrograms();
    } catch (error) {
      stats.lastError = error instanceof Error ? error.message : String(error);
    }
    stats.compileMs = performance.now() - compileStartedAt;
    stats.percent = 45;
    publish();

    const textures = uniqueTextures(materials);
    stats.textures = textures.length;
    setPhase('textures');
    const textureStartedAt = performance.now();
    for (let index = 0; index < textures.length; index += 1) {
      if (cancelled || stats.timedOut) break;
      if (performance.now() - startedAt > deadlineMs) {
        stats.timedOut = true;
        break;
      }
      try {
        renderer.initTexture(textures[index]);
      } catch (error) {
        stats.lastError = error instanceof Error ? error.message : String(error);
        break;
      }
      stats.uploaded = index + 1;
      stats.percent = 45 + Math.round(((index + 1) / Math.max(1, textures.length)) * 50);
      if ((index + 1) % textureChunk === 0) {
        publish();
        await sleep(0);
      }
    }
    stats.textureMs = performance.now() - textureStartedAt;
    stats.programsPending = pendingPrograms();
    stats.programsAfter = renderer.info.programs?.length ?? stats.programsAfter;
    stats.totalMs = performance.now() - startedAt;
    stats.percent = 100;
    setPhase(cancelled ? 'cancelled' : stats.timedOut ? 'timeout' : 'ready');
    return { ...stats };
  }

  return {
    stats: () => ({ ...stats }) as EntryShaderReadyStats,
    /** Idempotent while a preparation is in flight. */
    prepare() {
      if (disposed) return Promise.resolve({ ...stats });
      running ??= prepare().finally(() => { running = undefined; });
      return running;
    },
    cancel() {
      cancelled = true;
      stats.cancelled = true;
      publish();
    },
    reset() {
      cancelled = false;
      stats.runs = 0;
      stats.phase = 'idle';
      stats.percent = 0;
      publish();
    },
    dispose() {
      disposed = true;
      cancelled = true;
    },
  };
}

export type EntryShaderReady = ReturnType<typeof createEntryShaderReady>;
