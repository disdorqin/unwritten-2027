import type {Bounds3} from './asset-descriptor';

/**
 * PF02-C: offline multi-view atlas contract for distant vegetation / props.
 *
 * This module is deliberately pure (no three, no DOM). It defines the manifest
 * that the offline baker writes (`tools/build-impostor-atlas.mjs`), the runtime
 * LOD / direction selection with hysteresis, and the instance planning used by
 * the Three adapter. It never builds geometry, never loads textures and never
 * touches the authoritative scene graph: the caller keeps picking, collision
 * and world state.
 *
 * Atlas layout: `columns` direction tiles across, `elevations.length` rows down.
 * Each tile is `tileSize` square. Tile (column, row) shows the prototype seen
 * from azimuth `column * 2π / columns` with the camera at elevation
 * `elevations[row]` degrees. Tiles are rendered by an offline camera with a
 * view-aligned neutral light, never with the time-of-day sun.
 */

export const IMPOSTOR_MANIFEST_SCHEMA = 'town-engine-perf/impostor-manifest@1';
export const IMPOSTOR_SCHEMA_VERSION = 1;

/** Ineligible-to-bake kinds stay on the real 3D path forever. */
export const IMPOSTOR_EXEMPT_KINDS = ['interactive', 'pickable', 'walkable', 'landmark'] as const;

export interface ImpostorBounds extends Bounds3 {}

export interface ImpostorPrototype {
  /** Stable key shared by manifest, runtime and budget accounting. */
  key: string;
  domainId: string;
  spaceId: string;
  /** Geometry + material revision of the high-detail source this atlas baked from. */
  sourceRevision: string;
  /** Atlas file name relative to the manifest directory. */
  atlasFile: string;
  atlasRevision: string;
  atlasWidth: number;
  atlasHeight: number;
  tileSize: number;
  columns: number;
  /** Camera elevation per atlas row, degrees, ascending. Empty means [0]. */
  elevations: number[];
  /** Local-space pivot of the source (its origin in the baked bounds). */
  pivot: {x: number; y: number; z: number};
  bounds: ImpostorBounds;
  /** Alpha test used by both the bake and the runtime material. */
  alphaCutoff: number;
  /** Baked source lighting description; `view-aligned-neutral` bakes no sun. */
  lighting: 'view-aligned-neutral';
  /** Pixel format/colour space facts needed for a correct upload. */
  colorSpace: 'srgb';
  /** Estimated GPU bytes of the atlas (uncompressed RGBA8). */
  memoryBytes: number;
  /** Fraction of non-transparent pixels per tile, row-major, 0..1. */
  coverage: number[];
  /** Optional human note for the progress card / review. */
  note?: string;
}

export interface ImpostorManifest {
  schema: typeof IMPOSTOR_MANIFEST_SCHEMA;
  version: typeof IMPOSTOR_SCHEMA_VERSION;
  generatedAt: string;
  generator: string;
  prototypes: ImpostorPrototype[];
}

export interface ImpostorManifestProblem {
  key: string;
  field: string;
  problem: string;
}

/** LOD thresholds in projected screen pixels (PF02-C spec: near > 96, far < 32). */
export const IMPOSTOR_LOD_RULES = {
  /** Above this projected height the source mesh stays (or returns to) full 3D. */
  fullDetailPx: 96,
  /** Below this projected height the image impostor replaces the simplified 3D. */
  impostorPx: 32,
  /** 15–25% hysteresis; applied on both boundaries. */
  hysteresis: 0.2,
} as const;

export type Representation = 'full' | 'impostor';

export interface ImpostorLodSample {
  representation: Representation;
  projectedPx: number;
  /** True when the previous representation was kept because it is inside the hysteresis band. */
  heldByHysteresis: boolean;
}

