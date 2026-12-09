/**
 * Q2 network scheduling — shared primitives.
 *
 * Pure, side-effect free, no I/O, no protocol knowledge. Every public entry point of the
 * net-schedule family validates its input and throws {@link NetScheduleError} with a stable
 * `code` instead of silently accepting garbage (NaN, negatives, empty collections).
 *
 * These modules only ever return *scheduling decisions / recommendations*. They never touch the
 * wire format, the authoritative state, the save format or the permission semantics.
 */

/** Actor / peer identifier. Presence uses uint16 ids; string keys are accepted for other hosts. */
export type ActorId = number | string;

export type NetScheduleErrorCode =
  | 'invalid-actor-id'
  | 'duplicate-actor-id'
  | 'invalid-observer'
  | 'invalid-actor'
  | 'invalid-option'
  | 'invalid-budget'
  | 'invalid-state'
  | 'invalid-sample'
  | 'invalid-snapshot'
  | 'invalid-queue-stats'
  | 'invalid-estimate'
  | 'empty-actors'
  | 'empty-interest'
  | 'empty-samples'
  | 'empty-snapshot'
  | 'empty-channels'
  | 'pending-overflow';

/** Typed rejection. Callers may branch on `code`; nothing is ever dropped silently. */
export class NetScheduleError extends Error {
  readonly code: NetScheduleErrorCode;

  constructor(code: NetScheduleErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = 'NetScheduleError';
    this.code = code;
  }
}

export function isNetScheduleError(value: unknown): value is NetScheduleError {
  return value instanceof NetScheduleError;
}

export function requireFinite(value: unknown, code: NetScheduleErrorCode, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new NetScheduleError(code, `${label} must be a finite number, received ${describe(value)}`);
  }
  return value;
}

export function requirePositive(value: unknown, code: NetScheduleErrorCode, label: string): number {
  const finite = requireFinite(value, code, label);
  if (finite <= 0) throw new NetScheduleError(code, `${label} must be > 0, received ${finite}`);
  return finite;
}

export function requireNonNegative(value: unknown, code: NetScheduleErrorCode, label: string): number {
  const finite = requireFinite(value, code, label);
  if (finite < 0) throw new NetScheduleError(code, `${label} must be >= 0, received ${finite}`);
  return finite;
}

export function requireInteger(value: unknown, code: NetScheduleErrorCode, label: string): number {
  const finite = requireFinite(value, code, label);
  if (!Number.isInteger(finite)) throw new NetScheduleError(code, `${label} must be an integer, received ${finite}`);
  return finite;
}

export function requireFunction<T extends (...args: never[]) => unknown>(
  value: unknown,
  code: NetScheduleErrorCode,
  label: string,
): T {
  if (typeof value !== 'function') {
    throw new NetScheduleError(code, `${label} must be a function, received ${describe(value)}`);
  }
  return value as T;
}

export function requireFieldName(value: unknown, code: NetScheduleErrorCode, label: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) {
    throw new NetScheduleError(code, `${label} must be a non-empty string of at most 128 chars, received ${describe(value)}`);
  }
  return value;
}

export function assertActorId(value: unknown, code: NetScheduleErrorCode, label: string): ActorId {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) {
      throw new NetScheduleError(code, `${label} must be a non-negative integer id, received ${describe(value)}`);
    }
    return value;
  }
  if (typeof value === 'string') {
    if (value.length === 0 || value.length > 128) {
      throw new NetScheduleError(code, `${label} must be a non-empty string id of at most 128 chars`);
    }
    return value;
  }
  throw new NetScheduleError(code, `${label} must be a number or string id, received ${describe(value)}`);
}

/** Stable ordering key so that equal priorities never depend on insertion order. */
export function idKey(id: ActorId): string {
  return typeof id === 'number' ? `#${id.toString(10).padStart(12, '0')}` : `s:${id}`;
}

export function compareIds(a: ActorId, b: ActorId): number {
  const ka = idKey(a);
  const kb = idKey(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

/** Nearest-rank quantile over an ascending array. `p` must be in (0, 1]. */
export function quantileSorted(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (!Number.isFinite(p) || p <= 0 || p > 1) return 0;
  const target = Math.ceil(sorted.length * p);
  const index = Math.min(sorted.length - 1, Math.max(0, target - 1));
  return sorted[index]!;
}

export function ascending(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

export function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

export function describe(value: unknown): string {
  if (typeof value === 'number') return Number.isNaN(value) ? 'NaN' : String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'object') return 'object';
  return typeof value;
}

/**
 * Structural equality used by snapshot de-duplication.
 *
 * `Object.is` semantics for primitives (so NaN equals NaN and +0 differs from -0 only by sign,
 * which never happens for encoded fields), recursive comparison for arrays and plain objects.
 * Anything exotic (class instances, functions, cycles deeper than {@link MAX_EQUAL_DEPTH}) is
 * reported as *not equal*, i.e. the caller keeps sending it. Failing towards "send" is the only
 * direction that can never lose authoritative state.
 */
export const MAX_EQUAL_DEPTH = 8;

export function valuesEqual(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth >= MAX_EQUAL_DEPTH) return false;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const aIsArray = Array.isArray(a);
  const bIsArray = Array.isArray(b);
  if (aIsArray !== bIsArray) return false;
  if (aIsArray) {
    const left = a as readonly unknown[];
    const right = b as readonly unknown[];
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (!valuesEqual(left[i], right[i], depth + 1)) return false;
    }
    return true;
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const leftKeys = Object.keys(a).sort();
  const rightKeys = Object.keys(b).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let i = 0; i < leftKeys.length; i++) {
    const key = leftKeys[i]!;
    if (key !== rightKeys[i]) return false;
    if (!valuesEqual(a[key], b[key], depth + 1)) return false;
  }
  return true;
}

/** Numeric (or numeric-array) closeness used only for explicitly declared tolerances. */
export function withinTolerance(a: unknown, b: unknown, tolerance: number): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return Math.abs(a - b) <= tolerance;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!withinTolerance(a[i], b[i], tolerance)) return false;
    }
    return true;
  }
  return false;
}
