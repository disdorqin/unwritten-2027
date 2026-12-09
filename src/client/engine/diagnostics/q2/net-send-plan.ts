/**
 * Q2 network scheduling — per-frame snapshot send planning.
 *
 * The planner is a pure function over (interest set, frame budget, carried send state, this
 * frame's authoritative dirty fields). It answers two questions and nothing else:
 *
 *   1. which actors get which fields in this frame's snapshot;
 *   2. what the caller must carry into the next frame so that nothing is resent in full and
 *      nothing is lost.
 *
 * Unsent fields are *merged by field name* (latest authoritative value wins, earliest dirty
 * timestamp is kept). Because merging is keyed by field name, the carried state is bounded by the
 * number of distinct fields of an actor — it can never grow without bound.
 *
 * Fairness contract:
 *   - overdue actors (oldest unsent field >= `maxDeferMs`) claim up to `urgentShareRatio` of the
 *     frame budget before anybody else, so `far` can never be starved;
 *   - `near` may use everything except `farReserveRatio` of the budget, so `near` keeps priority;
 *   - the reserve plus any near leftovers is then handed to `mid`, then `far`;
 *   - leftovers after that go back to `near` in a second pass, so the reserve is never wasted.
 */

import {
  NetScheduleError,
  assertActorId,
  compareIds,
  describe,
  hasOwn,
  idKey,
  isPlainObject,
  requireFinite,
  requireFunction,
  requireInteger,
  requireNonNegative,
  requirePositive,
  requireFieldName,
  type ActorId,
} from './net-schedule-core';
import type { InterestSet, VisibleTier } from './net-aoi';
import type { DedupeResult } from './net-dedupe';
import {
  enforceQueueBounds,
  type DroppedPendingField,
  type QueueBoundDecision,
} from './net-queue-bounds';

export interface PendingField {
  readonly field: string;
  readonly value: unknown;
  /** Encoded size of this field, produced by the injected `estimateBytes` port. */
  readonly bytes: number;
  /** First time this field became unsent. Drives anti-starvation, never reset by re-dirtying. */
  readonly firstDirtyAtMs: number;
}

export interface ActorSendState {
  readonly id: ActorId;
  readonly pending: readonly PendingField[];
  readonly lastSentAtMs: number | null;
}

export type FieldValues = Readonly<Record<string, unknown>>;

export type DirtyFields =
  | ReadonlyMap<ActorId, FieldValues>
  | Readonly<Record<string, FieldValues>>;

export interface SendBudget {
  /** Bytes this frame may spend. Must be > 0. */
  readonly bytes: number;
  /** Monotonic host clock in ms. Must be finite and >= 0. */
  readonly nowMs: number;
  /** Hard cap on how many actors may be touched in one frame. Integer >= 1. */
  readonly maxActors?: number;
}

export interface PlanOptions {
  /** Share of the frame budget `near` may never consume. Default 0.15, valid [0, 0.5]. */
  readonly farReserveRatio?: number;
  /** Share of the frame budget overdue actors may claim first. Default 0.5, valid (0, 1]. */
  readonly urgentShareRatio?: number;
  /** Age after which an unsent field makes its actor overdue. Default 1000 ms, must be > 0. */
  readonly maxDeferMs?: number;
  /** Higher value = sent earlier inside one actor. Unknown fields default to 0. */
  readonly fieldPriority?: Readonly<Record<string, number>>;
  /** Always ordered first inside an actor. */
  readonly criticalFields?: readonly string[];
  /** Guard against a caller whose field set is larger than declared. Default 64. */
  readonly maxPendingFieldsPerActor?: number;
  /**
   * Names that carry reliable authoritative events (activity state, door open/close, pickups,
   * quests). They are ordered first, allocated in a dedicated first pass, and never dropped by the
   * global queue bounds.
   */
  readonly reliableFields?: readonly string[];
  /** Global cap on total pending bytes (reliable charged first, droppable reduced first). */
  readonly maxTotalPendingBytes?: number;
  /** Global cap on actors carrying droppable pending state. */
  readonly maxTotalPendingActors?: number;
  /**
   * Deterministic round-robin start for `urgent` / `mid` / `far` tie-breaking. Pass
   * `nextRotationCursor` from the previous plan. Equal first-dirty timestamps then rotate instead
   * of falling back to a fixed id order.
   */
  readonly roundRobinCursor?: ActorId | null;
}

export interface PlanContext {
  readonly states: readonly ActorSendState[];
  readonly dirty: DirtyFields;
  readonly estimateBytes: (field: string, value: unknown) => number;
  readonly options?: PlanOptions;
}

export type SendReason =
  | 'reliable-event'
  | 'urgent-overdue'
  | 'near-priority'
  | 'mid-priority'
  | 'far-reserve'
  | 'near-second-pass';

export type DeferReason =
  | 'budget-exhausted'
  | 'actor-cap'
  | 'urgent-cap'
  | 'near-reserve'
  | 'oversize-field';

export interface PlannedSend {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly priority: number;
  readonly fields: readonly PendingField[];
  readonly bytes: number;
  readonly reason: SendReason;
  /** Fields of this actor that stay unsent after this frame. */
  readonly deferredFields: number;
}

