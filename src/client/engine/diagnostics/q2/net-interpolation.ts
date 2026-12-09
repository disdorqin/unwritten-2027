/**
 * Q2 network scheduling — adaptive interpolation buffer.
 *
 * Replaces the fixed 120 ms history buffer with a bounded, hysteretic decision driven by measured
 * arrival jitter. The buffer must cover one authoritative tick plus the jitter the client actually
 * sees, so:
 *
 *   target = tickMs + jitterMultiplier * jitterP95 + (late packets ? latePenaltyMs : 0)
 *
 * which is then clamped to [minBufferMs, maxBufferMs], only applied when it differs from the current
 * buffer by more than `hysteresisMs`, and rate-limited by `maxGrowStepMs` / `maxShrinkStepMs`
 * (fast up, slow down).
 */

import {
  NetScheduleError,
  ascending,
  clamp,
  describe,
  isPlainObject,
  quantileSorted,
  requireFinite,
  requireInteger,
  requireNonNegative,
  requirePositive,
} from './net-schedule-core';

export interface InterpolationSample {
  /** Time between two consecutive received snapshots. Must be finite and > 0. */
  readonly intervalMs: number;
  /** Absolute arrival deviation from the expected interval. Must be finite and >= 0. */
  readonly jitterMs: number;
  /** True when the sample arrived late or out of order. */
  readonly late?: boolean;
}

export interface InterpolationOptions {
  /** Buffer currently in use. Must be > 0. */
  readonly currentBufferMs: number;
  /** Authoritative tick period (50 ms at 20 Hz). Must be > 0. */
  readonly tickMs: number;
  readonly minBufferMs?: number;
  readonly maxBufferMs?: number;
  readonly jitterMultiplier?: number;
  readonly hysteresisMs?: number;
  readonly maxGrowStepMs?: number;
  readonly maxShrinkStepMs?: number;
  readonly minSamples?: number;
  readonly latePenaltyMs?: number;
}

export type InterpolationReason =
  | 'insufficient-samples'
  | 'within-hysteresis'
  | 'jitter-p95-rise'
  | 'jitter-p95-fall'
  | 'late-packets'
  | 'clamped-min'
  | 'clamped-max';

export interface InterpolationStats {
  readonly samples: number;
  readonly intervalP50Ms: number;
  readonly intervalP95Ms: number;
  readonly jitterP50Ms: number;
  readonly jitterP95Ms: number;
  readonly jitterMaxMs: number;
  readonly lateCount: number;
}

export interface InterpolationDecision {
  /** Buffer the client should use from now on; always within [minBufferMs, maxBufferMs]. */
  readonly bufferMs: number;
  readonly previousBufferMs: number;
  readonly changed: boolean;
  readonly reason: InterpolationReason;
  /** Target after clamping, before hysteresis and step limiting. */
  readonly recommendedBufferMs: number;
  /** Target before clamping, for logging. */
  readonly unclampedTargetMs: number;
  readonly clamped: 'min' | 'max' | null;
  readonly stats: InterpolationStats;
}

const DEFAULT_MIN_BUFFER_MS = 60;
const DEFAULT_MAX_BUFFER_MS = 300;
const DEFAULT_JITTER_MULTIPLIER = 2;
const DEFAULT_HYSTERESIS_MS = 15;
const DEFAULT_MAX_GROW_STEP_MS = 60;
const DEFAULT_MAX_SHRINK_STEP_MS = 20;
const DEFAULT_MIN_SAMPLES = 4;
const DEFAULT_LATE_PENALTY_MS = 25;

interface ResolvedOptions {
  currentBufferMs: number;
  tickMs: number;
  minBufferMs: number;
  maxBufferMs: number;
  jitterMultiplier: number;
  hysteresisMs: number;
  maxGrowStepMs: number;
  maxShrinkStepMs: number;
  minSamples: number;
  latePenaltyMs: number;
}

