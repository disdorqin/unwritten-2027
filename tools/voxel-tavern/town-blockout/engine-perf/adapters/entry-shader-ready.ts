import type { Camera, Light, Material, Object3D, Scene, Texture, WebGLRenderer } from 'three';

/**
 * F-F06 entry shader readiness (candidate, default off).
 *
 * The cold first turn renders streamed content for the first time and three
 * links each program synchronously inside `renderer.render`; the cold trace
 * attributes 6.07s / 10,893 samples to `getProgramInfoLog`. This adapter moves
 * that work into the entry window for whatever the host considers the entry
 * neighbourhood:
 *
 * 1. wait until the scene signature (geometries, unique materials, programs,
 *    visible lights) has been quiet for `settleMs`, and until the host's
 *    `readyWhen()` says the required region manifest is present;
 * 2. compile with `renderer.compileAsync` when KHR_parallel_shader_compile is
 *    available, and only accept completion after every program reports
 *    `isReady()`;
 * 3. upload the textures those materials reference with `renderer.initTexture`;
 * 4. if the scene changed during the round (a streamed chunk, landmark or light
 *    set landed), run another bounded round instead of declaring readiness on a
 *    stale scene;
 * 5. report progress, honour a deadline, allow cancel/retry, and never render
 *    or rotate the real camera (a matrix-frozen probe clone is used).
 *
 * Every run is generation-scoped: a timeout, cancel, reset or dispose makes any
 * late `compileAsync` resolution inert, so a superseded attempt can never write
 * `ready` into the next attempt.
 *
 * Without KHR_parallel_shader_compile the fallback calls `compile()` once and
 * then verifies programs that expose `isReady()`; a synchronous compile cannot
 * be interrupted by JavaScript, so `hardDeadline` is false in that mode and the
 * caller must treat the deadline as best-effort rather than a guarantee.
 */

export interface EntryShaderReadyStats {
  enabled: boolean;
  supported: 'parallel' | 'sync-fallback';
  hardDeadline: boolean;
  phase: 'idle' | 'waiting' | 'compile' | 'textures' | 'verifying' | 'ready' | 'timeout' | 'cancelled' | 'failed';
  generation: number;
  runs: number;
  rounds: number;
  percent: number;
  materials: number;
  textures: number;
  uploaded: number;
  geometries: number;
  programsBefore: number;
  programsAfter: number;
  programsPending: number;
  lights: number;
  settleMs: number;
  compileMs: number;
  textureMs: number;
  verifyMs: number;
  totalMs: number;
  deadlineMs: number;
  timedOut: boolean;
  cancelled: boolean;
  superseded: number;
  lastError?: string;
}

export interface EntryShaderReadyOptions {
  /** How long the scene signature must stay unchanged before compiling. */
  settleMs?: number;
  /** Deadline for the whole preparation (best effort in sync fallback). */
  deadlineMs?: number;
  /** Maximum compile rounds when the scene keeps streaming new content. */
  maxRounds?: number;
  /** How long to wait for programs to report isReady() after compiling. */
  linkWaitMs?: number;
  /** Yield to the browser every N textures so the loading UI can paint. */
  textureChunk?: number;
  /** Host-side region manifest gate: true only when the entry neighbourhood is present. */
  readyWhen?: () => boolean;
  /** Called with a snapshot whenever phase or counters change. */
  onProgress?: (stats: EntryShaderReadyStats) => void;
}

const TEXTURE_KEYS = [
  'map', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap',
  'roughnessMap', 'metalnessMap', 'alphaMap', 'envMap', 'specularMap', 'gradientMap',
  'clearcoatMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap',
  'anisotropyMap', 'specularColorMap', 'specularIntensityMap', 'clearcoatNormalMap',
] as const;

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

type ProgramLike = { isReady?: () => boolean };

