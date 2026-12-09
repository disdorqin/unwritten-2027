/**
 * Q2 network scheduling — back-pressure decisions.
 *
 * Pure function over (previous pressure state, current queue statistics). It returns, per channel,
 * whether the host may push, must coalesce, or must shed — plus explicit byte ceilings.
 *
 * Two invariants the host can rely on:
 *   1. `near` traffic is never blocked: `nearAllowanceBytes` is at least `limits.nearReserveBytes`
 *      on every channel, including a shedding one, and `nearChannel` always names a channel that
 *      can carry near traffic.
 *   2. The queue is bounded: bulk pushes may never take `queuedBytes` above `limits.hardBytes`, and
 *      near pushes above that are capped at `nearReserveBytes` per tick, so the absolute ceiling is
 *      `hardBytes + nearReserveBytes` (`maxQueueBytes`). A shedding channel additionally reports the
 *      `dropBytes` / `dropFrames` needed to get back under the soft limit.
 *
 * De-escalation is hysteretic: pressure rises immediately and only relaxes after the raw level has
 * stayed lower for `recoverMs`.
 */

import {
  NetScheduleError,
  describe,
  isPlainObject,
  requireInteger,
  requireNonNegative,
  requirePositive,
} from './net-schedule-core';

export type BackpressureAction = 'send' | 'coalesce' | 'shed';
export type PressureLevel = 0 | 1 | 2;

export interface ChannelQueueStats {
  readonly channel: string;
  readonly queuedBytes: number;
  readonly queuedFrames: number;
  readonly oldestQueuedMs: number;
  readonly bytesPerSecond: number;
  readonly rttMs?: number;
  /** Set to false for channels that must never carry near traffic. Default true. */
  readonly canCarryNear?: boolean;
}

export interface BackpressureLimits {
  readonly softBytes: number;
  readonly hardBytes: number;
  readonly softAgeMs: number;
  readonly hardAgeMs: number;
  readonly maxFrames: number;
  readonly nearReserveBytes: number;
  readonly tickMs: number;
}

export interface ChannelPressureState {
  readonly level: PressureLevel;
  /** When the raw level was first observed below the applied level; null while not relaxing. */
  readonly healthySinceMs: number | null;
  readonly lastAction: BackpressureAction | null;
}

export interface BackpressureState {
  readonly nowMs: number;
  readonly limits: BackpressureLimits;
  readonly channels: Readonly<Record<string, ChannelPressureState>>;
  readonly recoverMs: number;
}

export interface ChannelDecision {
  readonly channel: string;
  readonly level: PressureLevel;
  readonly action: BackpressureAction;
  readonly reason: string;
  /** Ceiling for non-near pushes this tick. */
  readonly bulkAllowanceBytes: number;
  /** Ceiling for near pushes this tick; never below `limits.nearReserveBytes`. */
  readonly nearAllowanceBytes: number;
  /** Bytes the host should shed (oldest non-near frames first) to return under the soft limit. */
  readonly dropBytes: number;
  /** Upper bound on how many frames that shedding needs. */
  readonly dropFrames: number;
  readonly retryAfterMs: number;
  readonly escalated: boolean;
  readonly deescalated: boolean;
}

export interface BackpressureResult {
  readonly decisions: readonly ChannelDecision[];
  readonly nextState: BackpressureState;
  /** Recommended channel for near traffic; null only when no channel may carry near traffic. */
  readonly nearChannel: string | null;
  readonly congestedChannels: readonly string[];
  readonly totalBulkAllowanceBytes: number;
  readonly totalNearAllowanceBytes: number;
  /** Absolute queue ceiling implied by the limits, including the near reserve. */
  readonly maxQueueBytes: number;
}

const ACTION_BY_LEVEL: Readonly<Record<PressureLevel, BackpressureAction>> = { 0: 'send', 1: 'coalesce', 2: 'shed' };

