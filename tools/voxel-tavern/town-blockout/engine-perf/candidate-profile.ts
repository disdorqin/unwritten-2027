/**
 * PF07: one candidate profile that ties the 3.3 work packages together.
 *
 * The engine previously shipped each optimisation as an independent module.
 * A production host needs a single, inspectable description of what is on,
 * what it budgets, and what to fall back to when a device cannot hold it.
 * This file is the pure-core half: no three, no DOM, no device probing. The
 * host feeds its measurements into `validateCandidateProfile` and only adopts
 * the result after the release gate accepts the evidence.
 */

export type CandidateFeature =
  | 'staticCompiler'
  | 'variantDiff'
  | 'persistentInstances'
  | 'residency'
  | 'voxelAo'
  | 'meshAo'
  | 'impostorLod'
  | 'offlinePacks'
  | 'retentionWarmup'
  | 'lightmap';

export type CandidateFeatureFlags = Readonly<Record<CandidateFeature, boolean>>;

export type CandidateBudgets = Readonly<{
  /** Hard ceiling from the 3.3 design; exceeding it means "not released". */
  readonly maxDraws: number;
  readonly maxTriangles: number;
  /** Same-machine frame p95 targets; mobile is often unrepeatable, so the
   *  profile records the target even when the evidence marks it unverified. */
  readonly pcP95Ms: number;
  readonly mobileP95Ms: number;
}>;

export type CandidateResidency = Readonly<{
  readonly near: number;
  readonly middle: number;
  readonly far: number;
  readonly hysteresis: number;
  readonly simulation: number;
}>;

export type CandidateLod = Readonly<{
  /** Below this projected height the tree becomes an atlas impostor. */
  readonly impostorPx: number;
  /** Above this projected height it returns to the 3D proxy (hysteresis). */
  readonly fullPx: number;
  /** Revision of the packed atlas; required whenever impostorLod is on. */
  readonly atlasRevision: string | null;
}>;

export type CandidateWarmup = Readonly<{
  readonly budgetMs: number;
  readonly timeoutMs: number;
  readonly retentionMaxBytesPerFrame: number;
  readonly retentionMaxProgramsPerFrame: number;
  readonly retentionMinIdleMs: number;
}>;

export type CandidateRollback = Readonly<Record<CandidateFeature, string>>;

export type CandidateProfile = Readonly<{
  readonly schema: 'town-engine-perf/candidate-profile@1';
  readonly name: string;
  readonly features: CandidateFeatureFlags;
  readonly budgets: CandidateBudgets;
  readonly residency: CandidateResidency;
  readonly lod: CandidateLod;
  readonly warmup: CandidateWarmup;
  readonly rollback: CandidateRollback;
  /** Evidence scopes the release gate must see for this profile. */
  readonly evidenceScopes: readonly string[];
}>;

export type CandidateProfileOverrides = Readonly<{
  readonly name?: string;
  readonly features?: Partial<CandidateFeatureFlags>;
  readonly budgets?: Partial<CandidateBudgets>;
  readonly residency?: Partial<CandidateResidency>;
  readonly lod?: Partial<CandidateLod>;
  readonly warmup?: Partial<CandidateWarmup>;
}>;

/** Every optimisation must name the path a host falls back to. */
export const CANDIDATE_ROLLBACKS: CandidateRollback = {
  staticCompiler: 'draw authored meshes with their source visibility',
  variantDiff: 'activate the whole variant asset and rebuild on state change',
  persistentInstances: 'boot the historical aerial batcher (town-view-batches)',
  residency: 'keep the authored chunk set resident',
  voxelAo: 'light merged batches with live lighting (no baked vertex AO)',
  meshAo: 'light interiors with their authored lights only',
  impostorLod: 'draw every tree as the full 3D proxy',
  offlinePacks: 'compile the region on entry and release when leaving',
  retentionWarmup: 'build retention streams on first entry (long frame stays)',
  lightmap: 'render the room with realtime lights only',
};

