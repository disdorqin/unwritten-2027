/**
 * Q2 network scheduling — recovery fairness and deterministic round-robin.
 *
 * Two related problems live here:
 *
 *   1. **Measuring starvation.** `fairnessReport` reports, per actor, its current and maximum
 *      consecutive deferred frames and its byte debt, plus the aggregate worst case. The host can
 *      log this directly and use `windowFrames` as its acceptance window.
 *
 *   2. **Repaying debt without bursting.** `planRecoveryFairness` hands out a bounded recovery
 *      share (default at most 50% of the frame budget) across the actors that still owe bytes. It
 *      never spends the whole budget in one frame and it rotates the starting point with a
 *      deterministic round-robin cursor, so equal first-dirty timestamps cannot pin the same actors
 *      to the front. That is the direct fix for the aging degradation of the existing planner.
 *
 * The cursor is the *last granted actor*. The next call starts after it. If that actor left the
 * rotation, the walk starts at the first actor again — still deterministic.
 */

import {
  NetScheduleError,
  assertActorId,
  compareIds,
  describe,
  idKey,
  isPlainObject,
  requireFinite,
  requireInteger,
  requireNonNegative,
  requirePositive,
  type ActorId,
} from './net-schedule-core';
import type { VisibleTier } from './net-aoi';

const TIER_RANK: Readonly<Record<VisibleTier, number>> = { near: 0, mid: 1, far: 2 };

export interface FairnessActorState {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  /** Bytes still pending for this actor. Must be >= 0. */
  readonly pendingBytes: number;
  /** Optional field count, for logging only. Must be an integer >= 0 when present. */
  readonly pendingFields?: number;
  /** Frames this actor has ended with pending state in the current streak. Integer >= 0. */
  readonly consecutiveDeferredFrames: number;
  /** Maximum streak observed. Defaults to `consecutiveDeferredFrames`; must be >= it. */
  readonly maxConsecutiveDeferredFrames?: number;
  /** Unsent bytes accumulated while starved. Must be >= 0. */
  readonly debtBytes: number;
  /** Oldest first-dirty timestamp; drives the aging heap. Null when nothing is pending. */
  readonly firstDirtyAtMs: number | null;
  readonly lastSentAtMs?: number | null;
}

interface ValidatedActor {
  readonly id: ActorId;
  readonly key: string;
  readonly tier: VisibleTier;
  readonly pendingBytes: number;
  readonly pendingFields: number;
  readonly consecutiveDeferredFrames: number;
  readonly maxConsecutiveDeferredFrames: number;
  readonly debtBytes: number;
  readonly firstDirtyAtMs: number | null;
  readonly lastSentAtMs: number | null;
}

export interface FairnessActorReport {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly pendingBytes: number;
  readonly debtBytes: number;
  readonly consecutiveDeferredFrames: number;
  readonly maxConsecutiveDeferredFrames: number;
  /** `maxConsecutiveDeferredFrames / windowFrames`, capped at 1. */
  readonly deferRatio: number;
  /** True when the actor was deferred for at least the whole reporting window. */
  readonly starved: boolean;
  /** Starved with outstanding bytes to send. */
  readonly overdue: boolean;
}

export interface FairnessReport {
  readonly windowFrames: number;
  readonly actors: readonly FairnessActorReport[];
  readonly maxConsecutiveDeferredFrames: number;
  readonly totalDebtBytes: number;
  readonly maxDebtBytes: number;
  readonly starvedActors: readonly ActorId[];
  readonly overdueActors: readonly ActorId[];
  readonly worstActor: ActorId | null;
  /** True when no actor was deferred for the whole window. */
  readonly fair: boolean;
}

export interface RecoveryFairnessState {
  readonly nowMs: number;
  /** Per-frame budget available for recovery. Must be > 0. */
  readonly budgetBytes: number;
  readonly actors: readonly FairnessActorState[];
  /** Last granted actor from the previous call; null on the first call. */
  readonly cursor?: ActorId | null;
  /** Cap on the recovery share, in (0, 1]. Default 0.5. */
  readonly maxBurstRatio?: number;
  /** Maximum actors granted per window. Integer >= 1; default all eligible actors. */
  readonly maxActorsPerWindow?: number;
}