export interface DeferredActor {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly priority: number;
  readonly bytes: number;
  readonly fields: number;
  readonly oldestPendingMs: number;
  readonly reason: DeferReason;
}

export interface OversizeField {
  readonly id: ActorId;
  readonly field: string;
  readonly bytes: number;
  readonly budgetBytes: number;
}

export interface ReleasedActor {
  readonly id: ActorId;
  readonly fields: number;
  readonly bytes: number;
  readonly reason: 'not-in-interest';
}

export interface SendPlan {
  readonly sends: readonly PlannedSend[];
  /** Actors with at least one field still unsent. May overlap `sends` when an actor was partial. */
  readonly deferred: readonly DeferredActor[];
  /** Fields that can never fit the frame budget; the host must split or raise the budget. */
  readonly oversize: readonly OversizeField[];
  /** Carried state whose actor left the interest set; the host must full-refresh it on re-entry. */
  readonly released: readonly ReleasedActor[];
  /** Interest entries with no carried state; the host decides whether a full refresh is needed. */
  readonly unplanned: readonly ActorId[];
  readonly nextStates: readonly ActorSendState[];
  readonly bytesPlanned: number;
  readonly bytesBudget: number;
  readonly budgetUseRatio: number;
  readonly bytesDeferred: number;
  readonly nearBytesPlanned: number;
  readonly midBytesPlanned: number;
  readonly farBytesPlanned: number;
  readonly urgentCount: number;
  readonly farReserveBytes: number;
  readonly urgentCapBytes: number;
  /** Droppable fields the global queue bound removed from the carry, with explicit reasons. */
  readonly dropped: readonly DroppedPendingField[];
  /** Full bound decision for audit; null when no global bound is configured or nothing was pending. */
  readonly queueBounds: QueueBoundDecision | null;
  readonly reliableBytesPlanned: number;
  readonly reliablePendingBytes: number;
  /** Cursor to pass back as `options.roundRobinCursor` on the next frame. */
  readonly nextRotationCursor: ActorId | null;
}

const DEFAULT_FAR_RESERVE_RATIO = 0.15;
const DEFAULT_URGENT_SHARE_RATIO = 0.5;
const DEFAULT_MAX_DEFER_MS = 1000;
const DEFAULT_MAX_PENDING_FIELDS = 64;

interface Candidate {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly priority: number;
  readonly distanceMetres: number;
  /** Send order: critical first, then `fieldPriority` descending, then field name. */
  readonly fields: readonly PendingField[];
  /** Only fields that can fit at least one frame; oversize ones are reported separately. */
  readonly schedulable: readonly PendingField[];
  readonly oversize: readonly PendingField[];
  readonly bytes: number;
  readonly oldestPendingMs: number;
  readonly urgent: boolean;
}

/** Per-frame mutable allocation state for one candidate. */
interface Working {
  readonly candidate: Candidate;
  readonly sent: PendingField[];
  bytes: number;
  reason: SendReason | null;
  counted: boolean;
  urgentCounted: boolean;
}

function normalizeDirty(dirty: DirtyFields): (id: ActorId) => FieldValues | undefined {
  if (dirty instanceof Map) return (id) => dirty.get(id);
  if (!isPlainObject(dirty)) {
    throw new NetScheduleError('invalid-state', `dirty must be a Map or a plain object, received ${describe(dirty)}`);
  }
  return (id) => {
    const byKey = dirty[idKey(id)];
    if (byKey !== undefined) return byKey;
    return dirty[String(id)];
  };
}

function validatePendingField(value: unknown, label: string): PendingField {
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-state', `${label} must be an object, received ${describe(value)}`);
  }
  const field = requireFieldName(value.field, 'invalid-state', `${label}.field`);
  const bytes = requireNonNegative(value.bytes, 'invalid-state', `${label}.bytes`);
  const firstDirtyAtMs = requireNonNegative(value.firstDirtyAtMs, 'invalid-state', `${label}.firstDirtyAtMs`);
  return { field, value: value.value, bytes, firstDirtyAtMs };
}

function mergePending(
  previous: readonly PendingField[],
  dirty: FieldValues | undefined,
  nowMs: number,
  estimateBytes: (field: string, value: unknown) => number,
  maxPendingFields: number,
  label: string,
): PendingField[] {
  const byField = new Map<string, PendingField>();
  for (const pending of previous) byField.set(pending.field, pending);
  if (dirty !== undefined) {
    if (!isPlainObject(dirty)) {
      throw new NetScheduleError('invalid-state', `${label} must be a plain object, received ${describe(dirty)}`);
    }
    for (const field of Object.keys(dirty).sort()) {
      const value = dirty[field];
      const bytes = estimateBytes(field, value);
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
        throw new NetScheduleError(
          'invalid-estimate',
          `estimateBytes(${field}) must return a finite number >= 0, received ${describe(bytes)}`,
        );
      }
      const before = byField.get(field);
      byField.set(field, {
        field,
        value,
        bytes,
        firstDirtyAtMs: before === undefined ? nowMs : before.firstDirtyAtMs,
      });
    }
  }
  if (byField.size > maxPendingFields) {
    throw new NetScheduleError(
      'pending-overflow',
      `${label} carries ${byField.size} pending fields, above maxPendingFieldsPerActor ${maxPendingFields}`,
    );
  }
  return [...byField.values()].sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : 0));
}