export function validateImpostorManifest(manifest: ImpostorManifest): ImpostorManifestProblem[] {
  const problems: ImpostorManifestProblem[] = [];
  if (manifest.schema !== IMPOSTOR_MANIFEST_SCHEMA) {
    problems.push({key: '', field: 'schema', problem: `expected ${IMPOSTOR_MANIFEST_SCHEMA}`});
  }
  if (manifest.version !== IMPOSTOR_SCHEMA_VERSION) {
    problems.push({key: '', field: 'version', problem: `expected ${IMPOSTOR_SCHEMA_VERSION}`});
  }
  const seen = new Set<string>();
  manifest.prototypes.forEach((prototype, index) => {
    const key = prototype.key || `#${index}`;
    const at = (field: string, problem: string) => problems.push({key, field, problem});
    if (!prototype.key) at('key', 'required');
    else if (seen.has(prototype.key)) at('key', 'duplicate');
    seen.add(prototype.key);
    if (!prototype.domainId) at('domainId', 'required');
    if (!prototype.spaceId) at('spaceId', 'required');
    if (!prototype.sourceRevision) at('sourceRevision', 'required');
    if (!prototype.atlasFile) at('atlasFile', 'required');
    if (!prototype.atlasRevision) at('atlasRevision', 'required');
    if (!Number.isInteger(prototype.tileSize) || prototype.tileSize <= 0) at('tileSize', 'must be a positive integer');
    if (!Number.isInteger(prototype.columns) || prototype.columns < 4 || prototype.columns > 32) {
      at('columns', 'must be an integer between 4 and 32');
    }
    const rows = Math.max(1, prototype.elevations.length);
    if (prototype.elevations.length === 0) at('elevations', 'at least one elevation is required');
    for (let i = 1; i < prototype.elevations.length; i++) {
      if (!(prototype.elevations[i]! > prototype.elevations[i - 1]!)) at('elevations', 'must be strictly ascending');
    }
    if (prototype.atlasWidth !== prototype.columns * prototype.tileSize) {
      at('atlasWidth', `must be columns * tileSize (${prototype.columns * prototype.tileSize})`);
    }
    if (prototype.atlasHeight !== rows * prototype.tileSize) {
      at('atlasHeight', `must be rows * tileSize (${rows * prototype.tileSize})`);
    }
    if (!(prototype.alphaCutoff >= 0 && prototype.alphaCutoff < 1)) at('alphaCutoff', 'must be within [0, 1)');
    if (prototype.colorSpace !== 'srgb') at('colorSpace', 'only srgb is supported by the runtime');
    if (prototype.lighting !== 'view-aligned-neutral') at('lighting', 'only view-aligned-neutral is allowed');
    if (!isValidBounds(prototype.bounds)) at('bounds', 'min must be <= max and every value finite');
    if (!Number.isFinite(prototype.pivot.x) || !Number.isFinite(prototype.pivot.y) || !Number.isFinite(prototype.pivot.z)) {
      at('pivot', 'must be finite');
    }
    if (!Number.isFinite(prototype.memoryBytes) || prototype.memoryBytes <= 0) at('memoryBytes', 'must be positive');
    if (prototype.coverage.length !== prototype.columns * rows) {
      at('coverage', `must hold one entry per tile (${prototype.columns * rows})`);
    }
    for (const value of prototype.coverage) {
      if (!(value >= 0 && value <= 1)) at('coverage', 'entries must be within [0, 1]');
    }
  });
  return problems;
}

export function isValidBounds(bounds: ImpostorBounds): boolean {
  const values = [bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ];
  if (!values.every((value) => Number.isFinite(value))) return false;
  return bounds.maxX >= bounds.minX && bounds.maxY >= bounds.minY && bounds.maxZ >= bounds.minZ;
}

/** GPU bytes of one uncompressed RGBA8 atlas plus its 4/3 mip chain. */
export function impostorAtlasBytes(width: number, height: number): number {
  return Math.round(width * height * 4 * (4 / 3));
}

export function impostorPrototypeBytes(prototype: ImpostorPrototype): number {
  return impostorAtlasBytes(prototype.atlasWidth, prototype.atlasHeight);
}

/**
 * Projected height in CSS pixels of an object of `height` metres at `distance`
 * metres, using the vertical field of view. Screen-space LOD is defined on this
 * value, never on raw distance.
 */
export function projectedHeightPx(options: {
  height: number;
  distance: number;
  fovYRadians: number;
  viewportHeightPx: number;
}): number {
  const {height, distance, fovYRadians, viewportHeightPx} = options;
  if (!(height > 0) || distance <= 0 || !(fovYRadians > 0) || viewportHeightPx <= 0) return 0;
  return (height * viewportHeightPx) / (2 * distance * Math.tan(fovYRadians / 2));
}

/**
 * Hysteresis-aware representation choice.
 *
 * - `full` stays full until the object drops below `impostorPx`.
 * - `impostor` stays impostor until the object grows past `impostorPx * (1 + hysteresis)`.
 *
 * Keeping the previous representation inside the band is what prevents a
 * per-frame flip when the projected height jitters around the threshold.
 */
