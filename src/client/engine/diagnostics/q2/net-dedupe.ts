/**
 * Q2 network scheduling — snapshot de-duplication.
 *
 * Hard guarantee: a field is only ever suppressed when it is provably unchanged, or when the host
 * explicitly declared a numeric tolerance for that field *and* opted into tolerance suppression.
 * Everything else is emitted, including:
 *   - fields that are new in `next`;
 *   - fields that disappeared from `next` (reported as `removals`, so the client can drop them
 *     instead of keeping a stale value);
 *   - fields whose values differ in any way the comparator cannot prove equal.
 *
 * `lossless` is recomputed on every call from the emitted decisions, so a caller can assert it in
 * production instead of trusting the implementation.
 */

import {
  NetScheduleError,
  assertActorId,
  compareIds,
  describe,
  hasOwn,
  idKey,
  isPlainObject,
  requireFieldName,
  requireFinite,
  requireFunction,
  requireNonNegative,
  requirePositive,
  valuesEqual,
  withinTolerance,
  type ActorId,
} from './net-schedule-core';

export type SnapshotFields = Readonly<Record<string, unknown>>;

export interface DedupeOptions {
  /** Injected port: encoded size of one field. Must return a finite number >= 0. */
  readonly estimateBytes: (field: string, value: unknown) => number;
  /** Fields that are always re-sent even when unchanged (identity, revision, seq, ...). */
  readonly alwaysSend?: readonly string[];
  /** Per-field numeric tolerance. Only used when `allowToleranceSuppression` is true. */
  readonly numericTolerance?: Readonly<Record<string, number>>;
  /** Default false: any difference at all is transmitted. */
  readonly allowToleranceSuppression?: boolean;
  /** Periodic re-send of unchanged fields. Requires `nowMs` and `previousSentAtMs`. */
  readonly resendAfterMs?: number;
  readonly previousSentAtMs?: Readonly<Record<string, number>>;
  readonly nowMs?: number;
}

export type DedupeSendReason =
  | 'new-field'
  | 'changed'
  | 'always-send'
  | 'heartbeat'
  | 'tolerance-suppression-disabled';

export type DedupeSuppressReason = 'unchanged' | 'within-tolerance';

export interface SentField {
  readonly field: string;
  readonly bytes: number;
  readonly reason: DedupeSendReason;
}

export interface SuppressedField {
  readonly field: string;
  readonly bytes: number;
  readonly reason: DedupeSuppressReason;
  /** True when the authoritative value did change but was suppressed by a declared tolerance. */
  readonly changed: boolean;
}

export interface RemovalField {
  readonly field: string;
  readonly bytes: number;
}

export interface DedupeResult {
  readonly send: readonly SentField[];
  readonly suppressed: readonly SuppressedField[];
  readonly removals: readonly RemovalField[];
  readonly bytesSent: number;
  readonly bytesSuppressed: number;
  /** Every field whose authoritative value differs from `previous`, suppression aside. */
  readonly changedFields: readonly string[];
  /** Subset of `changedFields` that was suppressed — always empty unless tolerance is enabled. */
  readonly suppressedChangedFields: readonly string[];
  readonly lossless: boolean;
}

export interface DedupeActorResult extends DedupeResult {
  readonly id: ActorId;
}

export interface DedupeBatchResult {
  readonly actors: readonly DedupeActorResult[];
  readonly bytesSent: number;
  readonly bytesSuppressed: number;
  readonly sentFields: number;
  readonly suppressedFields: number;
  readonly removals: number;
  readonly toleranceSuppressed: number;
  readonly lossless: boolean;
  /** bytesSuppressed / (bytesSent + bytesSuppressed); 0 when there is nothing to send at all. */
  readonly suppressionRatio: number;
}

function validateSnapshot(value: unknown, label: string): SnapshotFields {
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-snapshot', `${label} must be a plain object, received ${describe(value)}`);
  }
  return value;
}

