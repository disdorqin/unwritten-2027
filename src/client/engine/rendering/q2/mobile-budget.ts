/**
 * Q2 mobile tiering, part 3: per-tier resource budgets.
 *
 * Contract (read before wiring):
 *  - Budgets are RENDER / UPLOAD / CACHE limits only. They never touch the joystick, jump,
 *    look, interaction, fullscreen or portrait/landscape handling.
 *  - `estimatedBytes` is a HEURISTIC ESTIMATE derived from the budget table. It is not OS
 *    reported VRAM, not `performance.memory`, and not a measurement. `estimateKind` says so
 *    in the data so no consumer can present it as a device fact.
 *  - Every field can be overridden by the host through `MobileBudgetOverrides`; invalid
 *    overrides throw instead of being silently clamped.
 *
 * NOT VERIFIED ON DEVICE. The numbers are provisional engineering budgets chosen from
 * commonly cited mobile texture/shadow limits, not from a measured phone
 * (`external-pending`, `untested-on-device`).
 */

import type { MobileTier } from './mobile-capabilities';
import { FRAME_INTERVAL_MS, renderScalePolicyForTier, type FramePacingTarget } from './mobile-pacing';

export interface TextureBudget {
  maxDimension: number;
  maxCount: number;
  /** Hard cap on the sum of texels across the working set; bounds memory better than maxCount alone. */
  maxTotalTexels: number;
  anisotropy: number;
  mipmaps: boolean;
  /** Bytes per texel assumed by the estimate (4 = uncompressed RGBA8). */
  bytesPerTexel: number;
  preferCompressed: boolean;
  estimatedBytes: number;
}

export interface ShadowBudget {
  enabled: boolean;
  cascades: number;
  resolution: number;
  /** Shadow maps are refreshed every N frames; >1 trades latency for cost. */
  updateEveryFrames: number;
  softFiltering: boolean;
  estimatedBytes: number;
}

export interface ParticleBudget {
  maxCount: number;
  maxEmitters: number;
}

export interface LodBudget {
  /** Multiplier on LOD switch distances. <1 pulls detail in sooner. */
  distanceScale: number;
  maxDrawDistance: number;
  /** Screen-space-error thresholds handed to the HLOD controller; refine must stay above coarsen. */
  refineAboveSse: number;
  coarsenBelowSse: number;
}

export interface CacheBudget {
  lruEntries: number;
  maxBytes: number;
}

export interface UploadBudget {
  maxBytesPerFrame: number;
  maxUploadsPerFrame: number;
}

export interface RenderScaleBudget {
  minScale: number;
  maxScale: number;
  initialScale: number;
}

export interface PacingBudget {
  /** Always 60 for a decided tier: no tier is locked to 30, downgrade is evidence driven. */
  initialTarget: FramePacingTarget;
  targetFrameMs: number;
}

export interface MobileBudget {
  tier: MobileTier;
  renderingAllowed: boolean;
  textures: TextureBudget;
  shadows: ShadowBudget;
  particles: ParticleBudget;
  lod: LodBudget;
  cache: CacheBudget;
  upload: UploadBudget;
  renderScale: RenderScaleBudget;
  pacing: PacingBudget;
  /** Textures + shadows + cache. Heuristic estimate, never an OS VRAM reading. */
  estimatedBytes: number;
  /** Textures + shadows only. Heuristic estimate, never an OS VRAM reading. */
  estimatedGpuBytes: number;
  estimatedBytesBreakdown: { textures: number; shadows: number; cache: number };
  estimateKind: 'heuristic-estimate-not-os-vram';
  notes: readonly string[];
}

export interface MobileBudgetOverrides {
  textures?: Partial<Omit<TextureBudget, 'estimatedBytes'>>;
  shadows?: Partial<Omit<ShadowBudget, 'estimatedBytes'>>;
  particles?: Partial<ParticleBudget>;
  lod?: Partial<LodBudget>;
  cache?: Partial<CacheBudget>;
  upload?: Partial<UploadBudget>;
  renderScale?: Partial<RenderScaleBudget>;
}