export function chooseImpostorRepresentation(
  previous: Representation | null,
  projectedPx: number,
): ImpostorLodSample {
  const rules = IMPOSTOR_LOD_RULES;
  const exitPx = rules.impostorPx * (1 + rules.hysteresis);
  if (previous === 'impostor') {
    if (projectedPx > exitPx) return {representation: 'full', projectedPx, heldByHysteresis: false};
    return {representation: 'impostor', projectedPx, heldByHysteresis: projectedPx > rules.impostorPx};
  }
  if (previous === 'full') {
    if (projectedPx < rules.impostorPx) return {representation: 'impostor', projectedPx, heldByHysteresis: false};
    return {representation: 'full', projectedPx, heldByHysteresis: projectedPx < exitPx};
  }
  // No previous frame: decide from the thresholds alone.
  return {
    representation: projectedPx < rules.impostorPx ? 'impostor' : 'full',
    projectedPx,
    heldByHysteresis: false,
  };
}

/** Nearest direction column for the camera azimuth (radians) around the object. */
export function impostorDirectionIndex(azimuthRadians: number, columns: number): number {
  if (!(columns > 0)) return 0;
  const turn = Math.PI * 2 / columns;
  let index = Math.round(azimuthRadians / turn) % columns;
  if (index < 0) index += columns;
  return index;
}

/** Nearest elevation row (degrees). */
export function impostorElevationIndex(elevations: readonly number[], elevationDegrees: number): number {
  if (elevations.length === 0) return 0;
  let best = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < elevations.length; i++) {
    const delta = Math.abs(elevations[i]! - elevationDegrees);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = i;
    }
  }
  return best;
}

/** Atlas tile index for a manifest, row-major (row * columns + column). */
export function impostorTileIndex(prototype: ImpostorPrototype, column: number, row: number): number {
  const columns = prototype.columns;
  const rows = Math.max(1, prototype.elevations.length);
  const safeColumn = ((column % columns) + columns) % columns;
  const safeRow = Math.max(0, Math.min(rows - 1, row));
  return safeRow * columns + safeColumn;
}

export interface ImpostorCandidate {
  key: string;
  prototypeKey: string;
  /** World position of the pivot (base) of the object. */
  x: number;
  y: number;
  z: number;
  /** Uniform visual scale applied to the prototype. */
  scale: number;
  /** Height of the source prototype in metres (unscaled). */
  height: number;
  /** Set by the caller when the object is exempt from impostors (interactive/landmark/...). */
  exempt?: boolean;
}

export interface ImpostorCamera {
  x: number;
  y: number;
  z: number;
  fovYRadians: number;
  viewportHeightPx: number;
}

export interface ImpostorInstancePlan {
  prototypeKey: string;
  key: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  column: number;
  row: number;
  tile: number;
  azimuthRadians: number;
  elevationDegrees: number;
  projectedPx: number;
  distance: number;
}

export interface ImpostorPlan {
  instances: ImpostorInstancePlan[];
  skippedExempt: number;
  skippedUnknownPrototype: number;
  skippedTooNear: number;
  skippedBudget: number;
  byPrototype: Record<string, number>;
  estimatedBytes: number;
}

/**
 * Pure planning step: chooses the impostor set for one frame. Instances are
 * ordered by distance (nearest first) so the budget keeps what a player can
 * actually distinguish. No three or DOM access; the adapter only uploads this.
 */