function validateOptions(options: PlanOptions | undefined): {
  farReserveRatio: number;
  urgentShareRatio: number;
  maxDeferMs: number;
  fieldPriority: Readonly<Record<string, number>>;
  criticalFields: ReadonlySet<string>;
  maxPendingFieldsPerActor: number;
  reliableFields: ReadonlySet<string>;
  maxTotalPendingBytes: number | null;
  maxTotalPendingActors: number | null;
  roundRobinCursor: ActorId | null;
} {
  if (options !== undefined && !isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const farReserveRatio = options?.farReserveRatio === undefined
    ? DEFAULT_FAR_RESERVE_RATIO
    : requireFinite(options.farReserveRatio, 'invalid-option', 'farReserveRatio');
  if (farReserveRatio < 0 || farReserveRatio > 0.5) {
    throw new NetScheduleError('invalid-option', `farReserveRatio must be within [0, 0.5], received ${farReserveRatio}`);
  }
  const urgentShareRatio = options?.urgentShareRatio === undefined
    ? DEFAULT_URGENT_SHARE_RATIO
    : requireFinite(options.urgentShareRatio, 'invalid-option', 'urgentShareRatio');
  if (urgentShareRatio <= 0 || urgentShareRatio > 1) {
    throw new NetScheduleError('invalid-option', `urgentShareRatio must be within (0, 1], received ${urgentShareRatio}`);
  }
  const maxDeferMs = options?.maxDeferMs === undefined
    ? DEFAULT_MAX_DEFER_MS
    : requirePositive(options.maxDeferMs, 'invalid-option', 'maxDeferMs');
  const fieldPriority: Record<string, number> = {};
  if (options?.fieldPriority !== undefined) {
    if (!isPlainObject(options.fieldPriority)) {
      throw new NetScheduleError('invalid-option', 'fieldPriority must be a plain object');
    }
    for (const [field, value] of Object.entries(options.fieldPriority)) {
      requireFieldName(field, 'invalid-option', 'fieldPriority key');
      fieldPriority[field] = requireFinite(value, 'invalid-option', `fieldPriority.${field}`);
    }
  }
  const criticalFields = new Set<string>();
  if (options?.criticalFields !== undefined) {
    if (!Array.isArray(options.criticalFields)) {
      throw new NetScheduleError('invalid-option', 'criticalFields must be an array');
    }
    for (const field of options.criticalFields) {
      criticalFields.add(requireFieldName(field, 'invalid-option', 'criticalFields entry'));
    }
  }
  const maxPendingFieldsPerActor = options?.maxPendingFieldsPerActor === undefined
    ? DEFAULT_MAX_PENDING_FIELDS
    : requireInteger(options.maxPendingFieldsPerActor, 'invalid-option', 'maxPendingFieldsPerActor');
  if (maxPendingFieldsPerActor < 1) {
    throw new NetScheduleError(
      'invalid-option',
      `maxPendingFieldsPerActor must be >= 1, received ${maxPendingFieldsPerActor}`,
    );
  }
  const reliableFields = new Set<string>();
  if (options?.reliableFields !== undefined) {
    if (!Array.isArray(options.reliableFields)) {
      throw new NetScheduleError('invalid-option', 'reliableFields must be an array');
    }
    for (const field of options.reliableFields) {
      reliableFields.add(requireFieldName(field, 'invalid-option', 'reliableFields entry'));
    }
  }
  const maxTotalPendingBytes = options?.maxTotalPendingBytes === undefined
    ? null
    : requirePositive(options.maxTotalPendingBytes, 'invalid-option', 'maxTotalPendingBytes');
  const maxTotalPendingActors = options?.maxTotalPendingActors === undefined
    ? null
    : requireInteger(options.maxTotalPendingActors, 'invalid-option', 'maxTotalPendingActors');
  if (maxTotalPendingActors !== null && maxTotalPendingActors < 1) {
    throw new NetScheduleError(
      'invalid-option',
      `maxTotalPendingActors must be >= 1, received ${maxTotalPendingActors}`,
    );
  }
  let roundRobinCursor: ActorId | null = null;
  if (options?.roundRobinCursor !== undefined && options.roundRobinCursor !== null) {
    roundRobinCursor = assertActorId(options.roundRobinCursor, 'invalid-option', 'roundRobinCursor');
  }
  return {
    farReserveRatio,
    urgentShareRatio,
    maxDeferMs,
    fieldPriority,
    criticalFields,
    maxPendingFieldsPerActor,
    reliableFields,
    maxTotalPendingBytes,
    maxTotalPendingActors,
    roundRobinCursor,
  };
}

function orderFields(
  fields: readonly PendingField[],
  fieldPriority: Readonly<Record<string, number>>,
  criticalFields: ReadonlySet<string>,
  reliableFields: ReadonlySet<string>,
): PendingField[] {
  const rank = (field: string): number =>
    (reliableFields.has(field) ? 1e12 : 0)
    + (criticalFields.has(field) ? 1e9 : 0)
    + (fieldPriority[field] ?? 0);
  return [...fields].sort((a, b) => {
    const ra = rank(a.field);
    const rb = rank(b.field);
    if (ra !== rb) return rb - ra;
    return a.field < b.field ? -1 : a.field > b.field ? 1 : 0;
  });
}

function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.tier !== b.tier) return a.tier === 'near' ? -1 : a.tier === 'mid' ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.distanceMetres !== b.distanceMetres) return a.distanceMetres - b.distanceMetres;
  return compareIds(a.id, b.id);
}

