/**
 * Q2 mobile tiering, part 5: budget-to-renderer wiring.
 *
 * Why this file exists: `mobile-budget` only computes numbers. The installed host path
 * (`mobile-quality.createMobileQuality`) applies the render scale and uses the upload caps
 * for covered prewarm, but nothing ever pushes shadows / particles / LOD / texture / cache
 * limits into the renderer. Inventory without an injected port is a report, not a budget.
 *
 * Contract:
 *  - Pure Node module. No timers, no globals, no PlayCanvas import. The host injects ports.
 *  - The adapter never guesses a tier: it needs a real `MobileBudget`, which only exists for
 *    a decided, supported tier (`createMobileBudget` / `createMobileTierPlan`).
 *  - `apply()` calls each wired port exactly once per call and records what happened. A port
 *    that runs is only proof that the host was asked; a verified item additionally requires
 *    a readback that matches the target. `applied-unverified` is never reported as enforced.
 *  - Readback comparison covers only the fields the host actually returns, so a host may
 *    expose a subset without being marked wrong for fields it cannot read.
 *  - NOT VERIFIED ON DEVICE: every number still comes from the provisional budget table
 *    (`untested-on-device`). No phone was measured for this wiring.
 */

import { validateMobileBudget, type MobileBudget, type CacheBudget, type LodBudget,
  type ParticleBudget, type ShadowBudget, type TextureBudget, type UploadBudget } from './mobile-budget';
import { shadowLevelForBudget, type MobileShadowLevel } from './mobile-host-adapter';
import type { MobileTier } from './mobile-capabilities';

export const MOBILE_BUDGET_ITEMS = Object.freeze([
  'resolution', 'shadows', 'particles', 'lod', 'textures', 'upload', 'cache',
] as const);

export type MobileBudgetItem = (typeof MOBILE_BUDGET_ITEMS)[number];

// ---------------------------------------------------------------------------------------
// Targets: the concrete value the renderer must hold after the budget is applied.
// ---------------------------------------------------------------------------------------

export interface MobileResolutionTarget {
  /** Multiplier applied to the host's base pixel ratio. */
  scale: number;
  minScale: number;
  maxScale: number;
}

export interface MobileShadowTarget {
  level: MobileShadowLevel;
  enabled: boolean;
  cascades: number;
  resolution: number;
  updateEveryFrames: number;
  softFiltering: boolean;
}

export type MobileParticleTarget = Readonly<ParticleBudget>;
export type MobileLodTarget = Readonly<LodBudget>;

export interface MobileTextureTarget {
  maxDimension: number;
  maxCount: number;
  maxTotalTexels: number;
  anisotropy: number;
  mipmaps: boolean;
  preferCompressed: boolean;
}

export type MobileUploadTarget = Readonly<UploadBudget>;
export type MobileCacheTarget = Readonly<CacheBudget>;

export interface MobileBudgetTargets {
  tier: MobileTier;
  resolution: MobileResolutionTarget;
  shadows: MobileShadowTarget;
  particles: MobileParticleTarget;
  lod: MobileLodTarget;
  textures: MobileTextureTarget;
  upload: MobileUploadTarget;
  cache: MobileCacheTarget;
}

function shadowTarget(shadows: ShadowBudget): MobileShadowTarget {
  return Object.freeze({
    level: shadowLevelForBudget(shadows),
    enabled: shadows.enabled,
    cascades: shadows.cascades,
    resolution: shadows.resolution,
    updateEveryFrames: shadows.updateEveryFrames,
    softFiltering: shadows.softFiltering,
  });
}

function textureTarget(textures: TextureBudget): MobileTextureTarget {
  return Object.freeze({
    maxDimension: textures.maxDimension,
    maxCount: textures.maxCount,
    maxTotalTexels: textures.maxTotalTexels,
    anisotropy: textures.anisotropy,
    mipmaps: textures.mipmaps,
    preferCompressed: textures.preferCompressed,
  });
}

/**
 * Derives the renderer targets from a decided budget. Rejects a missing/invalid budget:
 * an unknown tier must not be turned into a guessed set of limits.
 */