export function createEntryShaderReady(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  options: EntryShaderReadyOptions = {},
) {
  const settleMs = options.settleMs ?? 900;
  const deadlineMs = options.deadlineMs ?? 20000;
  const maxRounds = Math.max(1, options.maxRounds ?? 3);
  const linkWaitMs = options.linkWaitMs ?? 4000;
  const textureChunk = options.textureChunk ?? 12;
  const supported: EntryShaderReadyStats['supported'] =
    renderer.extensions.has('KHR_parallel_shader_compile') ? 'parallel' : 'sync-fallback';
  const hardDeadline = supported === 'parallel';

  let generation = 0;
  let disposed = false;
  let running: { generation: number; promise: Promise<EntryShaderReadyStats> } | undefined;
  let currentDeadlineAt = 0;

  const stats: EntryShaderReadyStats = {
    enabled: true,
    supported,
    hardDeadline,
    phase: 'idle',
    generation: 0,
    runs: 0,
    rounds: 0,
    percent: 0,
    materials: 0,
    textures: 0,
    uploaded: 0,
    geometries: 0,
    programsBefore: 0,
    programsAfter: 0,
    programsPending: 0,
    lights: 0,
    settleMs: 0,
    compileMs: 0,
    textureMs: 0,
    verifyMs: 0,
    totalMs: 0,
    deadlineMs,
    timedOut: false,
    cancelled: false,
    superseded: 0,
  };

  function isCurrent(gen: number) {
    return gen === generation && !disposed;
  }

  function publish() {
    options.onProgress?.({ ...stats });
  }

  function setPhase(phase: EntryShaderReadyStats['phase']) {
    stats.phase = phase;
    publish();
  }

  /** Generation-checked phase transition; a stale attempt can never publish. */
  function setPhaseIfCurrent(gen: number, phase: EntryShaderReadyStats['phase']) {
    if (!isCurrent(gen)) {
      stats.superseded += 1;
      return false;
    }
    setPhase(phase);
    return true;
  }

  function remaining() {
    return currentDeadlineAt - performance.now();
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

  function visibleLights(): number {
    let count = 0;
    scene.traverse((object: Object3D) => {
      const light = object as Light & { isLight?: boolean };
      if (light.isLight && object.visible) count += 1;
    });
    return count;
  }

  function sceneSignature() {
    return [
      renderer.info.memory.geometries,
      renderer.info.programs?.length ?? 0,
      uniqueMaterials().length,
      visibleLights(),
    ].join('/');
  }

  function pendingPrograms(): number {
    const programs = (renderer.info.programs ?? []) as ProgramLike[];
    return programs.reduce((count, program) => {
      // Without the parallel-compile extension programs are linked synchronously
      // inside compile(); only an explicit isReady()===false is "pending".
      if (typeof program.isReady !== 'function') return count;
      return count + (program.isReady() ? 0 : 1);
    }, 0);
  }

  /** Sleep until a deadline; returns false when the attempt ran out of time. */
  async function sleepWithin(gen: number, ms: number): Promise<boolean> {
    const until = Math.min(ms, remaining());
    if (until <= 0) return false;
    await sleep(until);
    return isCurrent(gen) && remaining() > 0;
  }

  async function waitForQuietScene(gen: number): Promise<'settled' | 'timeout' | 'cancelled'> {
    const since = performance.now();
    let signature = sceneSignature();
    let signatureSince = since;
    stats.geometries = renderer.info.memory.geometries;
    stats.lights = visibleLights();
    while (isCurrent(gen)) {
      if (remaining() <= 0) return 'timeout';
      const readyByHost = options.readyWhen?.() ?? true;
      const next = sceneSignature();
      stats.geometries = renderer.info.memory.geometries;
      stats.lights = visibleLights();
      stats.materials = uniqueMaterials().length;
      stats.settleMs = performance.now() - since;
      stats.percent = Math.min(10, (stats.settleMs / deadlineMs) * 10);
      publish();
      if (next !== signature) {
        signature = next;
        signatureSince = performance.now();
      } else if (readyByHost && performance.now() - signatureSince >= settleMs) {
        return 'settled';
      }
      const wait = Math.min(120, Math.max(16, remaining()));
      if (!(await sleepWithin(gen, wait))) return isCurrent(gen) ? 'timeout' : 'cancelled';
    }
    return 'cancelled';
  }

  async function compileRound(gen: number, round: number): Promise<boolean> {
    const probe = camera.clone();
    probe.matrixAutoUpdate = false;
    probe.updateMatrixWorld(true);
    const materials = uniqueMaterials();
    stats.materials = materials.length;
    stats.programsBefore = renderer.info.programs?.length ?? 0;
    stats.percent = 15;
    if (!setPhaseIfCurrent(gen, 'compile')) return false;
    const compileStartedAt = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    stats.lastError = undefined;
    try {
      if (supported === 'parallel') {
        const deadline = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('entry-compile-deadline')), Math.max(1, remaining()));
        });
        try {
          await Promise.race([renderer.compileAsync(scene, probe), deadline]);
        } finally {
          if (timer) clearTimeout(timer);
          timer = undefined;
        }
      } else {
        renderer.compile(scene, probe);
        await sleep(0);
      }
    } catch (error) {
      if (!isCurrent(gen)) {
        stats.superseded += 1;
        return false;
      }
      stats.compileMs = performance.now() - compileStartedAt;
      const message = error instanceof Error ? error.message : String(error);
      stats.lastError = message;
      if (message === 'entry-compile-deadline' || remaining() <= 0) {
        stats.timedOut = true;
        setPhase('timeout');
      } else {
        setPhase('failed');
      }
      return false;
    }
    stats.compileMs = performance.now() - compileStartedAt;
    if (!isCurrent(gen)) return false;

    // A streaming chunk or light-set change during compile invalidates the
    // compiled programs: re-check the signature and run another round.
    const afterSignature = sceneSignature();
    stats.rounds = round;
    stats.materials = uniqueMaterials().length;
    stats.programsAfter = renderer.info.programs?.length ?? 0;
    if (afterSignature !== signatureAtRoundStart && round < maxRounds) {
      signatureAtRoundStart = afterSignature;
      return true; // loop again
    }
    stats.percent = 45;
    publish();

    const textures = uniqueTextures(materials);
    stats.textures = textures.length;
    stats.uploaded = 0;
    if (!setPhaseIfCurrent(gen, 'textures')) return false;
    const textureStartedAt = performance.now();
    for (let index = 0; index < textures.length; index += 1) {
      if (!isCurrent(gen)) return false;
      if (remaining() <= 0) {
        stats.timedOut = true;
        setPhase('timeout');
        return false;
      }
      try {
        renderer.initTexture(textures[index]);
      } catch (error) {
        stats.lastError = error instanceof Error ? error.message : String(error);
        setPhase('failed');
        return false;
      }
      stats.uploaded = index + 1;
      stats.percent = 45 + Math.round(((index + 1) / Math.max(1, textures.length)) * 50);
      if ((index + 1) % textureChunk === 0) {
        publish();
        await sleep(0);
        if (!isCurrent(gen)) return false;
      }
    }
    stats.textureMs += performance.now() - textureStartedAt;
    return true;
  }

  let signatureAtRoundStart = '';

  async function verifyPrograms(gen: number): Promise<boolean> {
    if (!setPhaseIfCurrent(gen, 'verifying')) return false;
    const startedAt = performance.now();
    stats.percent = 96;
    while (isCurrent(gen) && performance.now() - startedAt <= linkWaitMs) {
      stats.programsAfter = renderer.info.programs?.length ?? 0;
      stats.programsPending = pendingPrograms();
      stats.verifyMs = performance.now() - startedAt;
      publish();
      if (stats.programsPending === 0) return true;
      if (!(await sleepWithin(gen, 50))) break;
    }
    stats.programsPending = pendingPrograms();
    if (isCurrent(gen)) {
      stats.timedOut = true;
      setPhase('timeout');
    }
    return false;
  }

  /** Resolve a superseded attempt without writing into the next attempt's stats. */
  function cancelledSnapshot(gen: number): EntryShaderReadyStats {
    if (gen === generation && !disposed) {
      stats.superseded += 1;
      stats.cancelled = true;
      stats.phase = 'cancelled';
      publish();
    }
    return { ...stats, phase: 'cancelled', cancelled: true, generation: gen };
  }

  async function run(gen: number): Promise<EntryShaderReadyStats> {
    const startedAt = performance.now();
    currentDeadlineAt = startedAt + deadlineMs;
    stats.runs += 1;
    stats.rounds = 0;
    stats.timedOut = false;
    stats.cancelled = false;
    stats.percent = 0;
    stats.uploaded = 0;
    stats.materials = 0;
    stats.textures = 0;
    stats.programsBefore = 0;
    stats.programsAfter = 0;
    stats.programsPending = 0;
    stats.lights = 0;
    stats.settleMs = 0;
    stats.compileMs = 0;
    stats.textureMs = 0;
    stats.verifyMs = 0;
    stats.totalMs = 0;
    stats.lastError = undefined;
    stats.generation = gen;
    setPhaseIfCurrent(gen, 'waiting');

    const settled = await waitForQuietScene(gen);
    if (settled !== 'settled') {
      if (!isCurrent(gen)) return cancelledSnapshot(gen);
      stats.timedOut = settled === 'timeout';
      stats.totalMs = performance.now() - startedAt;
      setPhase(stats.timedOut ? 'timeout' : 'cancelled');
      publish();
      return { ...stats };
    }

    signatureAtRoundStart = sceneSignature();
    for (let round = 1; round <= maxRounds; round += 1) {
      const ok = await compileRound(gen, round);
      if (!ok) {
        if (!isCurrent(gen)) return cancelledSnapshot(gen);
        stats.totalMs = performance.now() - startedAt;
        stats.percent = stats.timedOut ? stats.percent : 0;
        publish();
        return { ...stats };
      }
      if (!isCurrent(gen)) return cancelledSnapshot(gen);
      if (stats.phase !== 'compile') break; // textures finished
      signatureAtRoundStart = sceneSignature();
    }

    if (!(await verifyPrograms(gen))) {
      if (!isCurrent(gen)) return cancelledSnapshot(gen);
      stats.totalMs = performance.now() - startedAt;
      publish();
      return { ...stats };
    }

    stats.totalMs = performance.now() - startedAt;
    stats.percent = 100;
    if (!setPhaseIfCurrent(gen, 'ready')) return cancelledSnapshot(gen);
    return { ...stats };
  }

  return {
    stats: () => ({ ...stats }) as EntryShaderReadyStats,
    /** Start (or join) a preparation. A second call never starts a second run. */
    prepare(): Promise<EntryShaderReadyStats> {
      if (disposed) return Promise.resolve({ ...stats, phase: 'cancelled', cancelled: true });
      if (running) return running.promise;
      generation += 1;
      const gen = generation;
      const promise = run(gen).finally(() => {
        if (running?.generation === gen) running = undefined;
      });
      running = { generation: gen, promise };
      return promise;
    },
    /** Cancel the current attempt; a late compile resolution becomes inert. */
    cancel() {
      if (running) {
        generation += 1;
        stats.superseded += 1;
      }
      stats.cancelled = true;
      if (stats.phase !== 'ready' && stats.phase !== 'failed') stats.phase = 'cancelled';
      publish();
    },
    /** Discard the finished attempt's counters and allow a fresh run. */
    reset() {
      generation += 1;
      running = undefined;
      stats.phase = 'idle';
      stats.percent = 0;
      stats.cancelled = false;
      stats.timedOut = false;
      stats.totalMs = 0;
      stats.lastError = undefined;
      publish();
    },
    dispose() {
      disposed = true;
      generation += 1;
      running = undefined;
    },
  };
}

export type EntryShaderReady = ReturnType<typeof createEntryShaderReady>;