function validateOptions(options: DedupeOptions): {
  estimateBytes: (field: string, value: unknown) => number;
  alwaysSend: ReadonlySet<string>;
  numericTolerance: Readonly<Record<string, number>>;
  allowToleranceSuppression: boolean;
  resendAfterMs: number | null;
  previousSentAtMs: Readonly<Record<string, number>>;
  nowMs: number | null;
} {
  if (!isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const estimateBytes = requireFunction<(field: string, value: unknown) => number>(
    options.estimateBytes,
    'invalid-option',
    'options.estimateBytes',
  );
  const alwaysSend = new Set<string>();
  if (options.alwaysSend !== undefined) {
    if (!Array.isArray(options.alwaysSend)) {
      throw new NetScheduleError('invalid-option', 'alwaysSend must be an array');
    }
    for (const field of options.alwaysSend) alwaysSend.add(requireFieldName(field, 'invalid-option', 'alwaysSend entry'));
  }
  const numericTolerance: Record<string, number> = {};
  if (options.numericTolerance !== undefined) {
    if (!isPlainObject(options.numericTolerance)) {
      throw new NetScheduleError('invalid-option', 'numericTolerance must be a plain object');
    }
    for (const [field, tolerance] of Object.entries(options.numericTolerance)) {
      requireFieldName(field, 'invalid-option', 'numericTolerance key');
      numericTolerance[field] = requireNonNegative(tolerance, 'invalid-option', `numericTolerance.${field}`);
    }
  }
  const allowToleranceSuppression = options.allowToleranceSuppression ?? false;
  if (typeof allowToleranceSuppression !== 'boolean') {
    throw new NetScheduleError('invalid-option', 'allowToleranceSuppression must be a boolean');
  }
  let resendAfterMs: number | null = null;
  let nowMs: number | null = null;
  const previousSentAtMs: Record<string, number> = {};
  if (options.resendAfterMs !== undefined) {
    resendAfterMs = requirePositive(options.resendAfterMs, 'invalid-option', 'resendAfterMs');
    nowMs = requireNonNegative(options.nowMs, 'invalid-option', 'nowMs (required with resendAfterMs)');
    if (!isPlainObject(options.previousSentAtMs)) {
      throw new NetScheduleError('invalid-option', 'previousSentAtMs (required with resendAfterMs) must be a plain object');
    }
    for (const [field, at] of Object.entries(options.previousSentAtMs)) {
      requireFieldName(field, 'invalid-option', 'previousSentAtMs key');
      previousSentAtMs[field] = requireNonNegative(at, 'invalid-option', `previousSentAtMs.${field}`);
    }
  }
  return { estimateBytes, alwaysSend, numericTolerance, allowToleranceSuppression, resendAfterMs, previousSentAtMs, nowMs };
}

function estimate(
  estimateBytes: (field: string, value: unknown) => number,
  field: string,
  value: unknown,
): number {
  const bytes = estimateBytes(field, value);
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    throw new NetScheduleError(
      'invalid-estimate',
      `estimateBytes(${field}) must return a finite number >= 0, received ${describe(bytes)}`,
    );
  }
  return bytes;
}

/**
 * Suppresses fields of `next` that are provably identical to `previous`.
 *
 * Both arguments are one actor's field maps. Throws {@link NetScheduleError} for non-object
 * snapshots, an entirely empty pair, non-finite estimates and malformed options.
 */