export type RecoveryDeferReason = 'recovery-budget-exhausted' | 'recovery-actor-limit';

export interface RecoveryGrant {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly bytes: number;
  readonly debtBytesBefore: number;
  readonly debtBytesAfter: number;
  readonly reason: 'recovery-fair-share';
}

export interface RecoveryDeferral {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly debtBytes: number;
  readonly consecutiveDeferredFrames: number;
  readonly reason: RecoveryDeferReason;
}

export interface RecoveryFairnessPlan {
  readonly nowMs: number;
  readonly grants: readonly RecoveryGrant[];
  readonly deferred: readonly RecoveryDeferral[];
  /** Actors with nothing owed; no grant and no deferral. Sorted by id. */
  readonly settledActors: readonly ActorId[];
  /** Cursor for the next call: the last granted actor, or the previous cursor. */
  readonly nextCursor: ActorId | null;
  readonly grantedBytes: number;
  readonly budgetBytes: number;
  /** Bounded share this window: `min(budget, max(1, floor(budget * maxBurstRatio)))`. */
  readonly recoveryShareBytes: number;
  /** `grantedBytes / budgetBytes`; always <= `maxBurstRatio` (except degenerate budgets < 2). */
  readonly burstRatio: number;
  readonly maxBurstRatio: number;
  readonly totalDebtBytesBefore: number;
  readonly totalDebtBytesAfter: number;
  readonly fullyRecovered: boolean;
  /** Rough number of windows needed to repay the remaining debt at this recovery share. */
  readonly estimatedWindowsToClear: number;
  /** The full rotated eligible order used for this window. */
  readonly rotation: readonly ActorId[];
}

function validateActor(value: unknown, index: number): ValidatedActor {
  const label = `actors[${index}]`;
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-state', `${label} must be an object, received ${describe(value)}`);
  }
  const id = assertActorId(value.id, 'invalid-actor-id', `${label}.id`);
  if (value.tier !== 'near' && value.tier !== 'mid' && value.tier !== 'far') {
    throw new NetScheduleError('invalid-state', `${label}.tier must be near|mid|far`);
  }
  const pendingBytes = requireNonNegative(value.pendingBytes, 'invalid-state', `${label}.pendingBytes`);
  const pendingFields = value.pendingFields === undefined
    ? 0
    : requireInteger(value.pendingFields, 'invalid-state', `${label}.pendingFields`);
  if (pendingFields < 0) {
    throw new NetScheduleError('invalid-state', `${label}.pendingFields must be >= 0, received ${pendingFields}`);
  }
  const consecutiveDeferredFrames = requireInteger(
    value.consecutiveDeferredFrames,
    'invalid-state',
    `${label}.consecutiveDeferredFrames`,
  );
  if (consecutiveDeferredFrames < 0) {
    throw new NetScheduleError(
      'invalid-state',
      `${label}.consecutiveDeferredFrames must be >= 0, received ${consecutiveDeferredFrames}`,
    );
  }
  const maxConsecutiveDeferredFrames = value.maxConsecutiveDeferredFrames === undefined
    ? consecutiveDeferredFrames
    : requireInteger(value.maxConsecutiveDeferredFrames, 'invalid-state', `${label}.maxConsecutiveDeferredFrames`);
  if (maxConsecutiveDeferredFrames < consecutiveDeferredFrames) {
    throw new NetScheduleError(
      'invalid-state',
      `${label}.maxConsecutiveDeferredFrames (${maxConsecutiveDeferredFrames}) must be >= consecutiveDeferredFrames (${consecutiveDeferredFrames})`,
    );
  }
  const debtBytes = requireNonNegative(value.debtBytes, 'invalid-state', `${label}.debtBytes`);
  let firstDirtyAtMs: number | null = null;
  if (value.firstDirtyAtMs !== null && value.firstDirtyAtMs !== undefined) {
    firstDirtyAtMs = requireNonNegative(value.firstDirtyAtMs, 'invalid-state', `${label}.firstDirtyAtMs`);
  }
  let lastSentAtMs: number | null = null;
  if (value.lastSentAtMs !== undefined && value.lastSentAtMs !== null) {
    lastSentAtMs = requireNonNegative(value.lastSentAtMs, 'invalid-state', `${label}.lastSentAtMs`);
  }
  return {
    id,
    key: idKey(id),
    tier: value.tier,
    pendingBytes,
    pendingFields,
    consecutiveDeferredFrames,
    maxConsecutiveDeferredFrames,
    debtBytes,
    firstDirtyAtMs,
    lastSentAtMs,
  };
}

