/**
 * Q2 network scheduling — public surface.
 *
 * Independent, pure scheduling helpers for the Node-authoritative presence server:
 *
 *   computeInterestSet   AOI tiers with distance hysteresis and explicit cull reasons
 *   planSnapshotSends    per-frame field-level send planning with merge + anti-starvation
 *   dedupeSnapshot       lossless suppression of unchanged snapshot fields
 *   decideBackpressure   per-channel send / coalesce / shed with a bounded queue
 *   enforceQueueBounds   global pending bounds; reliable events are never rejected
 *   decideDegradation    explicit normal/reduced/minimal/emergency ladder with hysteresis
 *   fairnessReport       per-actor consecutive deferral and byte debt
 *   planRecoveryFairness bounded, round-robin debt repayment after overload
 *   decideInterpolation  adaptive, hysteretic interpolation buffer
 *   buildScheduleReport  one aggregate structure; formatScheduleReport renders it for logs
 *
 * Nothing here touches the wire format, the authoritative state, the save format or permissions.
 * Every function returns decisions; the host decides whether to apply them.
 *
 * NOTE for integration: this file is intentionally NOT re-exported from `./index`, because that
 * file must not be modified by this lane. Add exactly one line to
 * `src/client/engine/diagnostics/q2/index.ts`:
 *
 *   export * from './net-schedule';
 */

export {
  NetScheduleError,
  isNetScheduleError,
  valuesEqual,
  withinTolerance,
  quantileSorted,
  type ActorId,
  type NetScheduleErrorCode,
} from './net-schedule-core';

export {
  computeInterestSet,
  resolveTier,
  tiersToRecord,
  TIER_RANK,
  type CulledEntry,
  type CulledReason,
  type InterestActor,
  type InterestBands,
  type InterestEntry,
  type InterestObserver,
  type InterestOptions,
  type InterestSet,
  type InterestTier,
  type PreviousTiers,
  type Vec3Like,
  type VisibleTier,
} from './net-aoi';

export {
  planSnapshotSends,
  isFieldPending,
  hasPending,
  composeDirtyFields,
  prunePendingFields,
  type ActorSendState,
  type ComposedDirty,
  type DeferReason,
  type DeferredActor,
  type DirtyFields,
  type FieldValues,
  type ObsoleteFields,
  type OversizeField,
  type PendingField,
  type PlanContext,
  type PlanOptions,
  type PlannedSend,
  type ReleasedActor,
  type SendBudget,
  type SendPlan,
  type SendReason,
} from './net-send-plan';

export {
  dedupeSnapshot,
  dedupeActorSnapshots,
  applyDedupe,
  assertLossless,
  type DedupeActorResult,
  type DedupeBatchResult,
  type DedupeOptions,
  type DedupeResult,
  type DedupeSendReason,
  type DedupeSuppressReason,
  type RemovalField,
  type SentField,
  type SnapshotFields,
  type SnapshotMap,
  type SuppressedField,
} from './net-dedupe';

export {
  decideBackpressure,
  createBackpressureState,
  decisionFor,
  type BackpressureAction,
  type BackpressureLimits,
  type BackpressureResult,
  type BackpressureState,
  type ChannelDecision,
  type ChannelPressureState,
  type ChannelQueueStats,
  type PressureLevel,
} from './net-backpressure';

export {
  enforceQueueBounds,
  type DroppedPendingField,
  type QueueAdmittedActor,
  type QueuePendingActor,
  type QueueBoundDecision,
  type QueueBoundDropReason,
  type QueueBoundsLimits,
} from './net-queue-bounds';

export {
  decideDegradation,
  degradationLayerBudget,
  formatDegradationReport,
  DEGRADATION_LEVELS,
  type DegradationDecision,
  type DegradationLayer,
  type DegradationLayerBudget,
  type DegradationLevel,
  type DegradationOptions,
  type DegradationPressure,
  type DegradationState,
} from './net-degradation';

export {
  applyRecoveryGrants,
  fairnessReport,
  isRotatedIn,
  planRecoveryFairness,
  recoveryGrantFor,
  type FairnessActorReport,
  type FairnessActorState,
  type FairnessReport,
  type RecoveryDeferral,
  type RecoveryDeferReason,
  type RecoveryFairnessPlan,
  type RecoveryFairnessState,
  type RecoveryGrant,
} from './net-fairness';

export {
  decideInterpolation,
  FIXED_INTERPOLATION_BUFFER_MS,
  type InterpolationDecision,
  type InterpolationOptions,
  type InterpolationReason,
  type InterpolationSample,
  type InterpolationStats,
} from './net-interpolation';

import type { InterestSet } from './net-aoi';
import type { SendPlan } from './net-send-plan';
import type { DedupeBatchResult } from './net-dedupe';
import type { BackpressureResult } from './net-backpressure';
import type { InterpolationDecision } from './net-interpolation';
import { NetScheduleError, describe, isPlainObject } from './net-schedule-core';