/**
 * Rotation rank per actor inside one rotation pool.
 *
 * The pool is first ordered by the deterministic candidate order, then rotated to start *after*
 * `cursor`. Equal first-dirty timestamps therefore produce a different winner every frame instead
 * of pinning the first id forever. With `cursor === null` the base order is returned unchanged, so
 * behaviour without an explicit cursor is identical to the previous planner.
 */
function rotationRanks(items: readonly Working[], cursor: ActorId | null): Map<string, number> {
  const base = [...items].sort((a, b) => compareCandidates(a.candidate, b.candidate));
  const ranks = new Map<string, number>();
  if (base.length === 0) return ranks;
  let start = 0;
  if (cursor !== null) {
    const cursorKey = idKey(cursor);
    const index = base.findIndex((item) => idKey(item.candidate.id) === cursorKey);
    if (index >= 0) start = (index + 1) % base.length;
  }
  for (let offset = 0; offset < base.length; offset++) {
    const item = base[(start + offset) % base.length]!;
    ranks.set(idKey(item.candidate.id), offset);
  }
  return ranks;
}

function compareRotated(a: Working, b: Working, ranks: ReadonlyMap<string, number>): number {
  if (a.candidate.oldestPendingMs !== b.candidate.oldestPendingMs) {
    return b.candidate.oldestPendingMs - a.candidate.oldestPendingMs;
  }
  const rankA = ranks.get(idKey(a.candidate.id)) ?? Number.MAX_SAFE_INTEGER;
  const rankB = ranks.get(idKey(b.candidate.id)) ?? Number.MAX_SAFE_INTEGER;
  if (rankA !== rankB) return rankA - rankB;
  return compareCandidates(a.candidate, b.candidate);
}

/** One interest entry after merging its carried pending fields with this frame's dirty fields. */
interface MergedEntry {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly priority: number;
  readonly distanceMetres: number;
  readonly pending: readonly PendingField[];
  readonly lastSentAtMs: number | null;
}

/**
 * Plans this frame's snapshot sends.
 *
 * `context.states` is the carried state returned as `nextStates` by the previous call; pass an
 * empty array on the first frame. `context.dirty` holds this frame's authoritative values per
 * actor — the planner merges them into the carried pending set, so an actor that was skipped last
 * frame is *not* resent in full, only the fields it is still missing.
 */