function validateLimits(limits: unknown): BackpressureLimits {
  if (!isPlainObject(limits)) {
    throw new NetScheduleError('invalid-option', `limits must be an object, received ${describe(limits)}`);
  }
  const softBytes = requirePositive(limits.softBytes, 'invalid-option', 'limits.softBytes');
  const hardBytes = requirePositive(limits.hardBytes, 'invalid-option', 'limits.hardBytes');
  if (hardBytes <= softBytes) {
    throw new NetScheduleError('invalid-option', `limits.hardBytes (${hardBytes}) must exceed softBytes (${softBytes})`);
  }
  const softAgeMs = requirePositive(limits.softAgeMs, 'invalid-option', 'limits.softAgeMs');
  const hardAgeMs = requirePositive(limits.hardAgeMs, 'invalid-option', 'limits.hardAgeMs');
  if (hardAgeMs <= softAgeMs) {
    throw new NetScheduleError('invalid-option', `limits.hardAgeMs (${hardAgeMs}) must exceed softAgeMs (${softAgeMs})`);
  }
  const maxFrames = requireInteger(limits.maxFrames, 'invalid-option', 'limits.maxFrames');
  if (maxFrames < 1) {
    throw new NetScheduleError('invalid-option', `limits.maxFrames must be >= 1, received ${maxFrames}`);
  }
  const nearReserveBytes = requireNonNegative(limits.nearReserveBytes, 'invalid-option', 'limits.nearReserveBytes');
  if (nearReserveBytes > softBytes) {
    throw new NetScheduleError(
      'invalid-option',
      `limits.nearReserveBytes (${nearReserveBytes}) must not exceed softBytes (${softBytes})`,
    );
  }
  const tickMs = requirePositive(limits.tickMs, 'invalid-option', 'limits.tickMs');
  return { softBytes, hardBytes, softAgeMs, hardAgeMs, maxFrames, nearReserveBytes, tickMs };
}

function validateStats(value: unknown, index: number): ChannelQueueStats {
  const label = `queueStats[${index}]`;
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-queue-stats', `${label} must be an object, received ${describe(value)}`);
  }
  if (typeof value.channel !== 'string' || value.channel.length === 0 || value.channel.length > 64) {
    throw new NetScheduleError('invalid-queue-stats', `${label}.channel must be a non-empty string of at most 64 chars`);
  }
  const queuedBytes = requireNonNegative(value.queuedBytes, 'invalid-queue-stats', `${label}.queuedBytes`);
  const queuedFrames = requireInteger(value.queuedFrames, 'invalid-queue-stats', `${label}.queuedFrames`);
  if (queuedFrames < 0) {
    throw new NetScheduleError('invalid-queue-stats', `${label}.queuedFrames must be >= 0, received ${queuedFrames}`);
  }
  const oldestQueuedMs = requireNonNegative(value.oldestQueuedMs, 'invalid-queue-stats', `${label}.oldestQueuedMs`);
  const bytesPerSecond = requireNonNegative(value.bytesPerSecond, 'invalid-queue-stats', `${label}.bytesPerSecond`);
  const stats: ChannelQueueStats = {
    channel: value.channel,
    queuedBytes,
    queuedFrames,
    oldestQueuedMs,
    bytesPerSecond,
    ...(value.rttMs === undefined ? {} : { rttMs: requirePositive(value.rttMs, 'invalid-queue-stats', `${label}.rttMs`) }),
    ...(value.canCarryNear === undefined
      ? {}
      : (() => {
        if (typeof value.canCarryNear !== 'boolean') {
          throw new NetScheduleError('invalid-queue-stats', `${label}.canCarryNear must be a boolean when present`);
        }
        return { canCarryNear: value.canCarryNear };
      })()),
  };
  return stats;
}

function rawLevel(stats: ChannelQueueStats, limits: BackpressureLimits): PressureLevel {
  if (stats.queuedBytes > limits.hardBytes || stats.oldestQueuedMs > limits.hardAgeMs || stats.queuedFrames > limits.maxFrames) {
    return 2;
  }
  if (stats.queuedBytes > limits.softBytes || stats.oldestQueuedMs > limits.softAgeMs) {
    return 1;
  }
  return 0;
}

