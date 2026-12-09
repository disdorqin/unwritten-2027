/**
 * Q2 network scheduling — global pending-queue bounds.
 *
 * `planSnapshotSends` already bounds the carry per actor (`maxPendingFieldsPerActor`). This module
 * adds the two *global* bounds a host needs to keep its queue finite no matter how many actors are
 * in interest:
 *
 *   - `maxTotalPendingBytes`  — total pending bytes (reliable + droppable) the queue may carry;
 *   - `maxTotalPendingActors` — actors that may carry *droppable* pending state.
 *
 * Classification is explicit, never inferred:
 *
 *   - **reliable authoritative events** (activity state, door open/close, pickups, quests, ...) are
 *     named by the host through `reliableFields`. They are *never* rejected, never dropped and not
 *     counted against the actor bound. They are charged against the byte bound first, so droppable
 *     state is reduced first. If reliable bytes alone exceed `maxTotalPendingBytes` (or reliable
 *     actors exceed the actor bound) the bound is reported as exceeded (`reliableOverflowBytes`,
 *     `boundExceeded: true`) instead of losing an authoritative event.
 *   - **droppable continuous state** (pose, yaw deltas, ...) is what the bounds actually cap. When a
 *     bound is hit it is dropped from the carried queue and every dropped field is reported with an
 *     auditable reason. Dropping is safe because continuous state is re-dirtied by the authoritative
 *     snapshot on the next tick; the host still sees exactly what it did not send.
 *
 * The function is pure and deterministic: higher `priority` wins, then oldest first-dirty time, then
 * the canonical actor id / field name order.
 */

import {
  NetScheduleError,
  assertActorId,
  compareIds,
  describe,
  idKey,
  isPlainObject,
  requireFieldName,
  requireFinite,
  requireInteger,
  requireNonNegative,
  requirePositive,
  type ActorId,
} from './net-schedule-core';
import type { PendingField } from './net-send-plan';

export type QueueBoundDropReason = 'queue-byte-limit' | 'queue-actor-limit';

export interface QueueBoundsLimits {
  /** At least one of the two bounds is required. */
  readonly maxTotalPendingBytes?: number;
  readonly maxTotalPendingActors?: number;
  /** Field names carrying reliable authoritative events. Never dropped. */
  readonly reliableFields?: readonly string[];
  /** Higher value = keep this droppable field first. Unknown fields default to 0. */
  readonly fieldPriority?: Readonly<Record<string, number>>;
}

export interface QueuePendingActor {
  readonly id: ActorId;
  readonly pending: readonly PendingField[];
  /** Keep priority for the actor's droppable state; higher wins. Default 0. */
  readonly priority?: number;
}

export interface QueueAdmittedActor {
  readonly id: ActorId;
  readonly pending: readonly PendingField[];
}

export interface DroppedPendingField {
  readonly id: ActorId;
  readonly field: string;
  readonly bytes: number;
  readonly reason: QueueBoundDropReason;
}

export interface QueueBoundDecision {
  /** Every input actor, with reliable fields plus the droppable fields that survived the bound. */
  readonly admitted: readonly QueueAdmittedActor[];
  /** Droppable fields removed from the carry. Reliable fields never appear here. */
  readonly dropped: readonly DroppedPendingField[];
  readonly droppedByReason: Readonly<Record<QueueBoundDropReason, number>>;
  readonly droppedBytesByReason: Readonly<Record<QueueBoundDropReason, number>>;
  /** Actors whose droppable state was entirely rejected by the actor bound. */
  readonly rejectedActors: readonly ActorId[];
  readonly limits: {
    /** Unconfigured bounds are reported as `Number.POSITIVE_INFINITY`. */
    readonly maxTotalPendingBytes: number;
    readonly maxTotalPendingActors: number;
  };
  readonly reliableBytes: number;
  readonly droppableBytesBefore: number;
  readonly droppableBytesAfter: number;
  readonly pendingBytesBefore: number;
  readonly pendingBytesAfter: number;
  readonly pendingActorsBefore: number;
  readonly pendingActorsAfter: number;
  /** Total pending bytes (reliable + droppable) exceeded `maxTotalPendingBytes`. */
  readonly overByteLimit: boolean;
  /** More actors had droppable state than `maxTotalPendingActors`. */
  readonly overActorLimit: boolean;
  /** True when either bound rejected something. */
  readonly boundExceeded: boolean;
  /** Bytes still queued above the byte bound only because reliable events are never rejected. */
  readonly reliableOverflowBytes: number;
}