function validateStates(states: unknown): ValidatedActor[] {
  if (!Array.isArray(states)) {
    throw new NetScheduleError('invalid-state', `states must be an array, received ${describe(states)}`);
  }
  if (states.length === 0) {
    throw new NetScheduleError('empty-actors', 'states must contain at least one actor');
  }
  const seen = new Set<string>();
  const validated = states.map((state, index) => {
    const actor = validateActor(state, index);
    if (seen.has(actor.key)) {
      throw new NetScheduleError('duplicate-actor-id', `actor id ${describe(actor.id)} appears more than once`);
    }
    seen.add(actor.key);
    return actor;
  });
  return validated.sort((a, b) => compareIds(a.id, b.id));
}

/** Per-actor starvation and debt, with a stable actor order. */
export function fairnessReport(
  states: readonly FairnessActorState[],
  windowFrames: number,
): FairnessReport {
  const validated = validateStates(states);
  const window = requireInteger(windowFrames, 'invalid-option', 'windowFrames');
  if (window < 1) {
    throw new NetScheduleError('invalid-option', `windowFrames must be >= 1, received ${window}`);
  }

  const actors: FairnessActorReport[] = validated.map((actor) => {
    const starved = actor.maxConsecutiveDeferredFrames >= window;
    return {
      id: actor.id,
      tier: actor.tier,
      pendingBytes: actor.pendingBytes,
      debtBytes: actor.debtBytes,
      consecutiveDeferredFrames: actor.consecutiveDeferredFrames,
      maxConsecutiveDeferredFrames: actor.maxConsecutiveDeferredFrames,
      deferRatio: Math.min(1, actor.maxConsecutiveDeferredFrames / window),
      starved,
      overdue: starved && actor.debtBytes > 0,
    };
  });

  const starvedActors = actors.filter((actor) => actor.starved).map((actor) => actor.id);
  const overdueActors = actors.filter((actor) => actor.overdue).map((actor) => actor.id);
  let worst: FairnessActorReport | null = null;
  for (const actor of actors) {
    if (
      worst === null
      || actor.maxConsecutiveDeferredFrames > worst.maxConsecutiveDeferredFrames
      || (actor.maxConsecutiveDeferredFrames === worst.maxConsecutiveDeferredFrames && actor.debtBytes > worst.debtBytes)
    ) {
      worst = actor;
    }
  }
  const worstActor = worst === null ? null : worst.id;

  return {
    windowFrames: window,
    actors,
    maxConsecutiveDeferredFrames: actors.reduce((max, actor) => Math.max(max, actor.maxConsecutiveDeferredFrames), 0),
    totalDebtBytes: actors.reduce((sum, actor) => sum + actor.debtBytes, 0),
    maxDebtBytes: actors.reduce((max, actor) => Math.max(max, actor.debtBytes), 0),
    starvedActors,
    overdueActors,
    worstActor,
    fair: starvedActors.length === 0,
  };
}

function compareRotation(a: ValidatedActor, b: ValidatedActor): number {
  const rankA = TIER_RANK[a.tier];
  const rankB = TIER_RANK[b.tier];
  if (rankA !== rankB) return rankA - rankB;
  return compareIds(a.id, b.id);
}

/**
 * Plans one bounded, fair recovery window.
 *
 * Eligible actors are those with `debtBytes > 0`; they are visited in tier order (near, mid, far)
 * then id, rotated to start after `cursor`. Each visit receives at least one byte when the share
 * allows it, capped by its debt. With `maxActorsPerWindow: 1` and all first-dirty timestamps equal,
 * N actors are served in exactly N windows — the deterministic round-robin regression.
 */