export function mobileBudgetTargets(budget: MobileBudget): MobileBudgetTargets {
  if (budget === null || typeof budget !== 'object') {
    throw new TypeError('mobile budget is required; an unknown tier has no renderer targets');
  }
  validateMobileBudget(budget);
  return Object.freeze({
    tier: budget.tier,
    resolution: Object.freeze({
      scale: budget.renderScale.initialScale,
      minScale: budget.renderScale.minScale,
      maxScale: budget.renderScale.maxScale,
    }),
    shadows: shadowTarget(budget.shadows),
    particles: Object.freeze({ ...budget.particles }),
    lod: Object.freeze({ ...budget.lod }),
    textures: textureTarget(budget.textures),
    upload: Object.freeze({ ...budget.upload }),
    cache: Object.freeze({ ...budget.cache }),
  });
}

// ---------------------------------------------------------------------------------------
// Injection ports
// ---------------------------------------------------------------------------------------

/**
 * Host callbacks. Each one must really change renderer state; the adapter only invokes
 * them. Optional: an omitted port leaves that item `not-wired` in the report.
 */
export interface MobileRenderPorts {
  applyResolution?(target: MobileResolutionTarget): void;
  applyShadows?(target: MobileShadowTarget): void;
  applyParticles?(target: MobileParticleTarget): void;
  applyLod?(target: MobileLodTarget): void;
  applyTextures?(target: MobileTextureTarget): void;
  applyUpload?(target: MobileUploadTarget): void;
  applyCache?(target: MobileCacheTarget): void;
}

/** Optional readback of the state the port actually produced, not the requested value. */
export interface MobileRenderReadback {
  readResolution?(): number | null;
  readShadows?(): Partial<Omit<MobileShadowTarget, 'level' | 'softFiltering'>> | null;
  readParticles?(): number | null;
  readLod?(): number | null;
  readTextures?(): Partial<Pick<MobileTextureTarget, 'maxDimension' | 'maxCount'>> | null;
  readUpload?(): Partial<MobileUploadTarget> | null;
  readCache?(): Partial<MobileCacheTarget> | null;
}

export type MobileBudgetApplyStatus = 'verified' | 'applied-unverified' | 'mismatch' | 'error' | 'not-wired';
export type MobileBudgetEvidence = 'port+readback' | 'readback-only' | 'port-only' | 'none';

export interface MobileBudgetItemReport {
  item: MobileBudgetItem;
  status: MobileBudgetApplyStatus;
  target: unknown;
  /** `wired` means a host apply callback was provided, not that it succeeded. */
  port: 'wired' | 'missing';
  evidence: MobileBudgetEvidence;
  /** Readback value observed after the port call; null when no readback was taken. */
  readback: unknown;
  /** Field-level disagreements between the readback and the target. */
  mismatches: readonly string[];
  error: string | null;
}

export interface MobileBudgetWiringReport {
  tier: MobileTier;
  estimateKind: MobileBudget['estimateKind'];
  items: Readonly<Record<MobileBudgetItem, MobileBudgetItemReport>>;
  verified: readonly MobileBudgetItem[];
  appliedUnverified: readonly MobileBudgetItem[];
  mismatched: readonly MobileBudgetItem[];
  errored: readonly MobileBudgetItem[];
  notWired: readonly MobileBudgetItem[];
  /** True only when every budget item was checked against a matching readback. */
  fullyVerified: boolean;
  notes: readonly string[];
}

export interface MobileBudgetApplierOptions extends MobileRenderPorts, MobileRenderReadback {}

export interface MobileBudgetApplier {
  readonly budget: MobileBudget;
  readonly targets: MobileBudgetTargets;
  /** Applies every wired port once and returns the resulting report. */
  apply(): MobileBudgetWiringReport;
  /** Last apply report. Throws before the first `apply()`. */
  report(): MobileBudgetWiringReport;
}

const WIRING_NOTES = Object.freeze([
  'a port call proves the host was asked; only a matching readback proves the renderer changed',
  'applied-unverified is never reported as enforced; expose a readback to promote it',
  'mismatch/error items must not be presented as applied mobile quality',
  'the upload target is also enforced by covered prewarm via mobileCoveredLimits',
  'shadow enable/resolution/cascades are upper limits; authored non-casting lights stay non-casting; unreported cadence is not certified',
  'the LOD readback certifies distanceScale only, not SSE, max draw distance or physics residency',
  'untested-on-device: no phone was measured for these values (external-pending)',
]);

function readFn<Fn>(value: Fn | undefined, name: string): Fn | null {
  if (value === undefined) return null;
  if (typeof value !== 'function') throw new TypeError(`${name} must be a function when provided`);
  return value;
}

const EPSILON = 1e-6;