export const CANDIDATE_EVIDENCE_SCOPES = [
  'pc-60fps',
  'mobile-30fps',
  'draw-budget',
  'triangle-budget',
  'turn-p95',
  'cold-start',
  'upload-count',
  'memory',
  'rollback',
  'revision-match',
] as const;

export const CANDIDATE_DEFAULT: CandidateProfile = {
  schema: 'town-engine-perf/candidate-profile@1',
  name: 'town-3.3-candidate',
  features: {
    staticCompiler: true,
    variantDiff: true,
    persistentInstances: true,
    residency: true,
    voxelAo: true,
    meshAo: false,
    impostorLod: true,
    offlinePacks: true,
    retentionWarmup: true,
    lightmap: false,
  },
  budgets: {
    maxDraws: 300,
    maxTriangles: 1_500_000,
    pcP95Ms: 17,
    mobileP95Ms: 34,
  },
  residency: {
    near: 128,
    middle: 384,
    far: 1536,
    hysteresis: 32,
    simulation: 96,
  },
  lod: {
    impostorPx: 32,
    fullPx: 38.4,
    // From assets-source/impostor/front-ridge/manifest.json; the host must
    // refresh this string whenever the atlas is rebaked, or the release gate
    // cannot tell which pixels the candidate actually shipped.
    atlasRevision: 'front-ridge-vegetation.ts@9527ef41593d',
  },
  warmup: {
    budgetMs: 8,
    timeoutMs: 30000,
    retentionMaxBytesPerFrame: 2 * 1024 * 1024,
    retentionMaxProgramsPerFrame: 2,
    retentionMinIdleMs: 600,
  },
  rollback: CANDIDATE_ROLLBACKS,
  evidenceScopes: [...CANDIDATE_EVIDENCE_SCOPES],
};

/** Shallow-merges one override layer without losing the frozen default shape. */
export function createCandidateProfile(overrides: CandidateProfileOverrides = {}): CandidateProfile {
  return {
    ...CANDIDATE_DEFAULT,
    ...(overrides.name === undefined ? {} : {name: overrides.name}),
    features: {...CANDIDATE_DEFAULT.features, ...(overrides.features ?? {})},
    budgets: {...CANDIDATE_DEFAULT.budgets, ...(overrides.budgets ?? {})},
    residency: {...CANDIDATE_DEFAULT.residency, ...(overrides.residency ?? {})},
    lod: {...CANDIDATE_DEFAULT.lod, ...(overrides.lod ?? {})},
    warmup: {...CANDIDATE_DEFAULT.warmup, ...(overrides.warmup ?? {})},
  };
}

const FEATURES = Object.keys(CANDIDATE_DEFAULT.features) as CandidateFeature[];

/**
 * Returns human-readable problems. A non-empty list means the host must not
 * present this profile as a release candidate; unit tests pin each rule.
 */