interface BudgetTable {
  textures: Omit<TextureBudget, 'estimatedBytes'>;
  shadows: Omit<ShadowBudget, 'estimatedBytes'>;
  particles: ParticleBudget;
  lod: LodBudget;
  cache: CacheBudget;
  upload: UploadBudget;
}

const MIP_FACTOR = 4 / 3;

const BUDGET_TABLES: Readonly<Record<MobileTier, BudgetTable>> = Object.freeze({
  high: Object.freeze({
    textures: Object.freeze({
      maxDimension: 2048, maxCount: 64, maxTotalTexels: 16_000_000, anisotropy: 8,
      mipmaps: true, bytesPerTexel: 4, preferCompressed: true,
    }),
    shadows: Object.freeze({ enabled: true, cascades: 3, resolution: 1536, updateEveryFrames: 1, softFiltering: true }),
    particles: Object.freeze({ maxCount: 4000, maxEmitters: 48 }),
    lod: Object.freeze({ distanceScale: 1, maxDrawDistance: 220, refineAboveSse: 3, coarsenBelowSse: 2 }),
    cache: Object.freeze({ lruEntries: 256, maxBytes: 48 * 1024 * 1024 }),
    upload: Object.freeze({ maxBytesPerFrame: 2_000_000, maxUploadsPerFrame: 24 }),
  }),
  medium: Object.freeze({
    textures: Object.freeze({
      maxDimension: 2048, maxCount: 48, maxTotalTexels: 9_000_000, anisotropy: 4,
      mipmaps: true, bytesPerTexel: 4, preferCompressed: true,
    }),
    shadows: Object.freeze({ enabled: true, cascades: 2, resolution: 1024, updateEveryFrames: 2, softFiltering: true }),
    particles: Object.freeze({ maxCount: 2000, maxEmitters: 24 }),
    lod: Object.freeze({ distanceScale: 0.85, maxDrawDistance: 180, refineAboveSse: 3.5, coarsenBelowSse: 2.5 }),
    cache: Object.freeze({ lruEntries: 128, maxBytes: 24 * 1024 * 1024 }),
    upload: Object.freeze({ maxBytesPerFrame: 1_000_000, maxUploadsPerFrame: 16 }),
  }),
  low: Object.freeze({
    textures: Object.freeze({
      maxDimension: 1024, maxCount: 32, maxTotalTexels: 4_000_000, anisotropy: 2,
      mipmaps: true, bytesPerTexel: 4, preferCompressed: true,
    }),
    shadows: Object.freeze({ enabled: false, cascades: 0, resolution: 0, updateEveryFrames: 0, softFiltering: false }),
    particles: Object.freeze({ maxCount: 800, maxEmitters: 12 }),
    lod: Object.freeze({ distanceScale: 0.7, maxDrawDistance: 120, refineAboveSse: 4, coarsenBelowSse: 3 }),
    cache: Object.freeze({ lruEntries: 64, maxBytes: 12 * 1024 * 1024 }),
    upload: Object.freeze({ maxBytesPerFrame: 500_000, maxUploadsPerFrame: 8 }),
  }),
  unsupported: Object.freeze({
    textures: Object.freeze({
      maxDimension: 0, maxCount: 0, maxTotalTexels: 0, anisotropy: 0,
      mipmaps: false, bytesPerTexel: 4, preferCompressed: false,
    }),
    shadows: Object.freeze({ enabled: false, cascades: 0, resolution: 0, updateEveryFrames: 0, softFiltering: false }),
    particles: Object.freeze({ maxCount: 0, maxEmitters: 0 }),
    lod: Object.freeze({ distanceScale: 0, maxDrawDistance: 0, refineAboveSse: 4, coarsenBelowSse: 3 }),
    cache: Object.freeze({ lruEntries: 0, maxBytes: 0 }),
    upload: Object.freeze({ maxBytesPerFrame: 0, maxUploadsPerFrame: 0 }),
  }),
});