export interface ScheduleReportInput {
  readonly interest: InterestSet;
  readonly plan: SendPlan;
  readonly dedupe?: DedupeBatchResult;
  readonly backpressure?: BackpressureResult;
  readonly interpolation?: InterpolationDecision;
}

export interface ScheduleReport {
  readonly interest: {
    readonly totalActors: number;
    readonly near: number;
    readonly mid: number;
    readonly far: number;
    readonly culled: number;
    readonly capacityCulled: number;
    readonly heldByHysteresis: number;
    readonly culledByReason: Readonly<Record<string, number>>;
    readonly hysteresisMetres: number;
  };
  readonly plan: {
    readonly sends: number;
    readonly deferred: number;
    readonly bytesPlanned: number;
    readonly bytesBudget: number;
    readonly budgetUseRatio: number;
    readonly nearBytesPlanned: number;
    readonly midBytesPlanned: number;
    readonly farBytesPlanned: number;
    readonly bytesDeferred: number;
    readonly urgentCount: number;
    readonly farReserveBytes: number;
    readonly urgentCapBytes: number;
    readonly oversizeFields: number;
    readonly releasedActors: number;
    readonly unplannedActors: number;
  };
  readonly dedupe: {
    readonly sentFields: number;
    readonly suppressedFields: number;
    readonly removals: number;
    readonly bytesSent: number;
    readonly bytesSuppressed: number;
    readonly suppressionRatio: number;
    readonly toleranceSuppressed: number;
    readonly lossless: boolean;
  } | null;
  readonly backpressure: {
    readonly nearChannel: string | null;
    readonly congestedChannels: readonly string[];
    readonly maxQueueBytes: number;
    readonly channels: readonly {
      readonly channel: string;
      readonly level: number;
      readonly action: string;
      readonly bulkAllowanceBytes: number;
      readonly nearAllowanceBytes: number;
      readonly dropBytes: number;
      readonly dropFrames: number;
      readonly reason: string;
    }[];
  } | null;
  readonly interpolation: {
    readonly bufferMs: number;
    readonly previousBufferMs: number;
    readonly recommendedBufferMs: number;
    readonly reason: string;
    readonly jitterP95Ms: number;
    readonly intervalP95Ms: number;
    readonly lateCount: number;
  } | null;
}

/** Aggregates one tick of scheduling decisions into a single loggable structure. */
export function buildScheduleReport(input: ScheduleReportInput): ScheduleReport {
  if (!isPlainObject(input)) {
    throw new NetScheduleError('invalid-state', `input must be an object, received ${describe(input)}`);
  }
  const interest = input.interest;
  const plan = input.plan;
  if (!isPlainObject(interest) || !Array.isArray(interest.entries)) {
    throw new NetScheduleError('invalid-state', 'input.interest must be an InterestSet');
  }
  if (!isPlainObject(plan) || !Array.isArray(plan.sends)) {
    throw new NetScheduleError('invalid-state', 'input.plan must be a SendPlan');
  }

  const culledByReason: Record<string, number> = {};
  let heldByHysteresis = 0;
  for (const entry of interest.culled) {
    culledByReason[entry.reason] = (culledByReason[entry.reason] ?? 0) + 1;
    if (entry.heldByHysteresis) heldByHysteresis++;
  }
  for (const entry of interest.entries) {
    if (entry.heldByHysteresis) heldByHysteresis++;
  }

  const dedupe = input.dedupe;
  const backpressure = input.backpressure;
  const interpolation = input.interpolation;

  return {
    interest: {
      totalActors: interest.totalActors,
      near: interest.counts.near,
      mid: interest.counts.mid,
      far: interest.counts.far,
      culled: interest.counts.culled,
      capacityCulled: interest.capacityCulled,
      heldByHysteresis,
      culledByReason,
      hysteresisMetres: interest.hysteresisMetres,
    },
    plan: {
      sends: plan.sends.length,
      deferred: plan.deferred.length,
      bytesPlanned: plan.bytesPlanned,
      bytesBudget: plan.bytesBudget,
      budgetUseRatio: plan.budgetUseRatio,
      nearBytesPlanned: plan.nearBytesPlanned,
      midBytesPlanned: plan.midBytesPlanned,
      farBytesPlanned: plan.farBytesPlanned,
      bytesDeferred: plan.bytesDeferred,
      urgentCount: plan.urgentCount,
      farReserveBytes: plan.farReserveBytes,
      urgentCapBytes: plan.urgentCapBytes,
      oversizeFields: plan.oversize.length,
      releasedActors: plan.released.length,
      unplannedActors: plan.unplanned.length,
    },
    dedupe: dedupe === undefined
      ? null
      : {
        sentFields: dedupe.sentFields,
        suppressedFields: dedupe.suppressedFields,
        removals: dedupe.removals,
        bytesSent: dedupe.bytesSent,
        bytesSuppressed: dedupe.bytesSuppressed,
        suppressionRatio: dedupe.suppressionRatio,
        toleranceSuppressed: dedupe.toleranceSuppressed,
        lossless: dedupe.lossless,
      },
    backpressure: backpressure === undefined
      ? null
      : {
        nearChannel: backpressure.nearChannel,
        congestedChannels: backpressure.congestedChannels,
        maxQueueBytes: backpressure.maxQueueBytes,
        channels: backpressure.decisions.map((decision) => ({
          channel: decision.channel,
          level: decision.level,
          action: decision.action,
          bulkAllowanceBytes: decision.bulkAllowanceBytes,
          nearAllowanceBytes: decision.nearAllowanceBytes,
          dropBytes: decision.dropBytes,
          dropFrames: decision.dropFrames,
          reason: decision.reason,
        })),
      },
    interpolation: interpolation === undefined
      ? null
      : {
        bufferMs: interpolation.bufferMs,
        previousBufferMs: interpolation.previousBufferMs,
        recommendedBufferMs: interpolation.recommendedBufferMs,
        reason: interpolation.reason,
        jitterP95Ms: interpolation.stats.jitterP95Ms,
        intervalP95Ms: interpolation.stats.intervalP95Ms,
        lateCount: interpolation.stats.lateCount,
      },
  };
}

