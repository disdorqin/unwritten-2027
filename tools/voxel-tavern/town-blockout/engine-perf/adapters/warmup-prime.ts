/**
 * What a seam warm-up actually has to do once a stream leaves the retention
 * warm-up queue: compile the shader programs and upload the textures before the
 * player looks at it. The queue decides WHEN; this decides WHAT the warm call
 * does. It never draws the seam: `renderer.compile` prepares programs and
 * `renderer.initTexture` uploads a texture on the next use, so the seam stays
 * invisible while its GPU-side cost is paid ahead of time.
 *
 * A seam's vertex buffers still upload on its first real draw: three has no
 * public API to pre-upload attribute buffers without a draw call. That is a
 * known, documented limit; this module must not pretend to fix it.
 */

/** Structural renderer surface so tests do not need a WebGL context. */
export type WarmRendererLike = {
  compile(object: unknown, camera?: unknown): void;
  initTexture(texture: unknown): void;
  info?: {
    programs?: ArrayLike<unknown>;
    memory?: {textures?: number};
  };
};

type WarmMaterialLike = Record<string, unknown>;

/** Structural object surface: anything three-like with `traverse`. */
export type WarmObjectLike = {
  traverse(callback: (object: unknown) => void): void;
  visible?: boolean;
};

export type WarmSeam = {
  id: string;
  object: WarmObjectLike;
  camera?: unknown;
};

export type PrimeStats = {
  id: string;
  programsBefore: number;
  programsAfter: number;
  compiledPrograms: number;
  textures: number;
  uploadedTextures: number;
  skippedTextures: number;
  milliseconds: number;
  budgetExceeded: boolean;
};

export type PrimeOptions = {
  /** Warm-up budget for this seam; the queue decides the frame-level budget. */
  budgetMs?: number;
  now?: () => number;
  maxTextures?: number;
};

/** Material texture slots worth priming. Order is irrelevant; a set dedupes. */
export const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'lightMap',
  'alphaMap',
  'envMap',
  'specularMap',
  'bumpMap',
  'displacementMap',
  'clearcoatMap',
  'sheenColorMap',
  'transmissionMap',
] as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Collect the unique textures a seam's materials reference. Textures are
 * deduped by identity because shared materials (the town is mostly shared
 * prototypes) would otherwise upload the same texture once per mesh.
 */
export function collectSeamTextures(object: WarmObjectLike, maxTextures = Number.POSITIVE_INFINITY): {
  textures: unknown[];
  skipped: number;
} {
  const seen = new Set<unknown>();
  const textures: unknown[] = [];
  let skipped = 0;
  object.traverse((child) => {
    if (!isObject(child)) return;
    const rawMaterial = child.material;
    if (rawMaterial === undefined || rawMaterial === null) return;
    const materials = Array.isArray(rawMaterial) ? rawMaterial : [rawMaterial];
    for (const material of materials) {
      if (!isObject(material)) continue;
      for (const slot of MATERIAL_TEXTURE_SLOTS) {
        const texture = material[slot];
        if (!isObject(texture)) continue;
        if (seen.has(texture)) continue;
        if (textures.length >= maxTextures) {
          skipped += 1;
          continue;
        }
        seen.add(texture);
        textures.push(texture);
      }
    }
  });
  return {textures, skipped};
}

/**
 * Prime one seam: compile programs, upload textures, report what it cost.
 * The object is expected to be already attached to its final parent (three's
 * `compile` walks the subtree it is given, world transform included).
 */
export function primeSeam(
  renderer: WarmRendererLike,
  seam: WarmSeam,
  options: PrimeOptions = {},
): PrimeStats {
  const now = options.now ?? (() => performance.now());
  const budgetMs = options.budgetMs ?? Number.POSITIVE_INFINITY;
  const started = now();
  const programsBefore = renderer.info?.programs?.length ?? 0;

  renderer.compile(seam.object, seam.camera);
  const programsAfter = renderer.info?.programs?.length ?? 0;

  const {textures, skipped} = collectSeamTextures(seam.object, options.maxTextures);
  let uploadedTextures = 0;
  for (const texture of textures) {
    // Budget is checked between uploads so a huge shared atlas cannot stall a
    // whole idle window; the remainder stays in the queue and is retried.
    if (now() - started > budgetMs) break;
    renderer.initTexture(texture);
    uploadedTextures += 1;
  }

  const milliseconds = Math.max(0, now() - started);
  return {
    id: seam.id,
    programsBefore,
    programsAfter,
    compiledPrograms: programsAfter - programsBefore,
    textures: textures.length,
    uploadedTextures,
    skippedTextures: skipped,
    milliseconds,
    budgetExceeded: milliseconds > budgetMs,
  };
}

/** Convenience wrapper used by hosts that keep seams as `{id, object}` pairs. */
export function primeSeams(
  renderer: WarmRendererLike,
  seams: ReadonlyArray<WarmSeam>,
  options: PrimeOptions = {},
): PrimeStats[] {
  return seams.map((seam) => primeSeam(renderer, seam, options));
}

export type PrimedWarmOptions = {
  renderer: WarmRendererLike;
  /** Host map from a warm-up seam id to the object that seam represents. */
  resolve: (id: string) => WarmSeam | undefined;
  prime?: PrimeOptions;
  onStats?: (stats: PrimeStats) => void;
};

/**
 * Adapt `primeSeam` to `RetentionWarmupDriver`'s `warm(ids)` contract. The
 * driver expects a boolean: `false` marks the whole batch failed so the queue
 * can retry later. An unresolved id is a wiring error, not a transient miss —
 * the feed only emits ids for loaded cells — so it fails the batch.
 */
export function createPrimedWarm(options: PrimedWarmOptions): (ids: readonly string[]) => boolean {
  return (ids) => {
    let ok = true;
    for (const id of ids) {
      const seam = options.resolve(id);
      if (!seam) {
        ok = false;
        continue;
      }
      const stats = primeSeam(options.renderer, seam, options.prime);
      options.onStats?.(stats);
    }
    return ok;
  };
}