export function planRecoveryFairness(state: RecoveryFairnessState): RecoveryFairnessPlan {
  if (!isPlainObject(state)) {
    throw new NetScheduleError('invalid-state', `state must be an object, received ${describe(state)}`);
  }
  const nowMs = requireNonNegative(state.nowMs, 'invalid-state', 'state.nowMs');
  const budgetBytes = requirePositive(state.budgetBytes, 'invalid-state', 'state.budgetBytes');
  const actorStates = validateStates(state.actors);
  const maxBurstRatio = state.maxBurstRatio === undefined
    ? 0.5
    : requireFinite(state.maxBurstRatio, 'invalid-option', 'state.maxBurstRatio');
  if (maxBurstRatio <= 0 || maxBurstRatio > 1) {
    throw new NetScheduleError('invalid-option', `state.maxBurstRatio must be within (0, 1], received ${maxBurstRatio}`);
  }
  let cursor: ActorId | null = null;
  if (state.cursor !== undefined && state.cursor !== null) {
    cursor = assertActorId(state.cursor, 'invalid-option', 'state.cursor');
  }
  const eligible = actorStates.filter((actor) => actor.debtBytes > 0);
  const maxActorsPerWindow = state.maxActorsPerWindow === undefined
    ? eligible.length
    : requireInteger(state.maxActorsPerWindow, 'invalid-option', 'state.maxActorsPerWindow');
  if (maxActorsPerWindow < 1) {
    throw new NetScheduleError(
      'invalid-option',
      `state.maxActorsPerWindow must be >= 1, received ${maxActorsPerWindow}`,
    );
  }

  const recoveryShareBytes = Math.min(budgetBytes, Math.max(1, Math.floor(budgetBytes * maxBurstRatio)));
  const totalDebtBytesBefore = eligible.reduce((sum, actor) => sum + actor.debtBytes, 0);
  const settledActors = actorStates.filter((actor) => actor.debtBytes === 0).map((actor) => actor.id);

  if (eligible.length === 0) {
    return {
      nowMs,
      grants: [],
      deferred: [],
      settledActors,
      nextCursor: cursor,
      grantedBytes: 0,
      budgetBytes,
      recoveryShareBytes,
      burstRatio: 0,
      maxBurstRatio,
      totalDebtBytesBefore: 0,
      totalDebtBytesAfter: 0,
      fullyRecovered: true,
      estimatedWindowsToClear: 0,
      rotation: [],
    };
  }

  const base = [...eligible].sort(compareRotation);
  let start = 0;
  if (cursor !== null) {
    const cursorKey = idKey(cursor);
    const index = base.findIndex((actor) => actor.key === cursorKey);
    if (index >= 0) start = (index + 1) % base.length;
  }
  const rotation = base.map((_, offset) => base[(start + offset) % base.length]!);
  const rotationIds = rotation.map((actor) => actor.id);

  const windowActors = Math.min(maxActorsPerWindow, rotation.length);
  const grants: RecoveryGrant[] = [];
  const deferred: RecoveryDeferral[] = [];
  let grantedBytes = 0;
  let remainingShare = recoveryShareBytes;

  for (const [index, actor] of rotation.entries()) {
    if (index >= windowActors) {
      deferred.push({
        id: actor.id,
        tier: actor.tier,
        debtBytes: actor.debtBytes,
        consecutiveDeferredFrames: actor.consecutiveDeferredFrames,
        reason: 'recovery-actor-limit',
      });
      continue;
    }
    const remainingActors = windowActors - index;
    if (remainingShare < 1) {
      deferred.push({
        id: actor.id,
        tier: actor.tier,
        debtBytes: actor.debtBytes,
        consecutiveDeferredFrames: actor.consecutiveDeferredFrames,
        reason: 'recovery-budget-exhausted',
      });
      continue;
    }
    const fairShare = Math.max(1, Math.floor(remainingShare / remainingActors));
    const grant = Math.min(actor.debtBytes, fairShare, remainingShare);
    if (grant < 1) {
      deferred.push({
        id: actor.id,
        tier: actor.tier,
        debtBytes: actor.debtBytes,
        consecutiveDeferredFrames: actor.consecutiveDeferredFrames,
        reason: 'recovery-budget-exhausted',
      });
      continue;
    }
    remainingShare -= grant;
    grantedBytes += grant;
    grants.push({
      id: actor.id,
      tier: actor.tier,
      bytes: grant,
      debtBytesBefore: actor.debtBytes,
      debtBytesAfter: actor.debtBytes - grant,
      reason: 'recovery-fair-share',
    });
  }

  deferred.sort((a, b) => compareIds(a.id, b.id));
  settledActors.sort(compareIds);
  const lastGrant = grants.length === 0 ? null : grants[grants.length - 1]!.id;
  const nextCursor = lastGrant ?? cursor;
  const totalDebtBytesAfter = totalDebtBytesBefore - grantedBytes;
  const perActorPerWindow = Math.max(1, Math.floor(recoveryShareBytes / Math.max(1, windowActors)));
  const estimatedWindowsToClear = totalDebtBytesAfter === 0
    ? 0
    : Math.max(
      1,
      ...rotation.map((actor) => {
        const debtAfter = actor.debtBytes - (grants.find((grant) => grant.id === actor.id)?.bytes ?? 0);
        return debtAfter <= 0 ? 0 : Math.ceil(debtAfter / perActorPerWindow);
      }),
    );

  return {
    nowMs,
    grants,
    deferred,
    settledActors,
    nextCursor,
    grantedBytes,
    budgetBytes,
    recoveryShareBytes,
    burstRatio: grantedBytes / budgetBytes,
    maxBurstRatio,
    totalDebtBytesBefore,
    totalDebtBytesAfter,
    fullyRecovered: totalDebtBytesAfter === 0,
    estimatedWindowsToClear,
    rotation: rotationIds,
  };
}

