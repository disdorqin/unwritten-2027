/**
 * Q2 mobile tiering: public entry point.
 *
 * Scope, stated so no host can misread it:
 *  - This module decides a RENDER tier, a frame rhythm (30/60), a render scale and a
 *    resource budget. That is all it does.
 *  - It does NOT touch, and must never be wired into, the existing mobile controls:
 *    joystick, jump, look, interaction, fullscreen, or portrait/landscape compatibility.
 *    Those surfaces are enumerated in `PRESERVED_MOBILE_SURFACES` and are owned elsewhere.
 *  - It does NOT touch physics, authority, the map, or gameplay. It only changes how much
 *    the renderer is allowed to draw and on which vsync.
 *  - PC-only content (for example the universe / orbital scenes) must be gated BEFORE the
 *    download starts: call `shouldGatePcOnlyContent` (or `planPcOnlyDownloads`) while the
 *    manifest is still being filtered, not after the bytes are in flight.
 *
 * Detection is capability-fact based. The User-Agent string is never consulted.
 * Unknown capabilities produce `tier: null`, never a guess.
 *
 * NOT VERIFIED ON DEVICE: no phone was measured for any number in this module
 * (`external-pending`, `untested-on-device`).
 */

export * from './mobile-capabilities';
export * from './mobile-pacing';
export * from './mobile-budget';

import {
  detectMobileTier,
  tierRank,
  type MobileCapabilityFacts,
  type MobileCapabilityFactsInput,
  type MobileTier,
  type MobileTierDecision,
  type MobileTierThresholds,
} from './mobile-capabilities';
import { createFramePacingState, createRenderScaleState, type FramePacingState, type RenderScaleState } from './mobile-pacing';
import { createMobileBudget, type MobileBudget, type MobileBudgetOverrides } from './mobile-budget';

/** Mobile surfaces this module is forbidden to influence. Kept as data so hosts can assert on it. */
export const PRESERVED_MOBILE_SURFACES = Object.freeze([
  'joystick',
  'jump',
  'look',
  'interact',
  'fullscreen',
  'orientation',
] as const);

export type PreservedMobileSurface = (typeof PRESERVED_MOBILE_SURFACES)[number];

export interface PcOnlyContentDescriptor {
  id: string;
  /** Lowest tier allowed to download it. Defaults to `high`. */
  minTier?: MobileTier;
  /** Explicit host sign-off that this content is safe on every DECIDED tier. */
  mobileApproved?: boolean;
}

export type PcOnlyGateReason =
  | 'tier-unknown'
  | 'tier-unsupported'
  | 'below-min-tier'
  | 'mobile-approved'
  | 'allowed';

export interface PcOnlyGateDecision {
  /** true = do not download. Must be evaluated before any fetch is issued. */
  gate: boolean;
  reason: PcOnlyGateReason;
  contentId: string;
  tier: MobileTier | null;
  minTier: MobileTier;
}

/**
 * Download gate for PC-only content. An unknown tier gates (we refuse to download on an
 * unproven device); a decided tier below `content.minTier` gates; `mobileApproved` only
 * ever opens the gate for a DECIDED tier.
 */
export function shouldGatePcOnlyContent(
  tier: MobileTier | null,
  content: PcOnlyContentDescriptor = { id: 'unspecified' },
): PcOnlyGateDecision {
  if (content === null || typeof content !== 'object') throw new TypeError('content descriptor must be an object');
  if (typeof content.id !== 'string' || content.id.length === 0) throw new RangeError('content.id must be a non-empty string');
  const minTier: MobileTier = content.minTier ?? 'high';
  if (minTier !== 'high' && minTier !== 'medium' && minTier !== 'low' && minTier !== 'unsupported') {
    throw new RangeError(`unknown minTier ${String(minTier)}`);
  }
  if (tier !== null && tier !== 'high' && tier !== 'medium' && tier !== 'low' && tier !== 'unsupported') {
    throw new RangeError(`unknown tier ${String(tier)}`);
  }

  if (tier === null) return { gate: true, reason: 'tier-unknown', contentId: content.id, tier, minTier };
  if (tier === 'unsupported') return { gate: true, reason: 'tier-unsupported', contentId: content.id, tier, minTier };
  // An explicit host sign-off outranks minTier, but never an unknown or unusable device.
  if (content.mobileApproved === true) {
    return { gate: false, reason: 'mobile-approved', contentId: content.id, tier, minTier };
  }
  if (tierRank(tier) < tierRank(minTier)) {
    return { gate: true, reason: 'below-min-tier', contentId: content.id, tier, minTier };
  }
  return { gate: false, reason: 'allowed', contentId: content.id, tier, minTier };
}

export interface PcOnlyDownloadPlan {
  allowed: readonly string[];
  gated: readonly string[];
  decisions: readonly PcOnlyGateDecision[];
}

/** Filters a manifest before any fetch: allowed ids may be downloaded, gated ids may not. */
export function planPcOnlyDownloads(
  tier: MobileTier | null,
  contents: readonly PcOnlyContentDescriptor[],
): PcOnlyDownloadPlan {
  if (!Array.isArray(contents)) throw new TypeError('contents must be an array');
  const decisions = contents.map((content) => shouldGatePcOnlyContent(tier, content));
  return {
    allowed: decisions.filter((decision) => !decision.gate).map((decision) => decision.contentId),
    gated: decisions.filter((decision) => decision.gate).map((decision) => decision.contentId),
    decisions,
  };
}

export interface MobileTierPlan {
  decision: MobileTierDecision;
  /** null while the tier is unknown: the host must not substitute a default budget. */
  budget: MobileBudget | null;
  pacing: FramePacingState | null;
  renderScale: RenderScaleState | null;
  gate: (content?: PcOnlyContentDescriptor) => PcOnlyGateDecision;
}

export interface MobileTierPlanOptions {
  thresholds?: MobileTierThresholds;
  budgetOverrides?: MobileBudgetOverrides;
}

/**
 * One call from capability facts to a ready plan. When the tier is unknown every derived
 * object stays null so the caller has to make an explicit choice instead of inheriting one.
 */
export function createMobileTierPlan(
  caps: MobileCapabilityFactsInput | MobileCapabilityFacts | null | undefined,
  options: MobileTierPlanOptions = {},
): MobileTierPlan {
  const decision = detectMobileTier(caps, options.thresholds);
  const tier = decision.tier;
  const gate = (content?: PcOnlyContentDescriptor) => shouldGatePcOnlyContent(tier, content);
  if (tier === null || tier === 'unsupported') {
    return { decision, budget: null, pacing: null, renderScale: null, gate };
  }
  const pacing = createFramePacingState(60);
  const renderScale = createRenderScaleState(tier);
  return {
    decision,
    budget: createMobileBudget(tier, options.budgetOverrides ?? {}),
    pacing,
    renderScale,
    gate,
  };
}