function percent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

/** Renders a report as stable, greppable log lines. */
export function formatScheduleReport(report: ScheduleReport): string {
  if (!isPlainObject(report)) {
    throw new NetScheduleError('invalid-state', `report must be an object, received ${describe(report)}`);
  }
  const lines: string[] = [];
  const interest = report.interest;
  const culledReasons = Object.keys(interest.culledByReason).sort()
    .map((reason) => `${reason}=${interest.culledByReason[reason]}`)
    .join(' ');
  lines.push(
    `[net-schedule] aoi actors=${interest.totalActors} near=${interest.near} mid=${interest.mid} far=${interest.far} `
    + `culled=${interest.culled} (${culledReasons || 'none'}) hysteresis=${interest.hysteresisMetres}m `
    + `held=${interest.heldByHysteresis}`,
  );
  const plan = report.plan;
  lines.push(
    `[net-schedule] plan sends=${plan.sends} deferred=${plan.deferred} `
    + `bytes=${plan.bytesPlanned}/${plan.bytesBudget} (${percent(plan.budgetUseRatio)}) `
    + `near=${plan.nearBytesPlanned} mid=${plan.midBytesPlanned} far=${plan.farBytesPlanned} `
    + `deferredBytes=${plan.bytesDeferred} urgent=${plan.urgentCount} `
    + `farReserve=${plan.farReserveBytes} urgentCap=${plan.urgentCapBytes} `
    + `oversize=${plan.oversizeFields} released=${plan.releasedActors} unplanned=${plan.unplannedActors}`,
  );
  if (report.dedupe !== null) {
    const dedupe = report.dedupe;
    lines.push(
      `[net-schedule] dedupe sent=${dedupe.sentFields} suppressed=${dedupe.suppressedFields} `
      + `removals=${dedupe.removals} bytesSent=${dedupe.bytesSent} bytesSuppressed=${dedupe.bytesSuppressed} `
      + `(${percent(dedupe.suppressionRatio)}) tolerance=${dedupe.toleranceSuppressed} lossless=${dedupe.lossless}`,
    );
  }
  if (report.backpressure !== null) {
    const backpressure = report.backpressure;
    const channels = backpressure.channels
      .map((channel) => `${channel.channel}=${channel.action}(L${channel.level} bulk=${channel.bulkAllowanceBytes} `
        + `near=${channel.nearAllowanceBytes} drop=${channel.dropBytes}B/${channel.dropFrames}f ${channel.reason})`)
      .join(' ');
    lines.push(
      `[net-schedule] backpressure near=${backpressure.nearChannel ?? 'none'} `
      + `congested=[${backpressure.congestedChannels.join(',')}] maxQueue=${backpressure.maxQueueBytes} ${channels}`,
    );
  }
  if (report.interpolation !== null) {
    const interpolation = report.interpolation;
    lines.push(
      `[net-schedule] interpolation buffer=${interpolation.bufferMs}ms (was ${interpolation.previousBufferMs}ms, `
      + `target=${interpolation.recommendedBufferMs}ms, reason=${interpolation.reason}, `
      + `jitterP95=${interpolation.jitterP95Ms}ms, intervalP95=${interpolation.intervalP95Ms}ms, `
      + `late=${interpolation.lateCount})`,
    );
  }
  return lines.join('\n');
}