/**
 * Applies a recovery plan to the actor states as *budget accounting*, not as evidence of a send:
 * grants reduce debt, settled actors reset their streak, and every other actor with outstanding
 * debt gets its streak extended. `pendingBytes` and `lastSentAtMs` are left untouched — the host
 * updates those after it actually writes to the socket.
 */
export function applyRecoveryGrants(
  states: readonly FairnessActorState[],
  plan: RecoveryFairnessPlan,
): FairnessActorState[] {
  if (!isPlainObject(plan) || !Array.isArray(plan.grants) || typeof plan.nowMs !== 'number') {
    throw new NetScheduleError('invalid-state', 'plan must be a RecoveryFairnessPlan');
  }
  const validated = validateStates(states);
  const granted = new Map<string, number>();
  for (const grant of plan.grants) {
    const id = assertActorId(grant.id, 'invalid-actor-id', 'plan.grants[].id');
    granted.set(idKey(id), grant.bytes);
  }
  return validated.map((actor) => {
    const grant = granted.get(actor.key) ?? 0;
    const debtBytes = Math.max(0, actor.debtBytes - grant);
    const consecutiveDeferredFrames = debtBytes > 0
      ? actor.consecutiveDeferredFrames + 1
      : 0;
    return {
      id: actor.id,
      tier: actor.tier,
      pendingBytes: actor.pendingBytes,
      pendingFields: actor.pendingFields,
      consecutiveDeferredFrames,
      maxConsecutiveDeferredFrames: Math.max(actor.maxConsecutiveDeferredFrames, consecutiveDeferredFrames),
      debtBytes,
      firstDirtyAtMs: actor.firstDirtyAtMs,
      lastSentAtMs: actor.lastSentAtMs,
    };
  });
}

/** True when `id` appears in the plan's rotation (useful for log assertions). */
export function isRotatedIn(plan: RecoveryFairnessPlan, id: ActorId): boolean {
  const key = idKey(id);
  return plan.rotation.some((candidate) => idKey(candidate) === key);
}

/** Convenience for hosts that keep plans in a map. */
export function recoveryGrantFor(plan: RecoveryFairnessPlan, id: ActorId): RecoveryGrant | undefined {
  const key = idKey(id);
  return plan.grants.find((grant) => idKey(grant.id) === key);
}