interface ValidatedActor {
  readonly id: ActorId;
  readonly key: string;
  readonly priority: number;
  readonly reliable: readonly PendingField[];
  readonly droppable: readonly PendingField[];
  readonly oldestDroppableAtMs: number;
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

function validateOptions(options: unknown): {
  maxTotalPendingBytes: number;
  maxTotalPendingActors: number;
  reliableFields: ReadonlySet<string>;
  fieldPriority: Readonly<Record<string, number>>;
} {
  if (!isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const hasBytes = options.maxTotalPendingBytes !== undefined;
  const hasActors = options.maxTotalPendingActors !== undefined;
  if (!hasBytes && !hasActors) {
    throw new NetScheduleError(
      'invalid-option',
      'at least one of maxTotalPendingBytes / maxTotalPendingActors is required',
    );
  }
  const maxTotalPendingBytes = hasBytes
    ? requirePositive(options.maxTotalPendingBytes, 'invalid-option', 'maxTotalPendingBytes')
    : Number.POSITIVE_INFINITY;
  const maxTotalPendingActors = hasActors
    ? requireInteger(options.maxTotalPendingActors, 'invalid-option', 'maxTotalPendingActors')
    : Number.POSITIVE_INFINITY;
  if (hasActors && maxTotalPendingActors < 1) {
    throw new NetScheduleError(
      'invalid-option',
      `maxTotalPendingActors must be >= 1, received ${maxTotalPendingActors}`,
    );
  }
  const reliableFields = new Set<string>();
  if (options.reliableFields !== undefined) {
    if (!Array.isArray(options.reliableFields)) {
      throw new NetScheduleError('invalid-option', 'reliableFields must be an array');
    }
    for (const field of options.reliableFields) {
      reliableFields.add(requireFieldName(field, 'invalid-option', 'reliableFields entry'));
    }
  }
  const fieldPriority: Record<string, number> = {};
  if (options.fieldPriority !== undefined) {
    if (!isPlainObject(options.fieldPriority)) {
      throw new NetScheduleError('invalid-option', 'fieldPriority must be a plain object');
    }
    for (const [field, value] of Object.entries(options.fieldPriority)) {
      requireFieldName(field, 'invalid-option', 'fieldPriority key');
      fieldPriority[field] = requireFinite(value, 'invalid-option', `fieldPriority.${field}`);
    }
  }
  return { maxTotalPendingBytes, maxTotalPendingActors, reliableFields, fieldPriority };
}

function compareKeepOrder(a: ValidatedActor, b: ValidatedActor): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.oldestDroppableAtMs !== b.oldestDroppableAtMs) return a.oldestDroppableAtMs - b.oldestDroppableAtMs;
  return compareIds(a.id, b.id);
}

/**
 * Caps the global pending queue and reports every rejection. Reliable fields may push the byte
 * total above the bound; that overflow is reported, never silently dropped.
 *
 * Throws {@link NetScheduleError} for malformed options, malformed pending fields, duplicate field
 * names inside one actor, duplicate actor ids and an empty actor list. Runtime over-limit conditions
 * are *decisions*, never exceptions.
 */