export function dedupeSnapshot(
  previous: SnapshotFields,
  next: SnapshotFields,
  options: DedupeOptions,
): DedupeResult {
  const previousFields = validateSnapshot(previous, 'previous');
  const nextFields = validateSnapshot(next, 'next');
  const previousNames = Object.keys(previousFields).sort();
  const nextNames = Object.keys(nextFields).sort();
  if (previousNames.length === 0 && nextNames.length === 0) {
    throw new NetScheduleError('empty-snapshot', 'previous and next are both empty; nothing to schedule');
  }
  const resolved = validateOptions(options);

  const send: SentField[] = [];
  const suppressed: SuppressedField[] = [];
  const removals: RemovalField[] = [];
  const changedFields: string[] = [];
  const suppressedChangedFields: string[] = [];
  let bytesSent = 0;
  let bytesSuppressed = 0;

  for (const field of nextNames) {
    const value = nextFields[field];
    const bytes = estimate(resolved.estimateBytes, field, value);
    const existed = hasOwn(previousFields, field);
    if (!existed) {
      send.push({ field, bytes, reason: 'new-field' });
      bytesSent += bytes;
      continue;
    }
    const equal = valuesEqual(previousFields[field], value);
    if (!equal) changedFields.push(field);
    if (resolved.alwaysSend.has(field)) {
      send.push({ field, bytes, reason: 'always-send' });
      bytesSent += bytes;
      continue;
    }
    if (equal) {
      const sentAt = resolved.previousSentAtMs[field];
      if (
        resolved.resendAfterMs !== null
        && resolved.nowMs !== null
        && sentAt !== undefined
        && resolved.nowMs - sentAt >= resolved.resendAfterMs
      ) {
        send.push({ field, bytes, reason: 'heartbeat' });
        bytesSent += bytes;
        continue;
      }
      suppressed.push({ field, bytes, reason: 'unchanged', changed: false });
      bytesSuppressed += bytes;
      continue;
    }
    const tolerance = resolved.numericTolerance[field];
    if (tolerance !== undefined && withinTolerance(previousFields[field], value, tolerance)) {
      if (resolved.allowToleranceSuppression) {
        suppressed.push({ field, bytes, reason: 'within-tolerance', changed: true });
        suppressedChangedFields.push(field);
        bytesSuppressed += bytes;
        continue;
      }
      send.push({ field, bytes, reason: 'tolerance-suppression-disabled' });
      bytesSent += bytes;
      continue;
    }
    send.push({ field, bytes, reason: 'changed' });
    bytesSent += bytes;
  }

  for (const field of previousNames) {
    if (hasOwn(nextFields, field)) continue;
    const bytes = estimate(resolved.estimateBytes, field, undefined);
    removals.push({ field, bytes });
    bytesSent += bytes;
  }

  const lossless = suppressed.every(
    (entry) => !entry.changed || (entry.reason === 'within-tolerance' && resolved.allowToleranceSuppression),
  );

  return {
    send,
    suppressed,
    removals,
    bytesSent,
    bytesSuppressed,
    changedFields,
    suppressedChangedFields,
    lossless,
  };
}

export type SnapshotMap =
  | ReadonlyMap<ActorId, SnapshotFields>
  | Readonly<Record<string, SnapshotFields>>;

/**
 * Plain-object maps are keyed by `String(id)`. Canonical non-negative integer keys are coerced back
 * to numbers so that hosts using numeric presence ids get numeric ids in the result.
 */
function idFromRecordKey(key: string, label: string): ActorId {
  if (/^(0|[1-9]\d{0,14})$/.test(key)) {
    const numeric = Number(key);
    if (Number.isSafeInteger(numeric)) return numeric;
  }
  return assertActorId(key, 'invalid-actor-id', `${label} key`);
}

function normalizeSnapshotMap(value: SnapshotMap, label: string): Map<string, { id: ActorId; fields: SnapshotFields }> {
  const result = new Map<string, { id: ActorId; fields: SnapshotFields }>();
  if (value instanceof Map) {
    for (const [id, fields] of value) {
      const checked = assertActorId(id, 'invalid-actor-id', `${label} key`);
      result.set(idKey(checked), { id: checked, fields: validateSnapshot(fields, `${label}[${idKey(checked)}]`) });
    }
    return result;
  }
  if (!isPlainObject(value)) {
    throw new NetScheduleError('invalid-snapshot', `${label} must be a Map or a plain object, received ${describe(value)}`);
  }
  for (const key of Object.keys(value).sort()) {
    const id = idFromRecordKey(key, label);
    result.set(idKey(id), { id, fields: validateSnapshot(value[key], `${label}[${key}]`) });
  }
  return result;
}