function compareFields(
  readback: unknown,
  expected: Readonly<Record<string, number | boolean>>,
): string[] {
  if (readback === null || typeof readback !== 'object') return ['readback:not-an-object'];
  const actual = readback as Record<string, unknown>;
  const mismatches: string[] = [];
  for (const [field, want] of Object.entries(expected)) {
    if (!(field in actual) || actual[field] === undefined) continue;
    const got = actual[field];
    if (typeof want === 'number') {
      if (typeof got !== 'number' || !Number.isFinite(got) || Math.abs(got - want) > EPSILON) {
        mismatches.push(`${field}: expected ${want}, read ${String(got)}`);
      }
    } else if (got !== want) {
      mismatches.push(`${field}: expected ${String(want)}, read ${String(got)}`);
    }
  }
  return mismatches;
}

interface ItemPlan {
  item: MobileBudgetItem;
  target: unknown;
  /** Port presence and invocation are handled by the caller. */
  hasPort: boolean;
  hasReadback: boolean;
  invokePort(): void;
  takeReadback(): unknown;
  compare(readback: unknown): string[];
}

function buildPlan(targets: MobileBudgetTargets, options: MobileBudgetApplierOptions): ItemPlan[] {
  const applyResolution = readFn(options.applyResolution, 'applyResolution');
  const applyShadows = readFn(options.applyShadows, 'applyShadows');
  const applyParticles = readFn(options.applyParticles, 'applyParticles');
  const applyLod = readFn(options.applyLod, 'applyLod');
  const applyTextures = readFn(options.applyTextures, 'applyTextures');
  const applyUpload = readFn(options.applyUpload, 'applyUpload');
  const applyCache = readFn(options.applyCache, 'applyCache');
  const readResolution = readFn(options.readResolution, 'readResolution');
  const readShadows = readFn(options.readShadows, 'readShadows');
  const readParticles = readFn(options.readParticles, 'readParticles');
  const readLod = readFn(options.readLod, 'readLod');
  const readTextures = readFn(options.readTextures, 'readTextures');
  const readUpload = readFn(options.readUpload, 'readUpload');
  const readCache = readFn(options.readCache, 'readCache');

  const compareNumber = (want: number) => (readback: unknown): string[] => (
    typeof readback === 'number' && Number.isFinite(readback) && Math.abs(readback - want) <= EPSILON
      ? []
      : [`value: expected ${want}, read ${String(readback)}`]
  );

  return [
    {
      item: 'resolution',
      target: targets.resolution,
      hasPort: applyResolution !== null,
      hasReadback: readResolution !== null,
      invokePort: () => applyResolution?.(targets.resolution),
      takeReadback: () => (readResolution ? readResolution() : null),
      compare: compareNumber(targets.resolution.scale),
    },
    {
      item: 'shadows',
      target: targets.shadows,
      hasPort: applyShadows !== null,
      hasReadback: readShadows !== null,
      invokePort: () => applyShadows?.(targets.shadows),
      takeReadback: () => (readShadows ? readShadows() : null),
      compare: (readback) => {
        if(readback===null||typeof readback!=='object')return ['readback:not-an-object'];
        const actual=readback as Record<string,unknown>,errors:string[]=[];
        if(typeof actual.enabled!=='boolean'||actual.enabled&&!targets.shadows.enabled)errors.push('shadow enable exceeds budget');
        for(const key of ['resolution','cascades'] as const){
          const got=actual[key];if(key==='cascades'&&got===undefined)continue;
          if(typeof got!=='number'||!Number.isFinite(got)||got<0||got>targets.shadows[key])errors.push(key+': exceeds or lacks actual cap');
        }
        if(actual.updateEveryFrames!==undefined&&(typeof actual.updateEveryFrames!=='number'||!Number.isFinite(actual.updateEveryFrames)||actual.updateEveryFrames<targets.shadows.updateEveryFrames))errors.push('shadow update cadence exceeds budget');
        return errors;
      },
    },
    {
      item: 'particles',
      target: targets.particles,
      hasPort: applyParticles !== null,
      hasReadback: readParticles !== null,
      invokePort: () => applyParticles?.(targets.particles),
      takeReadback: () => (readParticles ? readParticles() : null),
      compare: compareNumber(targets.particles.maxCount),
    },
    {
      item: 'lod',
      target: targets.lod,
      hasPort: applyLod !== null,
      hasReadback: readLod !== null,
      invokePort: () => applyLod?.(targets.lod),
      takeReadback: () => (readLod ? readLod() : null),
      compare: compareNumber(targets.lod.distanceScale),
    },
    {
      item: 'textures',
      target: targets.textures,
      hasPort: applyTextures !== null,
      hasReadback: readTextures !== null,
      invokePort: () => applyTextures?.(targets.textures),
      takeReadback: () => (readTextures ? readTextures() : null),
      compare: (readback) => compareFields(readback, {
        maxDimension: targets.textures.maxDimension,
        maxCount: targets.textures.maxCount,
      }),
    },
    {
      item: 'upload',
      target: targets.upload,
      hasPort: applyUpload !== null,
      hasReadback: readUpload !== null,
      invokePort: () => applyUpload?.(targets.upload),
      takeReadback: () => (readUpload ? readUpload() : null),
      compare: (readback) => compareFields(readback, {
        maxBytesPerFrame: targets.upload.maxBytesPerFrame,
        maxUploadsPerFrame: targets.upload.maxUploadsPerFrame,
      }),
    },
    {
      item: 'cache',
      target: targets.cache,
      hasPort: applyCache !== null,
      hasReadback: readCache !== null,
      invokePort: () => applyCache?.(targets.cache),
      takeReadback: () => (readCache ? readCache() : null),
      compare: (readback) => compareFields(readback, {
        lruEntries: targets.cache.lruEntries,
        maxBytes: targets.cache.maxBytes,
      }),
    },
  ];
}