export function enforceQueueBounds(
  actors: readonly QueuePendingActor[],
  options: QueueBoundsLimits,
): QueueBoundDecision {
  if (!Array.isArray(actors)) {
    throw new NetScheduleError('invalid-state', `actors must be an array, received ${describe(actors)}`);
  }
  if (actors.length === 0) {
    throw new NetScheduleError('empty-actors', 'actors must contain at least one actor');
  }
  const resolved = validateOptions(options);

  const keys = new Set<string>();
  const validated: ValidatedActor[] = [];
  for (const [index, actor] of actors.entries()) {
    if (!isPlainObject(actor)) {
      throw new NetScheduleError('invalid-state', `actors[${index}] must be an object, received ${describe(actor)}`);
    }
    const id = assertActorId(actor.id, 'invalid-actor-id', `actors[${index}].id`);
    const key = idKey(id);
    if (keys.has(key)) {
      throw new NetScheduleError('duplicate-actor-id', `actor id ${describe(id)} appears more than once`);
    }
    keys.add(key);
    if (!Array.isArray(actor.pending)) {
      throw new NetScheduleError('invalid-state', `actors[${index}].pending must be an array`);
    }
    const priority = actor.priority === undefined
      ? 0
      : requireFinite(actor.priority, 'invalid-state', `actors[${index}].priority`);
    const pending = actor.pending.map((field, fieldIndex) =>
      validatePendingField(field, `actors[${index}].pending[${fieldIndex}]`));
    const fieldNames = new Set<string>();
    for (const field of pending) {
      if (fieldNames.has(field.field)) {
        throw new NetScheduleError(
          'invalid-state',
          `actors[${index}] carries field ${describe(field.field)} more than once`,
        );
      }
      fieldNames.add(field.field);
    }
    const reliable: PendingField[] = [];
    const droppable: PendingField[] = [];
    for (const field of pending) {
      if (resolved.reliableFields.has(field.field)) reliable.push(field);
      else droppable.push(field);
    }
    let oldestDroppableAtMs = Number.POSITIVE_INFINITY;
    for (const field of droppable) {
      if (field.firstDirtyAtMs < oldestDroppableAtMs) oldestDroppableAtMs = field.firstDirtyAtMs;
    }
    validated.push({
      id,
      key,
      priority,
      reliable,
      droppable: [...droppable].sort((a, b) => {
        const pa = resolved.fieldPriority[a.field] ?? 0;
        const pb = resolved.fieldPriority[b.field] ?? 0;
        if (pa !== pb) return pb - pa;
        if (a.firstDirtyAtMs !== b.firstDirtyAtMs) return a.firstDirtyAtMs - b.firstDirtyAtMs;
        return a.field < b.field ? -1 : a.field > b.field ? 1 : 0;
      }),
      oldestDroppableAtMs,
    });
  }

  const reliableBytes = validated.reduce(
    (sum, actor) => sum + actor.reliable.reduce((fieldSum, field) => fieldSum + field.bytes, 0),
    0,
  );
  const droppableBytesBefore = validated.reduce(
    (sum, actor) => sum + actor.droppable.reduce((fieldSum, field) => fieldSum + field.bytes, 0),
    0,
  );
  const pendingBytesBefore = reliableBytes + droppableBytesBefore;
  const pendingActorsBefore = validated.filter((actor) => actor.reliable.length + actor.droppable.length > 0).length;

  const droppableActors = validated.filter((actor) => actor.droppable.length > 0);
  const orderedActors = [...droppableActors].sort(compareKeepOrder);
  const admittedActorKeys = new Set<string>();
  for (const actor of orderedActors) {
    if (admittedActorKeys.size >= resolved.maxTotalPendingActors) break;
    admittedActorKeys.add(actor.key);
  }

  const dropped: DroppedPendingField[] = [];
  const droppedByReason: Record<QueueBoundDropReason, number> = { 'queue-byte-limit': 0, 'queue-actor-limit': 0 };
  const droppedBytesByReason: Record<QueueBoundDropReason, number> = { 'queue-byte-limit': 0, 'queue-actor-limit': 0 };
  const rejectedActors: ActorId[] = [];
  const keptByKey = new Map<string, Set<string>>();
  // Reliable events are charged against the byte bound first: only the remainder is available for
  // droppable state. If reliable alone exceeds the bound, the droppable budget is zero and the
  // excess is reported as reliable overflow.
  const droppableByteBudget = Number.isFinite(resolved.maxTotalPendingBytes)
    ? Math.max(0, resolved.maxTotalPendingBytes - reliableBytes)
    : Number.POSITIVE_INFINITY;
  let remainingBytes = droppableByteBudget;

  const drop = (actor: ValidatedActor, field: PendingField, reason: QueueBoundDropReason): void => {
    dropped.push({ id: actor.id, field: field.field, bytes: field.bytes, reason });
    droppedByReason[reason]++;
    droppedBytesByReason[reason] += field.bytes;
  };

  for (const actor of validated) {
    if (actor.droppable.length === 0) {
      keptByKey.set(actor.key, new Set());
      continue;
    }
    const keep = new Set<string>();
    keptByKey.set(actor.key, keep);
    if (!admittedActorKeys.has(actor.key)) {
      for (const field of actor.droppable) drop(actor, field, 'queue-actor-limit');
      rejectedActors.push(actor.id);
      continue;
    }
    for (const field of actor.droppable) {
      if (field.bytes <= remainingBytes) {
        keep.add(field.field);
        remainingBytes -= field.bytes;
      } else {
        drop(actor, field, 'queue-byte-limit');
      }
    }
  }

  if (dropped.some((entry) => resolved.reliableFields.has(entry.field))) {
    throw new NetScheduleError('invalid-state', 'internal invariant violated: reliable field was dropped');
  }

  const admitted: QueueAdmittedActor[] = validated
    .map((actor) => {
      const keep = keptByKey.get(actor.key) ?? new Set<string>();
      const pending = [...actor.reliable, ...actor.droppable.filter((field) => keep.has(field.field))]
        .sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : 0));
      return { id: actor.id, pending };
    })
    .sort((a, b) => compareIds(a.id, b.id));

  const droppableBytesAfter = droppableBytesBefore
    - droppedBytesByReason['queue-byte-limit']
    - droppedBytesByReason['queue-actor-limit'];
  const pendingBytesAfter = reliableBytes + droppableBytesAfter;
  const pendingActorsAfter = admitted.filter((actor) => actor.pending.length > 0).length;
  const overByteLimit = pendingBytesBefore > resolved.maxTotalPendingBytes;
  const overActorLimit = droppableActors.length > resolved.maxTotalPendingActors;
  const reliableOverflowBytes = Number.isFinite(resolved.maxTotalPendingBytes)
    ? Math.max(0, pendingBytesAfter - resolved.maxTotalPendingBytes)
    : 0;

  dropped.sort((a, b) => {
    const byId = compareIds(a.id, b.id);
    return byId !== 0 ? byId : a.field < b.field ? -1 : a.field > b.field ? 1 : 0;
  });
  rejectedActors.sort(compareIds);

  return {
    admitted,
    dropped,
    droppedByReason,
    droppedBytesByReason,
    rejectedActors,
    limits: {
      maxTotalPendingBytes: resolved.maxTotalPendingBytes,
      maxTotalPendingActors: resolved.maxTotalPendingActors,
    },
    reliableBytes,
    droppableBytesBefore,
    droppableBytesAfter,
    pendingBytesBefore,
    pendingBytesAfter,
    pendingActorsBefore,
    pendingActorsAfter,
    overByteLimit,
    overActorLimit,
    boundExceeded: overByteLimit || overActorLimit,
    reliableOverflowBytes,
  };
}