export function planSnapshotSends(
  interest: InterestSet,
  budget: SendBudget,
  context: PlanContext,
): SendPlan {
  if (!isPlainObject(interest) || !Array.isArray(interest.entries)) {
    throw new NetScheduleError('invalid-state', 'interest must be an InterestSet');
  }
  if (interest.entries.length === 0) {
    throw new NetScheduleError('empty-interest', 'interest.entries must contain at least one replicated actor');
  }
  if (!isPlainObject(budget)) {
    throw new NetScheduleError('invalid-budget', `budget must be an object, received ${describe(budget)}`);
  }
  const budgetBytes = requirePositive(budget.bytes, 'invalid-budget', 'budget.bytes');
  const nowMs = requireNonNegative(budget.nowMs, 'invalid-budget', 'budget.nowMs');
  const maxActors = budget.maxActors === undefined
    ? Number.POSITIVE_INFINITY
    : requireInteger(budget.maxActors, 'invalid-budget', 'budget.maxActors');
  if (maxActors < 1) {
    throw new NetScheduleError('invalid-budget', `budget.maxActors must be >= 1, received ${maxActors}`);
  }
  if (!isPlainObject(context)) {
    throw new NetScheduleError('invalid-state', `context must be an object, received ${describe(context)}`);
  }
  if (!Array.isArray(context.states)) {
    throw new NetScheduleError('invalid-state', 'context.states must be an array');
  }
  const estimateBytes = requireFunction<(field: string, value: unknown) => number>(
    context.estimateBytes,
    'invalid-option',
    'context.estimateBytes',
  );
  const lookupDirty = normalizeDirty(context.dirty);
  const resolved = validateOptions(context.options);

  const statesById = new Map<string, ActorSendState>();
  for (const state of context.states) {
    if (!isPlainObject(state)) {
      throw new NetScheduleError('invalid-state', `state must be an object, received ${describe(state)}`);
    }
    const id = assertActorId(state.id, 'invalid-actor-id', 'state.id');
    const key = idKey(id);
    if (statesById.has(key)) {
      throw new NetScheduleError('duplicate-actor-id', `state id ${describe(id)} appears more than once`);
    }
    if (!Array.isArray(state.pending)) {
      throw new NetScheduleError('invalid-state', `state[${key}].pending must be an array`);
    }
    const pending = state.pending.map((field, index) => validatePendingField(field, `state[${key}].pending[${index}]`));
    const lastSentAtMs = state.lastSentAtMs === null
      ? null
      : requireNonNegative(state.lastSentAtMs, 'invalid-state', `state[${key}].lastSentAtMs`);
    statesById.set(key, { id, pending, lastSentAtMs });
  }

  const mergedEntries: MergedEntry[] = [];
  const idle: { id: ActorId; lastSentAtMs: number | null }[] = [];
  const unplanned: ActorId[] = [];
  const oversize: OversizeField[] = [];
  const interestKeys = new Set<string>();

  for (const entry of interest.entries) {
    const key = idKey(entry.id);
    interestKeys.add(key);
    const state = statesById.get(key);
    if (state === undefined) unplanned.push(entry.id);
    const merged = mergePending(
      state?.pending ?? [],
      lookupDirty(entry.id),
      nowMs,
      estimateBytes,
      resolved.maxPendingFieldsPerActor,
      `pending[${key}]`,
    );
    mergedEntries.push({
      id: entry.id,
      tier: entry.tier,
      priority: entry.priority,
      distanceMetres: entry.distanceMetres,
      pending: merged,
      lastSentAtMs: state?.lastSentAtMs ?? null,
    });
  }

  // Global queue bounds run on the merged carry, before any allocation. Reliable events are never
  // rejected; only droppable continuous state can be shed, and every shed field is reported.
  const boundsEnabled = resolved.maxTotalPendingBytes !== null || resolved.maxTotalPendingActors !== null;
  let queueBounds: QueueBoundDecision | null = null;
  const boundedPending = new Map<string, readonly PendingField[]>();
  if (boundsEnabled) {
    const withPending = mergedEntries.filter((entry) => entry.pending.length > 0);
    if (withPending.length > 0) {
      queueBounds = enforceQueueBounds(
        withPending.map((entry) => ({ id: entry.id, pending: entry.pending, priority: entry.priority })),
        {
          ...(resolved.maxTotalPendingBytes === null ? {} : { maxTotalPendingBytes: resolved.maxTotalPendingBytes }),
          ...(resolved.maxTotalPendingActors === null ? {} : { maxTotalPendingActors: resolved.maxTotalPendingActors }),
          reliableFields: [...resolved.reliableFields],
          fieldPriority: resolved.fieldPriority,
        },
      );
      for (const admitted of queueBounds.admitted) {
        boundedPending.set(idKey(admitted.id), admitted.pending);
      }
    }
  }

  const working: Working[] = [];
  let reliablePendingBytes = 0;

  for (const entry of mergedEntries) {
    const key = idKey(entry.id);
    const pending = boundsEnabled ? boundedPending.get(key) ?? [] : entry.pending;
    if (pending.length === 0) {
      idle.push({ id: entry.id, lastSentAtMs: entry.lastSentAtMs });
      continue;
    }
    for (const field of pending) {
      if (resolved.reliableFields.has(field.field)) reliablePendingBytes += field.bytes;
    }
    const ordered = orderFields(pending, resolved.fieldPriority, resolved.criticalFields, resolved.reliableFields);
    const schedulable: PendingField[] = [];
    const tooBig: PendingField[] = [];
    for (const field of ordered) {
      if (field.bytes > budgetBytes) {
        tooBig.push(field);
        oversize.push({ id: entry.id, field: field.field, bytes: field.bytes, budgetBytes });
      } else {
        schedulable.push(field);
      }
    }
    const bytes = schedulable.reduce((sum, field) => sum + field.bytes, 0);
    const oldestDirtyAtMs = schedulable.reduce(
      (oldest, field) => Math.min(oldest, field.firstDirtyAtMs),
      Number.POSITIVE_INFINITY,
    );
    const oldestPendingMs = schedulable.length === 0 ? 0 : Math.max(0, nowMs - oldestDirtyAtMs);
    working.push({
      candidate: {
        id: entry.id,
        tier: entry.tier,
        priority: entry.priority,
        distanceMetres: entry.distanceMetres,
        fields: ordered,
        schedulable,
        oversize: tooBig,
        bytes,
        oldestPendingMs,
        urgent: schedulable.length > 0 && oldestPendingMs >= resolved.maxDeferMs,
      },
      sent: [],
      bytes: 0,
      reason: null,
      counted: false,
      urgentCounted: false,
    });
  }

  const released: ReleasedActor[] = [];
  for (const [key, state] of statesById) {
    if (interestKeys.has(key)) continue;
    const bytes = state.pending.reduce((sum, field) => sum + field.bytes, 0);
    released.push({ id: state.id, fields: state.pending.length, bytes, reason: 'not-in-interest' });
  }

  const farReserveBytes = Math.ceil(budgetBytes * resolved.farReserveRatio);
  const urgentCapBytes = Math.floor(budgetBytes * resolved.urgentShareRatio);
  const nearCeilingBytes = budgetBytes - farReserveBytes;

  const deferReasons = new Map<string, DeferReason>();
  let bytesPlanned = 0;
  let nearBytesPlanned = 0;
  let midBytesPlanned = 0;
  let farBytesPlanned = 0;
  let reliableBytesPlanned = 0;
  let urgentCount = 0;
  let touchedActors = 0;
  let lastRotationGrant: ActorId | null = null;

  /**
   * Appends fields to an actor's send set. Idempotent per actor: a field that a previous phase
   * already took is never taken twice, and the phase limit applies to the actor's cumulative bytes,
   * so an actor that appears in several phases (urgent + near, near pass 1 + pass 2) can never be
   * billed or emitted twice.
   *
   * `eligible` restricts one phase to a subset of fields (used by the reliable-event first pass).
   */
  const allocate = (
    item: Working,
    limitBytes: number,
    reason: SendReason,
    eligible?: (field: PendingField) => boolean,
  ): void => {
    const candidate = item.candidate;
    if (candidate.schedulable.length === 0) return;
    const key = idKey(candidate.id);
    if (!item.counted && touchedActors >= maxActors) {
      deferReasons.set(key, 'actor-cap');
      return;
    }
    const alreadySent = new Set(item.sent.map((field) => field.field));
    let used = item.bytes;
    let added = 0;
    for (const field of candidate.schedulable) {
      if (alreadySent.has(field.field)) continue;
      if (eligible !== undefined && !eligible(field)) continue;
      if (used + field.bytes > limitBytes) break;
      used += field.bytes;
      item.sent.push(field);
      if (resolved.reliableFields.has(field.field)) reliableBytesPlanned += field.bytes;
      added++;
    }
    if (added === 0) {
      if (item.sent.length === 0) deferReasons.set(key, 'budget-exhausted');
      return;
    }
    const delta = used - item.bytes;
    item.bytes = used;
    if (item.reason === null) item.reason = reason;
    if (item.sent.length < candidate.schedulable.length) deferReasons.set(key, 'budget-exhausted');
    bytesPlanned += delta;
    if (candidate.tier === 'near') nearBytesPlanned += delta;
    else if (candidate.tier === 'mid') midBytesPlanned += delta;
    else farBytesPlanned += delta;
    if (!item.counted) {
      item.counted = true;
      touchedActors++;
    }
    if (candidate.urgent && !item.urgentCounted) {
      item.urgentCounted = true;
      urgentCount++;
    }
  };

  const isComplete = (item: Working): boolean => item.sent.length === item.candidate.schedulable.length;

  const noteRotation = (item: Working, sentBefore: number): void => {
    if (item.sent.length > sentBefore) lastRotationGrant = item.candidate.id;
  };

  // Reliable authoritative events come first: they are ordered first inside each actor and claim
  // budget before any droppable state. If they cannot fit, they stay carried (never dropped) and
  // the next frame's degradation ladder guarantees them another opportunity.
  if (resolved.reliableFields.size > 0) {
    const reliableItems = working
      .filter((item) => item.candidate.schedulable.some((field) => resolved.reliableFields.has(field.field)))
      .sort((a, b) => compareCandidates(a.candidate, b.candidate));
    for (const item of reliableItems) {
      const limit = budgetBytes - bytesPlanned;
      if (limit <= 0) break;
      allocate(item, limit, 'reliable-event', (field) => resolved.reliableFields.has(field.field));
    }
  }

  const urgentBase = working.filter((item) => item.candidate.urgent);
  const urgentRanks = rotationRanks(urgentBase, resolved.roundRobinCursor);
  const urgentItems = [...urgentBase].sort((a, b) => compareRotated(a, b, urgentRanks));
  let urgentUsed = 0;
  for (const item of urgentItems) {
    const limit = Math.min(urgentCapBytes - urgentUsed, budgetBytes - bytesPlanned);
    if (limit <= 0) {
      deferReasons.set(idKey(item.candidate.id), 'urgent-cap');
      continue;
    }
    const before = bytesPlanned;
    const sentBefore = item.sent.length;
    allocate(item, limit, 'urgent-overdue');
    urgentUsed += bytesPlanned - before;
    noteRotation(item, sentBefore);
  }

  const byTier = (tier: VisibleTier, compare: (a: Candidate, b: Candidate) => number): Working[] =>
    working.filter((item) => item.candidate.tier === tier)
      .sort((a, b) => compare(a.candidate, b.candidate));

  const nearItems = byTier('near', compareCandidates);
  // mid and far rotate by pending age, not by a fixed distance/id order: their budget is small
  // enough that a static order lets the first few actors consume every frame and starves the rest
  // for as long as the load lasts. When pending ages tie, the round-robin cursor decides, so equal
  // first-dirty timestamps cannot pin one actor to the front forever.
  const midBase = byTier('mid', compareCandidates);
  const farBase = byTier('far', compareCandidates);
  const midRanks = rotationRanks(midBase, resolved.roundRobinCursor);
  const farRanks = rotationRanks(farBase, resolved.roundRobinCursor);
  const midItems = [...midBase].sort((a, b) => compareRotated(a, b, midRanks));
  const farItems = [...farBase].sort((a, b) => compareRotated(a, b, farRanks));

  let nearUsed = 0;
  for (const item of nearItems) {
    const limit = Math.min(nearCeilingBytes - nearUsed, budgetBytes - bytesPlanned);
    if (limit <= 0) {
      deferReasons.set(idKey(item.candidate.id), 'near-reserve');
      continue;
    }
    const before = bytesPlanned;
    allocate(item, limit, 'near-priority');
    nearUsed += bytesPlanned - before;
  }

  // `mid` must not spend the reserve that exists for `far`, otherwise far starves forever on a
  // tight budget: mid always has pending fields and would consume the whole remainder.
  const midCeilingBytes = Math.max(0, budgetBytes - farReserveBytes);
  for (const item of midItems) {
    if (isComplete(item)) continue;
    const limit = Math.min(midCeilingBytes - bytesPlanned, budgetBytes - bytesPlanned);
    if (limit <= 0) break;
    const sentBefore = item.sent.length;
    allocate(item, limit, 'mid-priority');
    noteRotation(item, sentBefore);
  }
  for (const item of farItems) {
    if (isComplete(item)) continue;
    const limit = budgetBytes - bytesPlanned;
    if (limit <= 0) break;
    const sentBefore = item.sent.length;
    allocate(item, limit, 'far-reserve');
    noteRotation(item, sentBefore);
  }

  // Second pass: the reserve is only spent on mid/far, so anything left over is handed back to near.
  for (const item of nearItems) {
    if (isComplete(item)) continue;
    const limit = budgetBytes - bytesPlanned;
    if (limit <= 0) break;
    allocate(item, limit, 'near-second-pass');
  }

  const sends: PlannedSend[] = working
    .filter((item) => item.sent.length > 0)
    .map((item) => ({
      id: item.candidate.id,
      tier: item.candidate.tier,
      priority: item.candidate.priority,
      fields: [...item.sent],
      bytes: item.bytes,
      reason: item.reason ?? 'near-priority',
      deferredFields: item.candidate.schedulable.length - item.sent.length + item.candidate.oversize.length,
    }));

  const deferred: DeferredActor[] = [];
  const nextStates: ActorSendState[] = [];
  let bytesDeferred = 0;

  for (const item of [...working].sort((a, b) => compareCandidates(a.candidate, b.candidate))) {
    const candidate = item.candidate;
    const key = idKey(candidate.id);
    const sentNames = new Set(item.sent.map((field) => field.field));
    const remaining = candidate.schedulable.filter((field) => !sentNames.has(field.field));
    const remainingBytes = remaining.reduce((sum, field) => sum + field.bytes, 0)
      + candidate.oversize.reduce((sum, field) => sum + field.bytes, 0);
    const carried = [...remaining, ...candidate.oversize].sort((a, b) =>
      a.field < b.field ? -1 : a.field > b.field ? 1 : 0,
    );
    const previousState = statesById.get(key);
    nextStates.push({
      id: candidate.id,
      pending: carried,
      lastSentAtMs: item.sent.length === 0 ? previousState?.lastSentAtMs ?? null : nowMs,
    });
    if (carried.length === 0) continue;
    bytesDeferred += remainingBytes;
    const reason: DeferReason = candidate.oversize.length > 0 && remaining.length === 0
      ? 'oversize-field'
      : deferReasons.get(key) ?? 'budget-exhausted';
    deferred.push({
      id: candidate.id,
      tier: candidate.tier,
      priority: candidate.priority,
      bytes: remainingBytes,
      fields: carried.length,
      oldestPendingMs: candidate.oldestPendingMs,
      reason,
    });
  }

  for (const entry of idle) {
    nextStates.push({ id: entry.id, pending: [], lastSentAtMs: entry.lastSentAtMs });
  }

  nextStates.sort((a, b) => compareIds(a.id, b.id));
  sends.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === 'near' ? -1 : a.tier === 'mid' ? -1 : 1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return compareIds(a.id, b.id);
  });
  deferred.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === 'near' ? -1 : a.tier === 'mid' ? -1 : 1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return compareIds(a.id, b.id);
  });
  oversize.sort((a, b) => {
    const byId = compareIds(a.id, b.id);
    return byId !== 0 ? byId : a.field < b.field ? -1 : a.field > b.field ? 1 : 0;
  });
  released.sort((a, b) => compareIds(a.id, b.id));
  unplanned.sort(compareIds);

  return {
    sends,
    deferred,
    oversize,
    released,
    unplanned,
    nextStates,
    bytesPlanned,
    bytesBudget: budgetBytes,
    budgetUseRatio: bytesPlanned / budgetBytes,
    bytesDeferred,
    nearBytesPlanned,
    midBytesPlanned,
    farBytesPlanned,
    urgentCount,
    farReserveBytes,
    urgentCapBytes,
    dropped: queueBounds?.dropped ?? [],
    queueBounds,
    reliableBytesPlanned,
    reliablePendingBytes,
    nextRotationCursor: lastRotationGrant ?? resolved.roundRobinCursor,
  };
}