function validateOptions(options: InterpolationOptions): ResolvedOptions {
  if (!isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const currentBufferMs = requirePositive(options.currentBufferMs, 'invalid-option', 'currentBufferMs');
  const tickMs = requirePositive(options.tickMs, 'invalid-option', 'tickMs');
  const minBufferMs = options.minBufferMs === undefined
    ? DEFAULT_MIN_BUFFER_MS
    : requirePositive(options.minBufferMs, 'invalid-option', 'minBufferMs');
  const maxBufferMs = options.maxBufferMs === undefined
    ? DEFAULT_MAX_BUFFER_MS
    : requirePositive(options.maxBufferMs, 'invalid-option', 'maxBufferMs');
  if (maxBufferMs <= minBufferMs) {
    throw new NetScheduleError(
      'invalid-option',
      `maxBufferMs (${maxBufferMs}) must exceed minBufferMs (${minBufferMs})`,
    );
  }
  const jitterMultiplier = options.jitterMultiplier === undefined
    ? DEFAULT_JITTER_MULTIPLIER
    : requirePositive(options.jitterMultiplier, 'invalid-option', 'jitterMultiplier');
  const hysteresisMs = options.hysteresisMs === undefined
    ? DEFAULT_HYSTERESIS_MS
    : requireNonNegative(options.hysteresisMs, 'invalid-option', 'hysteresisMs');
  const maxGrowStepMs = options.maxGrowStepMs === undefined
    ? DEFAULT_MAX_GROW_STEP_MS
    : requirePositive(options.maxGrowStepMs, 'invalid-option', 'maxGrowStepMs');
  const maxShrinkStepMs = options.maxShrinkStepMs === undefined
    ? DEFAULT_MAX_SHRINK_STEP_MS
    : requirePositive(options.maxShrinkStepMs, 'invalid-option', 'maxShrinkStepMs');
  const minSamples = options.minSamples === undefined
    ? DEFAULT_MIN_SAMPLES
    : requireInteger(options.minSamples, 'invalid-option', 'minSamples');
  if (minSamples < 1) {
    throw new NetScheduleError('invalid-option', `minSamples must be >= 1, received ${minSamples}`);
  }
  const latePenaltyMs = options.latePenaltyMs === undefined
    ? DEFAULT_LATE_PENALTY_MS
    : requireNonNegative(options.latePenaltyMs, 'invalid-option', 'latePenaltyMs');
  return {
    currentBufferMs,
    tickMs,
    minBufferMs,
    maxBufferMs,
    jitterMultiplier,
    hysteresisMs,
    maxGrowStepMs,
    maxShrinkStepMs,
    minSamples,
    latePenaltyMs,
  };
}

function validateSample(value: unknown, index: number): InterpolationSample {
  const label = `samples[${index}]`;
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-sample', `${label} must be an object, received ${describe(value)}`);
  }
  const intervalMs = requireFinite(value.intervalMs, 'invalid-sample', `${label}.intervalMs`);
  if (intervalMs <= 0) {
    throw new NetScheduleError('invalid-sample', `${label}.intervalMs must be > 0, received ${intervalMs}`);
  }
  const jitterMs = requireNonNegative(value.jitterMs, 'invalid-sample', `${label}.jitterMs`);
  if (value.late !== undefined && typeof value.late !== 'boolean') {
    throw new NetScheduleError('invalid-sample', `${label}.late must be a boolean when present`);
  }
  return value.late === undefined ? { intervalMs, jitterMs } : { intervalMs, jitterMs, late: value.late };
}

/**
 * Decides the interpolation buffer for the next window.
 *
 * Throws {@link NetScheduleError} for an empty sample list (there is nothing to decide from),
 * non-finite or non-positive intervals, negative jitter and inverted bounds.
 */
export function decideInterpolation(
  samples: readonly InterpolationSample[],
  options: InterpolationOptions,
): InterpolationDecision {
  if (!Array.isArray(samples)) {
    throw new NetScheduleError('invalid-sample', `samples must be an array, received ${describe(samples)}`);
  }
  if (samples.length === 0) {
    throw new NetScheduleError('empty-samples', 'samples must contain at least one entry');
  }
  const resolved = validateOptions(options);
  const validated = samples.map(validateSample);

  const intervals = ascending(validated.map((sample) => sample.intervalMs));
  const jitters = ascending(validated.map((sample) => sample.jitterMs));
  const lateCount = validated.reduce((sum, sample) => sum + (sample.late === true ? 1 : 0), 0);
  const stats: InterpolationStats = {
    samples: validated.length,
    intervalP50Ms: quantileSorted(intervals, 0.5),
    intervalP95Ms: quantileSorted(intervals, 0.95),
    jitterP50Ms: quantileSorted(jitters, 0.5),
    jitterP95Ms: quantileSorted(jitters, 0.95),
    jitterMaxMs: jitters[jitters.length - 1]!,
    lateCount,
  };

  const current = clamp(resolved.currentBufferMs, resolved.minBufferMs, resolved.maxBufferMs);
  const unclampedTargetMs = resolved.tickMs
    + resolved.jitterMultiplier * stats.jitterP95Ms
    + (lateCount > 0 ? resolved.latePenaltyMs : 0);
  const clamped: 'min' | 'max' | null = unclampedTargetMs < resolved.minBufferMs
    ? 'min'
    : unclampedTargetMs > resolved.maxBufferMs
      ? 'max'
      : null;
  const recommendedBufferMs = clamp(unclampedTargetMs, resolved.minBufferMs, resolved.maxBufferMs);

  if (validated.length < resolved.minSamples) {
    return {
      bufferMs: current,
      previousBufferMs: resolved.currentBufferMs,
      changed: current !== resolved.currentBufferMs,
      reason: 'insufficient-samples',
      recommendedBufferMs,
      unclampedTargetMs,
      clamped,
      stats,
    };
  }

  const delta = recommendedBufferMs - current;
  if (Math.abs(delta) <= resolved.hysteresisMs) {
    return {
      bufferMs: current,
      previousBufferMs: resolved.currentBufferMs,
      changed: current !== resolved.currentBufferMs,
      reason: 'within-hysteresis',
      recommendedBufferMs,
      unclampedTargetMs,
      clamped,
      stats,
    };
  }

  const step = delta > 0
    ? Math.min(delta, resolved.maxGrowStepMs)
    : Math.max(delta, -resolved.maxShrinkStepMs);
  const bufferMs = clamp(current + step, resolved.minBufferMs, resolved.maxBufferMs);
  const reason: InterpolationReason = clamped === 'max'
    ? 'clamped-max'
    : clamped === 'min'
      ? 'clamped-min'
      : lateCount > 0 && delta > 0
        ? 'late-packets'
        : delta > 0
          ? 'jitter-p95-rise'
          : 'jitter-p95-fall';

  return {
    bufferMs,
    previousBufferMs: resolved.currentBufferMs,
    changed: bufferMs !== resolved.currentBufferMs,
    reason,
    recommendedBufferMs,
    unclampedTargetMs,
    clamped,
    stats,
  };
}

/** Fixed baseline used by the project today, for before/after logging. */
export const FIXED_INTERPOLATION_BUFFER_MS = 120;
