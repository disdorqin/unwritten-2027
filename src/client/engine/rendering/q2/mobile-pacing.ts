/**
 * Q2 mobile tiering, part 2: frame pacing (30/60), adaptive render scale, background recovery.
 *
 * Contract (read before wiring):
 *  - This module is RENDER / BUDGET / RHYTHM only. It never touches the joystick, jump,
 *    look, interaction, fullscreen or portrait/landscape handling; those surfaces are
 *    owned elsewhere and are listed in `PRESERVED_MOBILE_SURFACES`.
 *  - Nothing here changes physics, authority, map or gameplay. Frame pacing only chooses
 *    which vsync the host renders on; the simulation step stays with the host.
 *  - Every function is pure: state goes in, next state comes out. No timers, no globals.
 *  - No tier is locked to 30. Every decided tier starts at 60 and only steps down on
 *    sustained evidence; it steps back up when measured work time proves headroom.
 *  - While locked to 30 the frame interval cannot show headroom (vsync pins it at ~33.3 ms),
 *    so an upgrade to 60 requires `workMs` samples. Without them the decision holds with
 *    reason `no-headroom-evidence` instead of guessing.
 *
 * NOT VERIFIED ON DEVICE. Thresholds and windows are provisional heuristics; no phone was
 * measured for this module (`external-pending`, `untested-on-device`).
 */

import type { MobileTier } from './mobile-capabilities';

export type FramePacingTarget = 60 | 30;
export type AdaptiveSamplePhase = 'active' | 'loading' | 'hidden' | 'recovering';

/** One frame observation. `workMs` is busy time (CPU update+render, plus GPU when available). */
export interface FrameSample {
  frameMs: number;
  workMs?: number | null;
  phase?: AdaptiveSamplePhase;
  t?: number;
}

export const FRAME_INTERVAL_MS: Readonly<Record<FramePacingTarget, number>> = Object.freeze({
  60: 1000 / 60,
  30: 1000 / 30,
});

export function frameIntervalMs(target: FramePacingTarget): number {
  if (target !== 60 && target !== 30) throw new RangeError(`unsupported pacing target ${String(target)}`);
  return FRAME_INTERVAL_MS[target];
}

export interface AdaptiveSampleFilter {
  nowMs?: number | null;
  /** Frames longer than this are stalls / background pauses and never enter the statistics. */
  maxFrameMs?: number;
  /** Samples older than this (when both `t` and `nowMs` exist) are stale. */
  maxAgeMs?: number;
}

export interface FilteredSamples {
  kept: readonly FrameSample[];
  discarded: number;
  /** Discard reasons, e.g. `hidden-phase`, `stalled-frame`, `stale`, `invalid`. */
  discardedReasons: readonly string[];
}

const DEFAULT_MAX_FRAME_MS = 250;
const DEFAULT_MAX_AGE_MS = 5000;

function workOf(sample: FrameSample): number | null {
  const value = sample.workMs;
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}

/**
 * Keeps only samples that may influence adaptive decisions: finite, positive, `active`
 * phase, not a stall, not stale. Hidden / recovering / loading frames are always dropped,
 * so a background pause can never be counted as a slow frame.
 */
export function filterAdaptiveSamples(
  samples: readonly FrameSample[] | null | undefined,
  filter: AdaptiveSampleFilter = {},
): FilteredSamples {
  const maxFrameMs = filter.maxFrameMs ?? DEFAULT_MAX_FRAME_MS;
  const maxAgeMs = filter.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const nowMs = filter.nowMs ?? null;
  if (!Number.isFinite(maxFrameMs) || maxFrameMs <= 0) throw new RangeError('maxFrameMs must be a positive finite number');
  if (!Number.isFinite(maxAgeMs) || maxAgeMs < 0) throw new RangeError('maxAgeMs must be a non-negative finite number');

  if (samples === null || samples === undefined) return { kept: [], discarded: 0, discardedReasons: [] };
  if (!Array.isArray(samples)) throw new TypeError('frame samples must be an array');

  const kept: FrameSample[] = [];
  const discardedReasons: string[] = [];
  for (const sample of samples) {
    if (sample === null || typeof sample !== 'object') {
      discardedReasons.push('invalid');
      continue;
    }
    if (typeof sample.frameMs !== 'number' || !Number.isFinite(sample.frameMs) || sample.frameMs <= 0) {
      discardedReasons.push('invalid');
      continue;
    }
    const phase = sample.phase ?? 'active';
    if (phase !== 'active') {
      discardedReasons.push(`${phase}-phase`);
      continue;
    }
    if (sample.frameMs > maxFrameMs) {
      discardedReasons.push('stalled-frame');
      continue;
    }
    if (nowMs !== null && typeof sample.t === 'number' && Number.isFinite(sample.t) && nowMs - sample.t > maxAgeMs) {
      discardedReasons.push('stale');
      continue;
    }
    kept.push({ frameMs: sample.frameMs, workMs: workOf(sample), phase: 'active', t: sample.t });
  }
  return { kept, discarded: samples.length - kept.length, discardedReasons };
}