/** True when `field` is still unsent for `id` in `plan.nextStates`. */
export function isFieldPending(plan: SendPlan, id: ActorId, field: string): boolean {
  const key = idKey(id);
  for (const state of plan.nextStates) {
    if (idKey(state.id) !== key) continue;
    return state.pending.some((pending) => pending.field === field);
  }
  return false;
}

/** Convenience: has this actor got anything at all still unsent? */
export function hasPending(plan: SendPlan, id: ActorId): boolean {
  const key = idKey(id);
  return plan.nextStates.some((state) => idKey(state.id) === key && state.pending.length > 0);
}

export interface ComposedDirty {
  /** Fields to hand to {@link planSnapshotSends} as this frame's authoritative values. */
  readonly dirty: FieldValues;
  /**
   * Carried fields the client already holds correctly. Drop them before planning, alongside
   * {@link obsolete}: the planner merges the previous pending set back in, so a synced field left
   * in the carry would keep its stale value and be re-sent for nothing.
   */
  readonly synced: readonly string[];
  /** Carried fields that no longer exist in the authoritative snapshot; drop them before planning. */
  readonly obsolete: readonly string[];
}

/**
 * Bridges de-duplication and the planner for one actor.
 *
 * `dedupeSnapshot` compares the *client's* state with the authoritative snapshot, so a field that
 * the client already holds correctly is suppressed. If the planner still carries that field as
 * pending (because it was deferred in an earlier frame), the carried value is older than the truth
 * and must not be emitted. This helper makes that impossible:
 *
 *   - every field de-duplication wants to send is taken from the authoritative snapshot;
 *   - a carried field the authoritative value still differs from is refreshed to that value;
 *   - a carried field the client already holds is reported as `synced`, and a carried field that
 *     disappeared from the authoritative snapshot as `obsolete`. The host must drop both before
 *     planning: the planner merges the previous pending set back in, so anything left in the carry
 *     would keep its stale value and be re-sent for nothing.
 */