/**
 * Per-actor de-duplication with aggregate statistics. Actors present in `previous` but missing from
 * `next` are reported as fully removed (every field becomes a removal) rather than ignored.
 */
export function dedupeActorSnapshots(
  previous: SnapshotMap,
  next: SnapshotMap,
  options: DedupeOptions,
): DedupeBatchResult {
  const previousMap = normalizeSnapshotMap(previous, 'previous');
  const nextMap = normalizeSnapshotMap(next, 'next');
  if (previousMap.size === 0 && nextMap.size === 0) {
    throw new NetScheduleError('empty-snapshot', 'previous and next actor maps are both empty');
  }
  const actors: DedupeActorResult[] = [];
  const keys = new Set<string>([...previousMap.keys(), ...nextMap.keys()]);
  for (const key of [...keys].sort()) {
    const previousActor = previousMap.get(key);
    const nextActor = nextMap.get(key);
    const id = nextActor?.id ?? previousActor!.id;
    const result = dedupeSnapshot(previousActor?.fields ?? {}, nextActor?.fields ?? {}, options);
    actors.push({ id, ...result });
  }
  actors.sort((a, b) => compareIds(a.id, b.id));

  const bytesSent = actors.reduce((sum, actor) => sum + actor.bytesSent, 0);
  const bytesSuppressed = actors.reduce((sum, actor) => sum + actor.bytesSuppressed, 0);
  const total = bytesSent + bytesSuppressed;
  return {
    actors,
    bytesSent,
    bytesSuppressed,
    sentFields: actors.reduce((sum, actor) => sum + actor.send.length, 0),
    suppressedFields: actors.reduce((sum, actor) => sum + actor.suppressed.length, 0),
    removals: actors.reduce((sum, actor) => sum + actor.removals.length, 0),
    toleranceSuppressed: actors.reduce((sum, actor) => sum + actor.suppressedChangedFields.length, 0),
    lossless: actors.every((actor) => actor.lossless),
    suppressionRatio: total === 0 ? 0 : bytesSuppressed / total,
  };
}

/** Applies a de-duplication result to a snapshot, for callers that want the reduced payload. */
export function applyDedupe(next: SnapshotFields, result: DedupeResult): Record<string, unknown> {
  const fields = validateSnapshot(next, 'next');
  const keep = new Set(result.send.map((entry) => entry.field));
  const output: Record<string, unknown> = {};
  for (const field of Object.keys(fields).sort()) {
    if (keep.has(field)) output[field] = fields[field];
  }
  return output;
}

/** Throws when a de-duplication result violates the lossless contract. Intended for assertions. */
export function assertLossless(result: DedupeResult, options: DedupeOptions): void {
  if (!result.lossless) {
    throw new NetScheduleError('invalid-snapshot', `dedupe suppressed changed fields: ${result.suppressedChangedFields.join(', ')}`);
  }
  const toleranceEnabled = options.allowToleranceSuppression === true;
  if (!toleranceEnabled && result.suppressedChangedFields.length > 0) {
    throw new NetScheduleError(
      'invalid-snapshot',
      `tolerance suppression is disabled but changed fields were suppressed: ${result.suppressedChangedFields.join(', ')}`,
    );
  }
  if (typeof options.estimateBytes !== 'function') {
    throw new NetScheduleError('invalid-option', 'options.estimateBytes must be a function');
  }
  const declared = options.numericTolerance ?? {};
  for (const field of result.suppressedChangedFields) {
    if (!hasOwn(declared, field)) {
      throw new NetScheduleError('invalid-snapshot', `field ${field} was tolerance-suppressed without a declared tolerance`);
    }
    requireFinite(declared[field], 'invalid-option', `numericTolerance.${field}`);
  }
}