function requireFinite(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${name} must be a finite number`);
  return value;
}

function requireNonNegative(value: unknown, name: string): number {
  const numeric = requireFinite(value, name);
  if (numeric < 0) throw new RangeError(`${name} must be non-negative`);
  return numeric;
}

function requireInteger(value: unknown, name: string): number {
  const numeric = requireNonNegative(value, name);
  if (!Number.isInteger(numeric)) throw new RangeError(`${name} must be an integer`);
  return numeric;
}

export function estimateTextureBytes(textures: Omit<TextureBudget, 'estimatedBytes'>): number {
  const dimension = requireInteger(textures.maxDimension, 'textures.maxDimension');
  const count = requireInteger(textures.maxCount, 'textures.maxCount');
  const totalTexels = requireInteger(textures.maxTotalTexels, 'textures.maxTotalTexels');
  const bytesPerTexel = requireFinite(textures.bytesPerTexel, 'textures.bytesPerTexel');
  if (bytesPerTexel <= 0) throw new RangeError('textures.bytesPerTexel must be positive');
  const worstCaseTexels = count * dimension * dimension;
  const texels = Math.min(worstCaseTexels, totalTexels);
  return Math.round(texels * bytesPerTexel * (textures.mipmaps ? MIP_FACTOR : 1));
}

export function estimateShadowBytes(shadows: Omit<ShadowBudget, 'estimatedBytes'>): number {
  if (!shadows.enabled) return 0;
  const cascades = requireInteger(shadows.cascades, 'shadows.cascades');
  const resolution = requireInteger(shadows.resolution, 'shadows.resolution');
  if (cascades === 0 || resolution === 0) return 0;
  // 32-bit depth per texel.
  return cascades * resolution * resolution * 4;
}

/** Validates a fully assembled budget. Throws on any non-finite, negative or inverted field. */
export function validateMobileBudget(budget: MobileBudget): void {
  requireInteger(budget.textures.maxDimension, 'textures.maxDimension');
  requireInteger(budget.textures.maxCount, 'textures.maxCount');
  requireInteger(budget.textures.maxTotalTexels, 'textures.maxTotalTexels');
  requireInteger(budget.textures.anisotropy, 'textures.anisotropy');
  requireFinite(budget.textures.bytesPerTexel, 'textures.bytesPerTexel');
  requireNonNegative(budget.textures.estimatedBytes, 'textures.estimatedBytes');

  requireInteger(budget.shadows.cascades, 'shadows.cascades');
  requireInteger(budget.shadows.resolution, 'shadows.resolution');
  requireInteger(budget.shadows.updateEveryFrames, 'shadows.updateEveryFrames');
  requireNonNegative(budget.shadows.estimatedBytes, 'shadows.estimatedBytes');
  if (budget.shadows.enabled && (budget.shadows.cascades < 1 || budget.shadows.resolution < 1)) {
    throw new RangeError('enabled shadows need at least one cascade and a non-zero resolution');
  }
  if (!budget.shadows.enabled && (budget.shadows.cascades !== 0 || budget.shadows.resolution !== 0)) {
    throw new RangeError('disabled shadows must report zero cascades and resolution');
  }

  requireInteger(budget.particles.maxCount, 'particles.maxCount');
  requireInteger(budget.particles.maxEmitters, 'particles.maxEmitters');

  requireFinite(budget.lod.distanceScale, 'lod.distanceScale');
  requireNonNegative(budget.lod.maxDrawDistance, 'lod.maxDrawDistance');
  requireFinite(budget.lod.refineAboveSse, 'lod.refineAboveSse');
  requireFinite(budget.lod.coarsenBelowSse, 'lod.coarsenBelowSse');
  if (budget.lod.refineAboveSse <= budget.lod.coarsenBelowSse) {
    throw new RangeError('lod.refineAboveSse must be greater than lod.coarsenBelowSse');
  }

  requireInteger(budget.cache.lruEntries, 'cache.lruEntries');
  requireNonNegative(budget.cache.maxBytes, 'cache.maxBytes');

  requireNonNegative(budget.upload.maxBytesPerFrame, 'upload.maxBytesPerFrame');
  requireInteger(budget.upload.maxUploadsPerFrame, 'upload.maxUploadsPerFrame');

  requireFinite(budget.renderScale.minScale, 'renderScale.minScale');
  requireFinite(budget.renderScale.maxScale, 'renderScale.maxScale');
  requireFinite(budget.renderScale.initialScale, 'renderScale.initialScale');
  if (budget.renderScale.minScale <= 0 || budget.renderScale.minScale > budget.renderScale.maxScale
    || budget.renderScale.maxScale > 1) {
    throw new RangeError('renderScale must satisfy 0 < minScale <= maxScale <= 1');
  }
  if (budget.renderScale.initialScale < budget.renderScale.minScale
    || budget.renderScale.initialScale > budget.renderScale.maxScale) {
    throw new RangeError('renderScale.initialScale must sit inside [minScale, maxScale]');
  }

  if (budget.pacing.initialTarget !== 60 && budget.pacing.initialTarget !== 30) {
    throw new RangeError('pacing.initialTarget must be 60 or 30');
  }
  requireFinite(budget.pacing.targetFrameMs, 'pacing.targetFrameMs');
  requireNonNegative(budget.estimatedBytes, 'estimatedBytes');
  requireNonNegative(budget.estimatedGpuBytes, 'estimatedGpuBytes');
  if (budget.estimateKind !== 'heuristic-estimate-not-os-vram') {
    throw new RangeError('estimateKind must stay heuristic-estimate-not-os-vram');
  }
}

/** Recomputes the byte estimates of an assembled budget. Call after mutating a budget. */
export function estimateBudgetBytes(budget: MobileBudget): MobileBudget {
  const textures = estimateTextureBytes(budget.textures);
  const shadows = estimateShadowBytes(budget.shadows);
  const cache = budget.cache.maxBytes;
  return {
    ...budget,
    textures: { ...budget.textures, estimatedBytes: textures },
    shadows: { ...budget.shadows, estimatedBytes: shadows },
    estimatedBytes: textures + shadows + cache,
    estimatedGpuBytes: textures + shadows,
    estimatedBytesBreakdown: { textures, shadows, cache },
  };
}

/**
 * Builds the budget for a decided tier. `null` is rejected on purpose: an unknown tier must
 * not be turned into a guessed budget.
 */
export function createMobileBudget(tier: MobileTier, overrides: MobileBudgetOverrides = {}): MobileBudget {
  if (tier === null || tier === undefined) throw new TypeError('tier is unknown; refusing to guess a budget');
  const table = BUDGET_TABLES[tier];
  if (!table) throw new RangeError(`unknown tier ${String(tier)}`);
  if (overrides === null || typeof overrides !== 'object') throw new TypeError('budget overrides must be an object');

  const scalePolicy = renderScalePolicyForTier(tier);
  const textures = { ...table.textures, ...(overrides.textures ?? {}) };
  const shadows = { ...table.shadows, ...(overrides.shadows ?? {}) };
  const budget: MobileBudget = {
    tier,
    renderingAllowed: tier !== 'unsupported',
    textures: { ...textures, estimatedBytes: 0 },
    shadows: { ...shadows, estimatedBytes: 0 },
    particles: { ...table.particles, ...(overrides.particles ?? {}) },
    lod: { ...table.lod, ...(overrides.lod ?? {}) },
    cache: { ...table.cache, ...(overrides.cache ?? {}) },
    upload: { ...table.upload, ...(overrides.upload ?? {}) },
    renderScale: {
      minScale: scalePolicy.minScale,
      maxScale: scalePolicy.maxScale,
      initialScale: scalePolicy.initialScale,
      ...(overrides.renderScale ?? {}),
    },
    pacing: { initialTarget: 60, targetFrameMs: FRAME_INTERVAL_MS[60] },
    estimatedBytes: 0,
    estimatedGpuBytes: 0,
    estimatedBytesBreakdown: { textures: 0, shadows: 0, cache: 0 },
    estimateKind: 'heuristic-estimate-not-os-vram',
    notes: [
      'estimatedBytes is a heuristic estimate from this table, not OS-reported VRAM and not a measurement',
      'texture estimate assumes uncompressed RGBA8 with mips; compressed formats cut it by roughly 4-8x',
      'budgets are render/upload/cache limits only and never touch joystick, jump, look, interact, fullscreen or orientation',
      'untested-on-device: no phone was measured for these numbers (external-pending)',
    ],
  };
  const estimated = estimateBudgetBytes(budget);
  validateMobileBudget(estimated);
  return estimated;
}