export function composeDirtyFields(
  authoritative: FieldValues,
  dedupe: DedupeResult,
  pending: readonly PendingField[],
): ComposedDirty {
  if (!isPlainObject(authoritative)) {
    throw new NetScheduleError('invalid-snapshot', `authoritative must be a plain object, received ${describe(authoritative)}`);
  }
  if (!isPlainObject(dedupe) || !Array.isArray(dedupe.send)) {
    throw new NetScheduleError('invalid-state', 'dedupe must be a DedupeResult');
  }
  if (!Array.isArray(pending)) {
    throw new NetScheduleError('invalid-state', 'pending must be an array');
  }
  const dirty: Record<string, unknown> = {};
  for (const sent of dedupe.send) {
    const field = requireFieldName(sent.field, 'invalid-state', 'dedupe.send[].field');
    if (hasOwn(authoritative, field)) dirty[field] = authoritative[field];
  }
  // A carried field is only worth re-sending when the authoritative value still differs from what
  // the client holds; `changedFields` is exactly that set. Re-sending a field the client already
  // has wastes bandwidth, and leaving it queued forever leaks the carry.
  const changed = new Set<string>();
  for (const field of dedupe.changedFields) {
    changed.add(requireFieldName(field, 'invalid-state', 'dedupe.changedFields[]'));
  }
  const synced: string[] = [];
  const obsolete: string[] = [];
  for (const field of pending) {
    const name = requireFieldName(field.field, 'invalid-state', 'pending[].field');
    if (!hasOwn(authoritative, name)) {
      obsolete.push(name);
      continue;
    }
    if (changed.has(name)) dirty[name] = authoritative[name];
    // The client already holds this value, so the carry must be dropped rather than refreshed:
    // the planner merges the previous pending set back in and would otherwise resend it.
    else synced.push(name);
  }
  return { dirty, synced: [...new Set(synced)].sort(), obsolete: [...new Set(obsolete)].sort() };
}

export type ObsoleteFields =
  | ReadonlyMap<ActorId, readonly string[]>
  | Readonly<Record<string, readonly string[]>>;

/**
 * Removes carried fields that no longer exist in the authoritative snapshot. Without this a removed
 * field would keep being re-sent from the carry forever.
 */
export function prunePendingFields(
  states: readonly ActorSendState[],
  obsolete: ObsoleteFields,
): ActorSendState[] {
  if (!Array.isArray(states)) {
    throw new NetScheduleError('invalid-state', `states must be an array, received ${describe(states)}`);
  }
  const lookup = (id: ActorId): readonly string[] => {
    if (obsolete instanceof Map) return obsolete.get(id) ?? [];
    if (!isPlainObject(obsolete)) {
      throw new NetScheduleError('invalid-state', `obsolete must be a Map or a plain object, received ${describe(obsolete)}`);
    }
    return obsolete[idKey(id)] ?? obsolete[String(id)] ?? [];
  };
  return states.map((state: ActorSendState) => {
    const drop = new Set(lookup(state.id));
    if (drop.size === 0) return state;
    return { ...state, pending: state.pending.filter((field: PendingField) => !drop.has(field.field)) };
  });
}