function reasonFor(level: PressureLevel, stats: ChannelQueueStats, limits: BackpressureLimits): string {
  if (level === 0) return 'queue-within-soft-limits';
  if (stats.queuedBytes > limits.hardBytes) return `queuedBytes ${stats.queuedBytes} > hardBytes ${limits.hardBytes}`;
  if (stats.oldestQueuedMs > limits.hardAgeMs) return `oldestQueuedMs ${stats.oldestQueuedMs} > hardAgeMs ${limits.hardAgeMs}`;
  if (stats.queuedFrames > limits.maxFrames) return `queuedFrames ${stats.queuedFrames} > maxFrames ${limits.maxFrames}`;
  if (stats.queuedBytes > limits.softBytes) return `queuedBytes ${stats.queuedBytes} > softBytes ${limits.softBytes}`;
  return `oldestQueuedMs ${stats.oldestQueuedMs} > softAgeMs ${limits.softAgeMs}`;
}

/**
 * Decides per-channel send / coalesce / shed for this tick.
 *
 * `state.channels` is the `nextState.channels` of the previous call; pass `{}` on the first frame.
 * Throws {@link NetScheduleError} for an empty channel list, non-finite or negative queue
 * statistics, and limits that do not ascend.
 */
export function decideBackpressure(
  state: BackpressureState,
  queueStats: readonly ChannelQueueStats[],
): BackpressureResult {
  if (!isPlainObject(state)) {
    throw new NetScheduleError('invalid-state', `state must be an object, received ${describe(state)}`);
  }
  const nowMs = requireNonNegative(state.nowMs, 'invalid-state', 'state.nowMs');
  const limits = validateLimits(state.limits);
  const recoverMs = requireNonNegative(state.recoverMs, 'invalid-state', 'state.recoverMs');
  if (!isPlainObject(state.channels)) {
    throw new NetScheduleError('invalid-state', 'state.channels must be a plain object');
  }
  if (!Array.isArray(queueStats)) {
    throw new NetScheduleError('invalid-queue-stats', `queueStats must be an array, received ${describe(queueStats)}`);
  }
  if (queueStats.length === 0) {
    throw new NetScheduleError('empty-channels', 'queueStats must contain at least one channel');
  }

  const seen = new Set<string>();
  const decisions: ChannelDecision[] = [];
  const validated: ChannelQueueStats[] = [];
  const nextChannels: Record<string, ChannelPressureState> = {};
  let totalBulkAllowanceBytes = 0;
  let totalNearAllowanceBytes = 0;

  for (const [index, raw] of queueStats.entries()) {
    const stats = validateStats(raw, index);
    validated.push(stats);
    if (seen.has(stats.channel)) {
      throw new NetScheduleError('invalid-queue-stats', `channel ${stats.channel} appears more than once`);
    }
    seen.add(stats.channel);

    const previous = state.channels[stats.channel];
    if (previous !== undefined) {
      if (!isPlainObject(previous)) {
        throw new NetScheduleError('invalid-state', `state.channels[${stats.channel}] must be an object`);
      }
      if (previous.level !== 0 && previous.level !== 1 && previous.level !== 2) {
        throw new NetScheduleError('invalid-state', `state.channels[${stats.channel}].level must be 0, 1 or 2`);
      }
      if (previous.healthySinceMs !== null && typeof previous.healthySinceMs !== 'number') {
        throw new NetScheduleError('invalid-state', `state.channels[${stats.channel}].healthySinceMs must be a number or null`);
      }
      if (previous.healthySinceMs !== null) {
        requireNonNegative(previous.healthySinceMs, 'invalid-state', `state.channels[${stats.channel}].healthySinceMs`);
      }
      if (previous.lastAction !== null && previous.lastAction !== 'send' && previous.lastAction !== 'coalesce' && previous.lastAction !== 'shed') {
        throw new NetScheduleError('invalid-state', `state.channels[${stats.channel}].lastAction must be send|coalesce|shed|null`);
      }
    }

    const previousLevel: PressureLevel = previous?.level ?? 0;
    const raw0 = rawLevel(stats, limits);
    let level: PressureLevel;
    let healthySinceMs: number | null;
    if (raw0 >= previousLevel) {
      level = raw0;
      healthySinceMs = raw0 === previousLevel ? previous?.healthySinceMs ?? null : null;
    } else {
      healthySinceMs = previous?.healthySinceMs ?? nowMs;
      level = nowMs - healthySinceMs >= recoverMs ? raw0 : previousLevel;
      if (level === raw0) healthySinceMs = null;
    }

    const action = ACTION_BY_LEVEL[level];
    const bulkLimit = level === 0 ? limits.hardBytes : level === 1 ? limits.softBytes : 0;
    const bulkAllowanceBytes = Math.max(0, bulkLimit - stats.queuedBytes);
    const nearAllowanceBytes = Math.max(limits.nearReserveBytes, bulkAllowanceBytes);
    const dropBytes = level === 2 ? Math.max(0, stats.queuedBytes - limits.softBytes) : 0;
    const averageFrameBytes = stats.queuedFrames > 0 ? stats.queuedBytes / stats.queuedFrames : 0;
    const dropFrames = dropBytes === 0
      ? 0
      : Math.min(stats.queuedFrames, Math.max(1, Math.ceil(dropBytes / Math.max(1, averageFrameBytes))));
    const retryAfterMs = level === 0
      ? limits.tickMs
      : level === 1
        ? limits.tickMs * 2
        : Math.max(limits.tickMs, limits.softAgeMs);

    totalBulkAllowanceBytes += bulkAllowanceBytes;
    totalNearAllowanceBytes += nearAllowanceBytes;

    decisions.push({
      channel: stats.channel,
      level,
      action,
      reason: reasonFor(level, stats, limits),
      bulkAllowanceBytes,
      nearAllowanceBytes,
      dropBytes,
      dropFrames,
      retryAfterMs,
      escalated: level > previousLevel,
      deescalated: level < previousLevel,
    });
    nextChannels[stats.channel] = { level, healthySinceMs, lastAction: action };
  }

  const statsByChannel = new Map(validated.map((stats) => [stats.channel, stats]));
  const nearCandidates = decisions.filter((decision) => statsByChannel.get(decision.channel)?.canCarryNear !== false);
  const nearChannel = nearCandidates.length === 0
    ? null
    : [...nearCandidates].sort((a, b) => {
      if (a.level !== b.level) return a.level - b.level;
      const statsA = statsByChannel.get(a.channel);
      const statsB = statsByChannel.get(b.channel);
      const rttA = statsA?.rttMs ?? Number.POSITIVE_INFINITY;
      const rttB = statsB?.rttMs ?? Number.POSITIVE_INFINITY;
      if (rttA !== rttB) return rttA - rttB;
      const ageA = statsA?.oldestQueuedMs ?? Number.POSITIVE_INFINITY;
      const ageB = statsB?.oldestQueuedMs ?? Number.POSITIVE_INFINITY;
      if (ageA !== ageB) return ageA - ageB;
      return a.channel < b.channel ? -1 : a.channel > b.channel ? 1 : 0;
    })[0]!.channel;

  const congestedChannels = decisions
    .filter((decision) => decision.level > 0)
    .map((decision) => decision.channel)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    decisions,
    nextState: { nowMs, limits, channels: nextChannels, recoverMs },
    nearChannel,
    congestedChannels,
    totalBulkAllowanceBytes,
    totalNearAllowanceBytes,
    maxQueueBytes: limits.hardBytes + limits.nearReserveBytes,
  };
}

/** Initial state helper: no history, no pressure. */
export function createBackpressureState(
  limits: BackpressureLimits,
  recoverMs: number,
  nowMs = 0,
): BackpressureState {
  return {
    nowMs: requireNonNegative(nowMs, 'invalid-state', 'nowMs'),
    limits: validateLimits(limits),
    channels: {},
    recoverMs: requireNonNegative(recoverMs, 'invalid-state', 'recoverMs'),
  };
}

/** Convenience for hosts that look a channel up by name. */
export function decisionFor(result: BackpressureResult, channel: string): ChannelDecision | undefined {
  return result.decisions.find((decision) => decision.channel === channel);
}