export interface SampleStats {
  count: number;
  medianFrameMs: number;
  medianWorkMs: number | null;
  maxFrameMs: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new RangeError('median of empty sample set');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarizeSamples(samples: readonly FrameSample[]): SampleStats | null {
  if (samples.length === 0) return null;
  const work = samples.map(workOf).filter((value): value is number => value !== null);
  return {
    count: samples.length,
    medianFrameMs: median(samples.map((sample) => sample.frameMs)),
    medianWorkMs: work.length > 0 ? median(work) : null,
    maxFrameMs: samples.reduce((max, sample) => Math.max(max, sample.frameMs), 0),
  };
}

// ---------------------------------------------------------------------------------------
// Frame pacing
// ---------------------------------------------------------------------------------------

export interface FramePacingPolicy {
  /** Median frame interval at target 60 above which a window counts as slow. */
  downgradeAboveMs: number;
  /** Median work time at target 30 below which a window proves headroom for 60. */
  upgradeWorkBelowMs: number;
  slowWindowsToDowngrade: number;
  fastWindowsToUpgrade: number;
  minSamples: number;
  /** Minimum time between two target switches. The anti-flap guard. */
  cooldownMs: number;
  maxFrameMs: number;
  maxSampleAgeMs: number;
}

const PACING_POLICIES: Readonly<Record<MobileTier, FramePacingPolicy>> = Object.freeze({
  high: Object.freeze({
    downgradeAboveMs: 20.5,
    upgradeWorkBelowMs: 11,
    slowWindowsToDowngrade: 2,
    fastWindowsToUpgrade: 3,
    minSamples: 20,
    cooldownMs: 4000,
    maxFrameMs: DEFAULT_MAX_FRAME_MS,
    maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  medium: Object.freeze({
    downgradeAboveMs: 20.5,
    upgradeWorkBelowMs: 10.5,
    slowWindowsToDowngrade: 2,
    fastWindowsToUpgrade: 3,
    minSamples: 20,
    cooldownMs: 5000,
    maxFrameMs: DEFAULT_MAX_FRAME_MS,
    maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  low: Object.freeze({
    downgradeAboveMs: 20,
    upgradeWorkBelowMs: 10,
    slowWindowsToDowngrade: 2,
    fastWindowsToUpgrade: 4,
    minSamples: 24,
    cooldownMs: 8000,
    maxFrameMs: DEFAULT_MAX_FRAME_MS,
    maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  unsupported: Object.freeze({
    downgradeAboveMs: 20,
    upgradeWorkBelowMs: 10,
    slowWindowsToDowngrade: 2,
    fastWindowsToUpgrade: 4,
    minSamples: 24,
    cooldownMs: 8000,
    maxFrameMs: DEFAULT_MAX_FRAME_MS,
    maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
});

export function framePacingPolicyForTier(tier: MobileTier): FramePacingPolicy {
  const policy = PACING_POLICIES[tier];
  if (!policy) throw new RangeError(`unknown tier ${String(tier)}`);
  return policy;
}

export interface FramePacingState {
  target: FramePacingTarget;
  slowWindows: number;
  fastWindows: number;
  lastSwitchAtMs: number | null;
  switches: number;
  /** Set by background recovery; while `nowMs` is below it no switch may happen. */
  adaptiveSuspendedUntilMs: number | null;
}

/** Every decided tier starts at 60: performance headroom must be proven, not assumed absent. */
export function createFramePacingState(target: FramePacingTarget = 60): FramePacingState {
  if (target !== 60 && target !== 30) throw new RangeError(`unsupported pacing target ${String(target)}`);
  return { target, slowWindows: 0, fastWindows: 0, lastSwitchAtMs: null, switches: 0, adaptiveSuspendedUntilMs: null };
}

export type FramePacingReason =
  | 'tier-unknown'
  | 'tier-unsupported'
  | 'insufficient-samples'
  | 'suspended-after-recovery'
  | 'cooldown-hold'
  | 'within-budget'
  | 'slow-window-accumulating'
  | 'sustained-slow-frames'
  | 'no-headroom-evidence'
  | 'headroom-window-accumulating'
  | 'sustained-headroom';

export interface FramePacingDecision {
  state: FramePacingState;
  target: FramePacingTarget;
  previousTarget: FramePacingTarget;
  targetFrameMs: number;
  changed: boolean;
  reason: FramePacingReason;
  medianFrameMs: number | null;
  medianWorkMs: number | null;
  samplesUsed: number;
  samplesDiscarded: number;
}

function cooldownElapsed(state: FramePacingState, nowMs: number, cooldownMs: number): boolean {
  if (state.lastSwitchAtMs === null) return true;
  if (!Number.isFinite(nowMs)) return true;
  return nowMs - state.lastSwitchAtMs >= cooldownMs;
}

/**
 * Chooses 60 or 30 for the next window. Hysteresis comes from three independent guards:
 * consecutive-window counters, a per-switch cooldown, and asymmetric evidence
 * (downgrade needs slow intervals, upgrade needs measured work headroom).
 */
export function decideFramePacing(
  samples: readonly FrameSample[] | null | undefined,
  tier: MobileTier | null,
  state: FramePacingState = createFramePacingState(),
  nowMs = 0,
): FramePacingDecision {
  if (state === null || typeof state !== 'object') throw new TypeError('pacing state must be an object');
  if (state.target !== 60 && state.target !== 30) throw new RangeError(`unsupported pacing target ${String(state.target)}`);

  const previousTarget = state.target;
  const hold = (reason: FramePacingReason, stats: SampleStats | null, used: number, discarded: number): FramePacingDecision => ({
    state,
    target: state.target,
    previousTarget,
    targetFrameMs: frameIntervalMs(state.target),
    changed: false,
    reason,
    medianFrameMs: stats === null ? null : stats.medianFrameMs,
    medianWorkMs: stats === null ? null : stats.medianWorkMs,
    samplesUsed: used,
    samplesDiscarded: discarded,
  });

  if (tier === null) return hold('tier-unknown', null, 0, 0);
  const policy = framePacingPolicyForTier(tier);
  if (tier === 'unsupported') return hold('tier-unsupported', null, 0, 0);

  const filtered = filterAdaptiveSamples(samples, { nowMs, maxFrameMs: policy.maxFrameMs, maxAgeMs: policy.maxSampleAgeMs });
  const stats = summarizeSamples(filtered.kept);
  const used = filtered.kept.length;
  const discarded = filtered.discarded;

  if (stats === null || used < policy.minSamples) {
    // No usable evidence this window: nothing may accumulate, so clear both counters.
    return { ...hold('insufficient-samples', stats, used, discarded), state: { ...state, slowWindows: 0, fastWindows: 0 } };
  }
  if (state.adaptiveSuspendedUntilMs !== null && Number.isFinite(nowMs) && nowMs < state.adaptiveSuspendedUntilMs) {
    return { ...hold('suspended-after-recovery', stats, used, discarded), state: { ...state, slowWindows: 0, fastWindows: 0 } };
  }

  if (state.target === 60) {
    const slow = stats.medianFrameMs > policy.downgradeAboveMs;
    if (!slow) {
      // A single fast window clears the evidence: counters only accumulate on CONSECUTIVE windows.
      return { ...hold('within-budget', stats, used, discarded), state: { ...state, slowWindows: 0, fastWindows: 0 } };
    }
    // Inside the cooldown no evidence is accumulated at all, so a post-switch burst cannot
    // immediately flip the target back.
    if (!cooldownElapsed(state, nowMs, policy.cooldownMs)) {
      return hold('cooldown-hold', stats, used, discarded);
    }
    const slowWindows = state.slowWindows + 1;
    if (slowWindows < policy.slowWindowsToDowngrade) {
      return { ...hold('slow-window-accumulating', stats, used, discarded), state: { ...state, slowWindows, fastWindows: 0 } };
    }
    const next: FramePacingState = {
      target: 30,
      slowWindows: 0,
      fastWindows: 0,
      lastSwitchAtMs: Number.isFinite(nowMs) ? nowMs : state.lastSwitchAtMs,
      switches: state.switches + 1,
      adaptiveSuspendedUntilMs: state.adaptiveSuspendedUntilMs,
    };
    return {
      state: next,
      target: 30,
      previousTarget,
      targetFrameMs: frameIntervalMs(30),
      changed: true,
      reason: 'sustained-slow-frames',
      medianFrameMs: stats.medianFrameMs,
      medianWorkMs: stats.medianWorkMs,
      samplesUsed: used,
      samplesDiscarded: discarded,
    };
  }

  // target 30: the frame interval is pinned by vsync, so only work time can prove headroom.
  if (stats.medianWorkMs === null) {
    return { ...hold('no-headroom-evidence', stats, used, discarded), state: { ...state, fastWindows: 0 } };
  }
  const headroom = stats.medianWorkMs < policy.upgradeWorkBelowMs;
  if (!headroom) {
    return { ...hold('within-budget', stats, used, discarded), state: { ...state, fastWindows: 0, slowWindows: 0 } };
  }
  if (!cooldownElapsed(state, nowMs, policy.cooldownMs)) {
    return hold('cooldown-hold', stats, used, discarded);
  }
  const fastWindows = state.fastWindows + 1;
  if (fastWindows < policy.fastWindowsToUpgrade) {
    return { ...hold('headroom-window-accumulating', stats, used, discarded), state: { ...state, fastWindows, slowWindows: 0 } };
  }
  const next: FramePacingState = {
    target: 60,
    slowWindows: 0,
    fastWindows: 0,
    lastSwitchAtMs: Number.isFinite(nowMs) ? nowMs : state.lastSwitchAtMs,
    switches: state.switches + 1,
    adaptiveSuspendedUntilMs: state.adaptiveSuspendedUntilMs,
  };
  return {
    state: next,
    target: 60,
    previousTarget,
    targetFrameMs: frameIntervalMs(60),
    changed: true,
    reason: 'sustained-headroom',
    medianFrameMs: stats.medianFrameMs,
    medianWorkMs: stats.medianWorkMs,
    samplesUsed: used,
    samplesDiscarded: discarded,
  };
}

// ---------------------------------------------------------------------------------------
// Adaptive render scale
// ---------------------------------------------------------------------------------------

export interface RenderScalePolicy {
  minScale: number;
  maxScale: number;
  initialScale: number;
  /** Hard rate limits per committed change, in absolute scale units. */
  minStep: number;
  maxStepDown: number;
  maxStepUp: number;
  /** Minimum time between two committed scale changes. */
  minChangeIntervalMs: number;
  /** median / target above this is "too slow". */
  upperBandRatio: number;
  /** median / target below this is "measurably faster than target". */
  lowerBandRatio: number;
  /** work / target below this proves headroom even when vsync hides it. */
  headroomWorkRatio: number;
  shrinkWindows: number;
  growWindows: number;
  minSamples: number;
  maxFrameMs: number;
  maxSampleAgeMs: number;
}

const RENDER_SCALE_POLICIES: Readonly<Record<MobileTier, RenderScalePolicy>> = Object.freeze({
  high: Object.freeze({
    minScale: 0.7, maxScale: 1, initialScale: 1,
    minStep: 0.02, maxStepDown: 0.1, maxStepUp: 0.05, minChangeIntervalMs: 1500,
    upperBandRatio: 1.12, lowerBandRatio: 0.88, headroomWorkRatio: 0.6,
    shrinkWindows: 2, growWindows: 3, minSamples: 20,
    maxFrameMs: DEFAULT_MAX_FRAME_MS, maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  medium: Object.freeze({
    minScale: 0.6, maxScale: 1, initialScale: 1,
    minStep: 0.02, maxStepDown: 0.12, maxStepUp: 0.05, minChangeIntervalMs: 1500,
    upperBandRatio: 1.12, lowerBandRatio: 0.88, headroomWorkRatio: 0.6,
    shrinkWindows: 2, growWindows: 3, minSamples: 20,
    maxFrameMs: DEFAULT_MAX_FRAME_MS, maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  low: Object.freeze({
    minScale: 0.5, maxScale: 1, initialScale: 0.85,
    minStep: 0.02, maxStepDown: 0.15, maxStepUp: 0.05, minChangeIntervalMs: 2000,
    upperBandRatio: 1.1, lowerBandRatio: 0.9, headroomWorkRatio: 0.55,
    shrinkWindows: 2, growWindows: 4, minSamples: 24,
    maxFrameMs: DEFAULT_MAX_FRAME_MS, maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
  unsupported: Object.freeze({
    minScale: 0.5, maxScale: 1, initialScale: 0.85,
    minStep: 0.02, maxStepDown: 0.15, maxStepUp: 0.05, minChangeIntervalMs: 2000,
    upperBandRatio: 1.1, lowerBandRatio: 0.9, headroomWorkRatio: 0.55,
    shrinkWindows: 2, growWindows: 4, minSamples: 24,
    maxFrameMs: DEFAULT_MAX_FRAME_MS, maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
  }),
});

export function renderScalePolicyForTier(tier: MobileTier): RenderScalePolicy {
  const policy = RENDER_SCALE_POLICIES[tier];
  if (!policy) throw new RangeError(`unknown tier ${String(tier)}`);
  return policy;
}

export interface RenderScaleState {
  scale: number;
  /** Frame interval the controller steers towards; keep it in sync with the pacing target. */
  targetFrameMs: number;
  policy: RenderScalePolicy;
  /** Optional hard pixel cap (width * height * scale^2). null = uncapped. */
  pixelBudget: number | null;
  /** Physical viewport pixels at scale 1, used with `pixelBudget`. */
  viewportPixels: number | null;
  lastChangeAtMs: number | null;
  lastDirection: -1 | 0 | 1;
  changes: number;
  shrinkWindows: number;
  growWindows: number;
  adaptiveSuspendedUntilMs: number | null;
}

export function createRenderScaleState(
  tier: MobileTier,
  targetFrameMs: number = FRAME_INTERVAL_MS[60],
  overrides: Partial<RenderScalePolicy> = {},
): RenderScaleState {
  const base = renderScalePolicyForTier(tier);
  const policy: RenderScalePolicy = { ...base, ...overrides };
  validateRenderScalePolicy(policy);
  if (!Number.isFinite(targetFrameMs) || targetFrameMs <= 0) throw new RangeError('targetFrameMs must be positive and finite');
  return {
    scale: policy.initialScale,
    targetFrameMs,
    policy,
    pixelBudget: null,
    viewportPixels: null,
    lastChangeAtMs: null,
    lastDirection: 0,
    changes: 0,
    shrinkWindows: 0,
    growWindows: 0,
    adaptiveSuspendedUntilMs: null,
  };
}

export function validateRenderScalePolicy(policy: RenderScalePolicy): void {
  const numbers = [
    policy.minScale, policy.maxScale, policy.initialScale, policy.minStep,
    policy.maxStepDown, policy.maxStepUp, policy.minChangeIntervalMs,
    policy.upperBandRatio, policy.lowerBandRatio, policy.headroomWorkRatio,
  ];
  if (numbers.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new RangeError('render scale policy values must be finite numbers');
  }
  if (policy.minScale <= 0 || policy.maxScale > 1 || policy.minScale > policy.maxScale) {
    throw new RangeError('render scale bounds must satisfy 0 < minScale <= maxScale <= 1');
  }
  if (policy.initialScale < policy.minScale || policy.initialScale > policy.maxScale) {
    throw new RangeError('initialScale must sit inside [minScale, maxScale]');
  }
  if (policy.minStep <= 0 || policy.maxStepDown < policy.minStep || policy.maxStepUp < policy.minStep) {
    throw new RangeError('step limits must satisfy 0 < minStep <= maxStepDown and minStep <= maxStepUp');
  }
  if (policy.lowerBandRatio >= policy.upperBandRatio) {
    throw new RangeError('lowerBandRatio must be below upperBandRatio');
  }
  if (policy.minChangeIntervalMs < 0) throw new RangeError('minChangeIntervalMs must be non-negative');
  if (!Number.isInteger(policy.shrinkWindows) || policy.shrinkWindows < 1) throw new RangeError('shrinkWindows must be a positive integer');
  if (!Number.isInteger(policy.growWindows) || policy.growWindows < 1) throw new RangeError('growWindows must be a positive integer');
  if (!Number.isInteger(policy.minSamples) || policy.minSamples < 1) throw new RangeError('minSamples must be a positive integer');
}

export type RenderScaleReason =
  | 'insufficient-samples'
  | 'suspended-after-recovery'
  | 'rate-limited'
  | 'within-band'
  | 'no-headroom-evidence'
  | 'at-min-scale'
  | 'at-max-scale'
  | 'shrink-window-accumulating'
  | 'grow-window-accumulating'
  | 'too-slow'
  | 'headroom';

export interface RenderScaleDecision {
  state: RenderScaleState;
  scale: number;
  previousScale: number;
  changed: boolean;
  direction: -1 | 0 | 1;
  reason: RenderScaleReason;
  medianFrameMs: number | null;
  medianWorkMs: number | null;
  samplesUsed: number;
  samplesDiscarded: number;
  targetFrameMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function effectiveMaxScale(state: RenderScaleState): number {
  if (state.pixelBudget === null || state.viewportPixels === null) return state.policy.maxScale;
  if (!Number.isFinite(state.pixelBudget) || state.pixelBudget <= 0) throw new RangeError('pixelBudget must be positive and finite');
  if (!Number.isFinite(state.viewportPixels) || state.viewportPixels <= 0) throw new RangeError('viewportPixels must be positive and finite');
  const cap = Math.sqrt(state.pixelBudget / state.viewportPixels);
  return Math.min(state.policy.maxScale, cap);
}

/**
 * Steers the render scale so the median frame interval returns to `state.targetFrameMs`.
 * The step is proportional (fill rate scales with pixel count, hence the square root),
 * then rate limited by per-change step bounds, a minimum change interval and
 * consecutive-window counters. Upscaling needs work-time headroom while vsync-capped.
 */
export function decideRenderScale(
  state: RenderScaleState,
  frameSamples: readonly FrameSample[] | null | undefined,
  nowMs = 0,
): RenderScaleDecision {
  if (state === null || typeof state !== 'object') throw new TypeError('render scale state must be an object');
  validateRenderScalePolicy(state.policy);
  if (!Number.isFinite(state.scale) || state.scale <= 0 || state.scale > 1) {
    throw new RangeError('render scale state must hold a scale in (0, 1]');
  }
  const policy = state.policy;
  const minScale = policy.minScale;
  // A pixel budget can push the ceiling below the policy floor; never emit a scale outside the floor.
  const maxScale = Math.max(minScale, effectiveMaxScale(state));
  const previousScale = state.scale;

  const filtered = filterAdaptiveSamples(frameSamples, {
    nowMs,
    maxFrameMs: policy.maxFrameMs,
    maxAgeMs: policy.maxSampleAgeMs,
  });
  const stats = summarizeSamples(filtered.kept);
  const used = filtered.kept.length;
  const discarded = filtered.discarded;

  const hold = (
    reason: RenderScaleReason,
    next: Partial<RenderScaleState> = {},
    direction: -1 | 0 | 1 = 0,
  ): RenderScaleDecision => ({
    state: { ...state, ...next },
    scale: previousScale,
    previousScale,
    changed: false,
    direction,
    reason,
    medianFrameMs: stats === null ? null : stats.medianFrameMs,
    medianWorkMs: stats === null ? null : stats.medianWorkMs,
    samplesUsed: used,
    samplesDiscarded: discarded,
    targetFrameMs: state.targetFrameMs,
  });

  if (stats === null || used < policy.minSamples) {
    return hold('insufficient-samples', { shrinkWindows: 0, growWindows: 0 });
  }
  if (state.adaptiveSuspendedUntilMs !== null && Number.isFinite(nowMs) && nowMs < state.adaptiveSuspendedUntilMs) {
    return hold('suspended-after-recovery', { shrinkWindows: 0, growWindows: 0 });
  }

  const ratio = stats.medianFrameMs / state.targetFrameMs;
  const tooSlow = ratio > policy.upperBandRatio;
  const workRatio = stats.medianWorkMs === null ? null : stats.medianWorkMs / state.targetFrameMs;
  const workHeadroom = workRatio !== null && workRatio < policy.headroomWorkRatio;
  const intervalHeadroom = ratio < policy.lowerBandRatio;

  let direction: -1 | 0 | 1 = 0;
  if (tooSlow) direction = -1;
  else if (workHeadroom || intervalHeadroom) direction = 1;

  if (direction === 0) {
    const noEvidence = workRatio === null && previousScale < maxScale;
    return hold(noEvidence ? 'no-headroom-evidence' : 'within-band', { shrinkWindows: 0, growWindows: 0 });
  }

  if (direction === -1) {
    if (previousScale <= minScale + 1e-9) {
      return hold('at-min-scale', { shrinkWindows: 0, growWindows: 0 }, -1);
    }
    // Inside the rate-limit window no evidence accumulates, so a single burst cannot walk
    // the scale down several steps in a row.
    if (state.lastChangeAtMs !== null && Number.isFinite(nowMs) && nowMs - state.lastChangeAtMs < policy.minChangeIntervalMs) {
      return hold('rate-limited', { shrinkWindows: 0, growWindows: 0 }, -1);
    }
    const shrinkWindows = state.shrinkWindows + 1;
    if (shrinkWindows < policy.shrinkWindows) {
      return hold('shrink-window-accumulating', { shrinkWindows, growWindows: 0 }, -1);
    }
    // Fill-rate bound: pixel count ~ scale^2, so the proportional correction is a square root.
    const raw = previousScale * (1 - Math.sqrt(state.targetFrameMs / stats.medianFrameMs));
    const step = clamp(raw, policy.minStep, policy.maxStepDown);
    const nextScale = clamp(previousScale - step, minScale, maxScale);
    if (nextScale === previousScale) return hold('at-min-scale', { shrinkWindows: 0, growWindows: 0 }, -1);
    return {
      state: {
        ...state,
        scale: nextScale,
        lastChangeAtMs: Number.isFinite(nowMs) ? nowMs : state.lastChangeAtMs,
        lastDirection: -1,
        changes: state.changes + 1,
        shrinkWindows: 0,
        growWindows: 0,
      },
      scale: nextScale,
      previousScale,
      changed: true,
      direction: -1,
      reason: 'too-slow',
      medianFrameMs: stats.medianFrameMs,
      medianWorkMs: stats.medianWorkMs,
      samplesUsed: used,
      samplesDiscarded: discarded,
      targetFrameMs: state.targetFrameMs,
    };
  }

  // direction === 1
  if (previousScale >= maxScale - 1e-9) {
    return hold('at-max-scale', { shrinkWindows: 0, growWindows: 0 }, 1);
  }
  if (state.lastChangeAtMs !== null && Number.isFinite(nowMs) && nowMs - state.lastChangeAtMs < policy.minChangeIntervalMs) {
    return hold('rate-limited', { growWindows: 0, shrinkWindows: 0 }, 1);
  }
  const growWindows = state.growWindows + 1;
  if (growWindows < policy.growWindows) {
    return hold('grow-window-accumulating', { growWindows, shrinkWindows: 0 }, 1);
  }
  const raw = intervalHeadroom
    ? previousScale * (Math.sqrt(state.targetFrameMs / stats.medianFrameMs) - 1)
    : policy.maxStepUp * clamp(1 - (workRatio ?? policy.headroomWorkRatio), 0.25, 1);
  const step = clamp(raw, policy.minStep, policy.maxStepUp);
  const nextScale = clamp(previousScale + step, minScale, maxScale);
  if (nextScale === previousScale) return hold('at-max-scale', { growWindows: 0, shrinkWindows: 0 }, 1);
  return {
    state: {
      ...state,
      scale: nextScale,
      lastChangeAtMs: Number.isFinite(nowMs) ? nowMs : state.lastChangeAtMs,
      lastDirection: 1,
      changes: state.changes + 1,
      growWindows: 0,
      shrinkWindows: 0,
    },
    scale: nextScale,
    previousScale,
    changed: true,
    direction: 1,
    reason: 'headroom',
    medianFrameMs: stats.medianFrameMs,
    medianWorkMs: stats.medianWorkMs,
    samplesUsed: used,
    samplesDiscarded: discarded,
    targetFrameMs: state.targetFrameMs,
  };
}

// ---------------------------------------------------------------------------------------
// Background recovery
// ---------------------------------------------------------------------------------------

export interface VisibilityRecoveryPolicy {
  /** Hidden time at or above which adaptive state is reset and suspended. */
  resetAfterHiddenMs: number;
  /** How long adaptive switching stays suspended after a long background pause. */
  recoveryCooldownMs: number;
  maxFrameMs: number;
  maxSampleAgeMs: number;
}

export const DEFAULT_VISIBILITY_RECOVERY_POLICY: VisibilityRecoveryPolicy = Object.freeze({
  resetAfterHiddenMs: 1000,
  recoveryCooldownMs: 1500,
  maxFrameMs: DEFAULT_MAX_FRAME_MS,
  maxSampleAgeMs: DEFAULT_MAX_AGE_MS,
});

export interface VisibilityRecoveryInput {
  pacing: FramePacingState;
  renderScale: RenderScaleState;
  samples?: readonly FrameSample[] | null;
  nowMs: number;
  hiddenSinceMs?: number | null;
  policy?: Partial<VisibilityRecoveryPolicy>;
}

export type VisibilityRecoveryReason = 'no-hidden-period' | 'short-hidden-period' | 'long-hidden-period';

export interface VisibilityRecoveryResult {
  pacing: FramePacingState;
  renderScale: RenderScaleState;
  /** Purged samples: safe to hand to `decideFramePacing` / `decideRenderScale`. */
  samples: readonly FrameSample[];
  discardedSamples: number;
  discardedReasons: readonly string[];
  hiddenMs: number | null;
  resetAdaptive: boolean;
  reason: VisibilityRecoveryReason;
}

/**
 * Called when the page becomes visible again. It never punishes the device for the pause:
 * the target and the scale are kept, stale / hidden / stalled samples are dropped, window
 * counters are cleared and, for a long pause, adaptive switching is briefly suspended.
 */
export function handleVisibilityRecovery(input: VisibilityRecoveryInput): VisibilityRecoveryResult {
  if (input === null || typeof input !== 'object') throw new TypeError('visibility recovery input must be an object');
  if (!Number.isFinite(input.nowMs)) throw new RangeError('nowMs must be finite');
  const policy: VisibilityRecoveryPolicy = { ...DEFAULT_VISIBILITY_RECOVERY_POLICY, ...(input.policy ?? {}) };
  if (!Number.isFinite(policy.resetAfterHiddenMs) || policy.resetAfterHiddenMs < 0) {
    throw new RangeError('resetAfterHiddenMs must be non-negative and finite');
  }
  if (!Number.isFinite(policy.recoveryCooldownMs) || policy.recoveryCooldownMs < 0) {
    throw new RangeError('recoveryCooldownMs must be non-negative and finite');
  }

  const filtered = filterAdaptiveSamples(input.samples, {
    nowMs: input.nowMs,
    maxFrameMs: policy.maxFrameMs,
    maxAgeMs: policy.maxSampleAgeMs,
  });

  const hiddenSince = input.hiddenSinceMs ?? null;
  let hiddenMs: number | null = null;
  if (hiddenSince !== null) {
    if (!Number.isFinite(hiddenSince)) throw new RangeError('hiddenSinceMs must be finite when provided');
    hiddenMs = Math.max(0, input.nowMs - hiddenSince);
  }

  const resetPacingCounters: FramePacingState = { ...input.pacing, slowWindows: 0, fastWindows: 0 };
  const resetScaleCounters: RenderScaleState = { ...input.renderScale, shrinkWindows: 0, growWindows: 0 };

  if (hiddenMs === null) {
    return {
      pacing: resetPacingCounters,
      renderScale: resetScaleCounters,
      samples: filtered.kept,
      discardedSamples: filtered.discarded,
      discardedReasons: filtered.discardedReasons,
      hiddenMs: null,
      resetAdaptive: false,
      reason: 'no-hidden-period',
    };
  }

  if (hiddenMs < policy.resetAfterHiddenMs) {
    return {
      pacing: resetPacingCounters,
      renderScale: resetScaleCounters,
      samples: filtered.kept,
      discardedSamples: filtered.discarded,
      discardedReasons: filtered.discardedReasons,
      hiddenMs,
      resetAdaptive: false,
      reason: 'short-hidden-period',
    };
  }

  const suspendedUntil = input.nowMs + policy.recoveryCooldownMs;
  return {
    pacing: {
      ...resetPacingCounters,
      lastSwitchAtMs: input.nowMs,
      adaptiveSuspendedUntilMs: suspendedUntil,
    },
    renderScale: {
      ...resetScaleCounters,
      lastChangeAtMs: input.nowMs,
      adaptiveSuspendedUntilMs: suspendedUntil,
    },
    samples: filtered.kept,
    discardedSamples: filtered.discarded,
    discardedReasons: filtered.discardedReasons,
    hiddenMs,
    resetAdaptive: true,
    reason: 'long-hidden-period',
  };
}