export function validateCandidateProfile(profile: CandidateProfile): readonly string[] {
  const problems: string[] = [];
  if (profile.schema !== CANDIDATE_DEFAULT.schema) problems.push(`schema must be ${CANDIDATE_DEFAULT.schema}`);
  if (profile.name.trim().length === 0) problems.push('name must not be empty');

  const budgets = profile.budgets;
  if (!Number.isFinite(budgets.maxDraws) || budgets.maxDraws <= 0) problems.push('budgets.maxDraws must be positive');
  if (!Number.isFinite(budgets.maxTriangles) || budgets.maxTriangles <= 0) problems.push('budgets.maxTriangles must be positive');
  if (!Number.isFinite(budgets.pcP95Ms) || budgets.pcP95Ms <= 0) problems.push('budgets.pcP95Ms must be positive');
  if (!Number.isFinite(budgets.mobileP95Ms) || budgets.mobileP95Ms <= 0) problems.push('budgets.mobileP95Ms must be positive');
  if (budgets.mobileP95Ms < budgets.pcP95Ms) problems.push('mobile p95 target must not be tighter than pc');

  const residency = profile.residency;
  if (!(residency.near > 0)) problems.push('residency.near must be positive');
  if (!(residency.middle > residency.near)) problems.push('residency.middle must exceed near');
  if (!(residency.far > residency.middle)) problems.push('residency.far must exceed middle');
  if (!(residency.simulation > 0 && residency.simulation <= residency.far)) {
    problems.push('residency.simulation must be positive and within far');
  }
  if (residency.hysteresis < 0) problems.push('residency.hysteresis must not be negative');

  const lod = profile.lod;
  if (!(lod.impostorPx > 0)) problems.push('lod.impostorPx must be positive');
  if (!(lod.fullPx >= lod.impostorPx * 1.05)) {
    problems.push('lod.fullPx must be at least 5% above impostorPx (hysteresis band)');
  }
  if (profile.features.impostorLod && (lod.atlasRevision === null || lod.atlasRevision.trim().length === 0)) {
    problems.push('lod.atlasRevision is required when impostorLod is enabled');
  }

  const warmup = profile.warmup;
  if (!(warmup.budgetMs > 0 && warmup.budgetMs <= 100)) problems.push('warmup.budgetMs must be in (0,100]');
  if (!(warmup.timeoutMs >= warmup.budgetMs)) problems.push('warmup.timeoutMs must not be shorter than one slice');
  if (!(warmup.retentionMaxBytesPerFrame > 0)) problems.push('warmup.retentionMaxBytesPerFrame must be positive');
  if (!(warmup.retentionMaxProgramsPerFrame > 0)) problems.push('warmup.retentionMaxProgramsPerFrame must be positive');
  if (!(warmup.retentionMinIdleMs >= 0)) problems.push('warmup.retentionMinIdleMs must not be negative');

  for (const feature of FEATURES) {
    if (typeof profile.features[feature] !== 'boolean') problems.push(`features.${feature} must be boolean`);
    const fallback = profile.rollback[feature];
    if (profile.features[feature] && (fallback === undefined || fallback.trim().length === 0)) {
      problems.push(`rollback.${feature} is required while the feature is enabled`);
    }
  }
  if (profile.evidenceScopes.length === 0) problems.push('evidenceScopes must not be empty');
  if (!profile.evidenceScopes.includes('mobile-30fps')) {
    problems.push('evidenceScopes must declare mobile-30fps (it may still be measured as unverified)');
  }
  return problems;
}

/** Every enabled feature whose rollback path is still available. */
export function candidateRollbackPaths(profile: CandidateProfile): readonly string[] {
  return FEATURES.filter((feature) => profile.features[feature]).map(
    (feature) => `${feature}: ${profile.rollback[feature]}`,
  );
}

export function disabledCandidateFeatures(profile: CandidateProfile): readonly CandidateFeature[] {
  return FEATURES.filter((feature) => !profile.features[feature]);
}

/** Stable fingerprint for evidence/revision matching (FNV-1a hex). */
export function candidateProfileFingerprint(profile: CandidateProfile): string {
  const text = JSON.stringify(profile);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Short text block reused by the README/progress card. */
export function describeCandidateProfile(profile: CandidateProfile): readonly string[] {
  const enabled = FEATURES.filter((feature) => profile.features[feature]);
  const disabled = disabledCandidateFeatures(profile);
  return [
    `profile ${profile.name} (${candidateProfileFingerprint(profile)})`,
    `enabled: ${enabled.join(', ') || 'none'}`,
    `disabled: ${disabled.join(', ') || 'none'}`,
    `budgets: draws<=${profile.budgets.maxDraws} tris<=${profile.budgets.maxTriangles} pc p95<=${profile.budgets.pcP95Ms}ms mobile p95<=${profile.budgets.mobileP95Ms}ms`,
    `residency: ${profile.residency.near}/${profile.residency.middle}/${profile.residency.far}m hysteresis ${profile.residency.hysteresis}m`,
    `lod: impostor<${profile.lod.impostorPx}px full>=${profile.lod.fullPx}px atlas=${profile.lod.atlasRevision ?? 'none'}`,
    `evidence: ${profile.evidenceScopes.join(', ')}`,
  ];
}