export function planImpostorInstances(options: {
  candidates: readonly ImpostorCandidate[];
  prototypes: readonly ImpostorPrototype[];
  camera: ImpostorCamera;
  /** Previous representation per candidate key; used for hysteresis. */
  previous?: ReadonlyMap<string, Representation>;
  /** Hard instance budget across all prototypes (memory/CPU bound). */
  maxInstances: number;
  /** Atlas memory budget in bytes; prototypes above it are refused. */
  maxAtlasBytes?: number;
}): ImpostorPlan {
  const prototypes = new Map(options.prototypes.map((prototype) => [prototype.key, prototype]));
  const previous = options.previous;
  const maxAtlasBytes = options.maxAtlasBytes ?? Number.POSITIVE_INFINITY;
  const rejectedPrototypes = new Set<string>();
  for (const prototype of options.prototypes) {
    if (impostorPrototypeBytes(prototype) > maxAtlasBytes) rejectedPrototypes.add(prototype.key);
  }
  const rows: {plan: ImpostorInstancePlan}[] = [];
  let skippedExempt = 0;
  let skippedUnknownPrototype = 0;
  let skippedTooNear = 0;
  for (const candidate of options.candidates) {
    if (candidate.exempt) {
      skippedExempt++;
      continue;
    }
    const prototype = prototypes.get(candidate.prototypeKey);
    if (!prototype || rejectedPrototypes.has(prototype.key)) {
      skippedUnknownPrototype++;
      continue;
    }
    const dx = candidate.x - options.camera.x;
    const dy = candidate.y - options.camera.y;
    const dz = candidate.z - options.camera.z;
    const distance = Math.hypot(dx, dy, dz);
    const height = candidate.height * candidate.scale;
    const projectedPx = projectedHeightPx({
      height,
      distance,
      fovYRadians: options.camera.fovYRadians,
      viewportHeightPx: options.camera.viewportHeightPx,
    });
    const choice = chooseImpostorRepresentation(previous?.get(candidate.key) ?? null, projectedPx);
    if (choice.representation !== 'impostor') {
      skippedTooNear++;
      continue;
    }
    const azimuthRadians = Math.atan2(dx, dz);
    const elevationDegrees = (Math.atan2(-dy, Math.max(1e-6, Math.hypot(dx, dz))) * 180) / Math.PI;
    const column = impostorDirectionIndex(azimuthRadians, prototype.columns);
    const row = impostorElevationIndex(prototype.elevations, elevationDegrees);
    rows.push({
      plan: {
        prototypeKey: prototype.key,
        key: candidate.key,
        x: candidate.x,
        y: candidate.y,
        z: candidate.z,
        scale: candidate.scale,
        column,
        row,
        tile: impostorTileIndex(prototype, column, row),
        azimuthRadians,
        elevationDegrees,
        projectedPx,
        distance,
      },
    });
  }
  rows.sort((a, b) => a.plan.distance - b.plan.distance || (a.plan.key < b.plan.key ? -1 : a.plan.key > b.plan.key ? 1 : 0));
  const limit = Math.max(0, Math.floor(options.maxInstances));
  const kept = rows.slice(0, limit).map((entry) => entry.plan);
  const skippedBudget = rows.length - kept.length;
  const byPrototype: Record<string, number> = {};
  for (const instance of kept) byPrototype[instance.prototypeKey] = (byPrototype[instance.prototypeKey] ?? 0) + 1;
  let estimatedBytes = 0;
  for (const key of Object.keys(byPrototype)) {
    const prototype = prototypes.get(key);
    if (prototype) estimatedBytes += impostorPrototypeBytes(prototype);
  }
  return {
    instances: kept,
    skippedExempt,
    skippedUnknownPrototype,
    skippedTooNear,
    skippedBudget,
    byPrototype,
    estimatedBytes,
  };
}

/**
 * Memory plan for a set of prototypes: refuses to load atlases past the device
 * budget, keeping the nearer/cheaper prototypes. Pure accounting used by the
 * allocator and by the tests that guard the design budget.
 */
export function planImpostorMemory(options: {
  prototypes: readonly ImpostorPrototype[];
  maxBytes: number;
  maxTextureSize?: number;
}): {load: string[]; skip: {key: string; bytes: number; reason: string}[]; bytes: number} {
  const maxTextureSize = options.maxTextureSize ?? Number.POSITIVE_INFINITY;
  const load: string[] = [];
  const skip: {key: string; bytes: number; reason: string}[] = [];
  let bytes = 0;
  const ordered = [...options.prototypes].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  for (const prototype of ordered) {
    const atlasBytes = impostorPrototypeBytes(prototype);
    if (prototype.atlasWidth > maxTextureSize || prototype.atlasHeight > maxTextureSize) {
      skip.push({key: prototype.key, bytes: atlasBytes, reason: 'texture-size'});
      continue;
    }
    if (bytes + atlasBytes > options.maxBytes) {
      skip.push({key: prototype.key, bytes: atlasBytes, reason: 'memory-budget'});
      continue;
    }
    bytes += atlasBytes;
    load.push(prototype.key);
  }
  return {load, skip, bytes};
}

/** Human readable labels for the progress card / review notes. */
export const IMPOSTOR_LOD_EXPLAIN: Record<string, string> = {
  'full-detail-px': `投影高度 > ${IMPOSTOR_LOD_RULES.fullDetailPx}px 保持或返回高精度 3D`,
  'impostor-px': `投影高度 < ${IMPOSTOR_LOD_RULES.impostorPx}px 才切图片替身`,
  'hysteresis': `${IMPOSTOR_LOD_RULES.hysteresis * 100}% 滞回防止边界抖动`,
  'no-sun': '离线图集使用视角对齐中性光，不烘昼夜太阳方向',
};