function applyPlan(plan: ItemPlan[]): Record<MobileBudgetItem, MobileBudgetItemReport> {
  const items = {} as Record<MobileBudgetItem, MobileBudgetItemReport>;
  for (const entry of plan) {
    let error: string | null = null;
    let invoked = false;
    if (entry.hasPort) {
      try {
        entry.invokePort();
        invoked = true;
      } catch (thrown) {
        error = thrown instanceof Error ? thrown.message : String(thrown);
      }
    }
    let readback: unknown = null;
    let read = false;
    let mismatches: string[] = [];
    if (entry.hasReadback) {
      try {
        const observed = entry.takeReadback();
        if (observed !== null && observed !== undefined) {
          read = true;
          readback = observed;
          mismatches = entry.compare(observed);
        }
      } catch (thrown) {
        error = error ?? `readback: ${thrown instanceof Error ? thrown.message : String(thrown)}`;
      }
    }
    const status: MobileBudgetApplyStatus = error !== null ? 'error'
      : read ? (mismatches.length === 0 ? 'verified' : 'mismatch')
        : invoked ? 'applied-unverified' : 'not-wired';
    items[entry.item] = {
      item: entry.item,
      status,
      target: entry.target,
      port: entry.hasPort ? 'wired' : 'missing',
      evidence: entry.hasPort && read ? 'port+readback'
        : read ? 'readback-only'
          : entry.hasPort ? 'port-only' : 'none',
      readback,
      mismatches,
      error,
    };
  }
  return items;
}

function summarize(
  targets: MobileBudgetTargets,
  items: Record<MobileBudgetItem, MobileBudgetItemReport>,
): MobileBudgetWiringReport {
  const all = MOBILE_BUDGET_ITEMS.map((item) => items[item]);
  const pick = (status: MobileBudgetApplyStatus) => all.filter((entry) => entry.status === status).map((entry) => entry.item);
  return {
    tier: targets.tier,
    estimateKind: 'heuristic-estimate-not-os-vram',
    items,
    verified: pick('verified'),
    appliedUnverified: pick('applied-unverified'),
    mismatched: pick('mismatch'),
    errored: pick('error'),
    notWired: pick('not-wired'),
    fullyVerified: all.every((entry) => entry.status === 'verified'),
    notes: WIRING_NOTES,
  };
}

/**
 * Builds a one-shot applier for a decided budget. Throws on an invalid budget, and on a
 * non-function port/readback, instead of silently ignoring a broken host wiring.
 */
export function createMobileBudgetApplier(
  budget: MobileBudget,
  options: MobileBudgetApplierOptions = {},
): MobileBudgetApplier {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('applier options must be an object');
  }
  const targets = mobileBudgetTargets(budget);
  const plan = buildPlan(targets, options);
  let last: MobileBudgetWiringReport | null = null;
  return {
    budget,
    targets,
    apply() {
      last = summarize(targets, applyPlan(plan));
      return last;
    },
    report() {
      if (last === null) throw new Error('mobile budget wiring has not been applied');
      return last;
    },
  };
}
