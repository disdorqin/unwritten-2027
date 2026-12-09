/**
 * Q2 network scheduling — area of interest / interest set.
 *
 * Pure function: no state is kept between calls. Hysteresis is expressed by passing the previous
 * tier of every actor back in through {@link InterestOptions.previousTiers}, which keeps the
 * function deterministic and replayable.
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
  requirePositive,
  type ActorId,
} from './net-schedule-core';

export type InterestTier = 'near' | 'mid' | 'far' | 'culled';
export type VisibleTier = Exclude<InterestTier, 'culled'>;

export const TIER_RANK: Readonly<Record<InterestTier, number>> = { culled: 0, far: 1, mid: 2, near: 3 };

/** Priority bands: every tier owns a disjoint [floor, floor + span) slice, so tiers never interleave. */
const TIER_SPAN = 0.33;
const TIER_FLOOR: Readonly<Record<VisibleTier, number>> = { near: 0.66, mid: 0.33, far: 0 };

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface InterestObserver {
  readonly id: ActorId;
  readonly position: Vec3Like;
}

export interface InterestActor {
  readonly id: ActorId;
  readonly position: Vec3Like;
  /** `false` means the host already knows the actor must not be replicated (hidden / despawned). */
  readonly visible?: boolean;
  /** Forces the `near` tier regardless of distance (interaction partner, mascot, party member). */
  readonly pinned?: boolean;
}

export interface InterestBands {
  readonly nearMetres: number;
  readonly midMetres: number;
  readonly farMetres: number;
}

export type PreviousTiers =
  | ReadonlyMap<ActorId, InterestTier>
  | Readonly<Record<string, InterestTier>>;

export interface InterestOptions {
  readonly bands: InterestBands;
  /**
   * Distance margin in metres. Promoting an actor into a closer tier needs it to be inside that
   * tier's band by `hysteresisMetres`; demoting it needs it to be outside the current band by the
   * same margin. Must be smaller than the narrowest band, otherwise a tier becomes unreachable.
   */
  readonly hysteresisMetres: number;
  readonly previousTiers?: PreviousTiers;
  /** Hard cap on replicated actors; the lowest priority overflow is culled with `over-capacity`. */
  readonly maxActors?: number;
}

export interface InterestEntry {
  readonly id: ActorId;
  readonly tier: VisibleTier;
  readonly previousTier: InterestTier | null;
  readonly distanceMetres: number;
  /** Monotonic: near > mid > far, and inside a tier closer means higher. Pinned actors are 1. */
  readonly priority: number;
  /** True when hysteresis kept the previous tier even though the raw distance says otherwise. */
  readonly heldByHysteresis: boolean;
  readonly pinned: boolean;
}

export type CulledReason = 'self' | 'not-visible' | 'beyond-far' | 'over-capacity';

export interface CulledEntry {
  readonly id: ActorId;
  readonly reason: CulledReason;
  readonly distanceMetres: number;
  readonly previousTier: InterestTier | null;
  readonly heldByHysteresis: boolean;
}

export interface InterestSet {
  readonly observerId: ActorId;
  /** Sorted by priority descending, then distance ascending, then id — fully deterministic. */
  readonly entries: readonly InterestEntry[];
  readonly culled: readonly CulledEntry[];
  readonly counts: Readonly<Record<InterestTier, number>>;
  readonly bands: InterestBands;
  readonly hysteresisMetres: number;
  readonly totalActors: number;
  readonly capacityCulled: number;
}

function requirePosition(value: unknown, code: 'invalid-observer' | 'invalid-actor', label: string): Vec3Like {
  if (!isPlainObject(value)) {
    throw new NetScheduleError(code, `${label} must be a {x,y,z} object, received ${describe(value)}`);
  }
  return {
    x: requireFinite(value.x, code, `${label}.x`),
    y: requireFinite(value.y, code, `${label}.y`),
    z: requireFinite(value.z, code, `${label}.z`),
  };
}

function validateBands(bands: unknown): InterestBands {
  if (!isPlainObject(bands)) {
    throw new NetScheduleError('invalid-option', `bands must be an object, received ${describe(bands)}`);
  }
  const nearMetres = requirePositive(bands.nearMetres, 'invalid-option', 'bands.nearMetres');
  const midMetres = requirePositive(bands.midMetres, 'invalid-option', 'bands.midMetres');
  const farMetres = requirePositive(bands.farMetres, 'invalid-option', 'bands.farMetres');
  if (!(midMetres > nearMetres && farMetres > midMetres)) {
    throw new NetScheduleError(
      'invalid-option',
      `bands must ascend strictly (near < mid < far), received ${nearMetres}/${midMetres}/${farMetres}`,
    );
  }
  return { nearMetres, midMetres, farMetres };
}

function bandUpper(tier: InterestTier, bands: InterestBands): number {
  if (tier === 'near') return bands.nearMetres;
  if (tier === 'mid') return bands.midMetres;
  if (tier === 'far') return bands.farMetres;
  return Number.POSITIVE_INFINITY;
}

function classifyRaw(distanceMetres: number, bands: InterestBands): InterestTier {
  if (distanceMetres <= bands.nearMetres) return 'near';
  if (distanceMetres <= bands.midMetres) return 'mid';
  if (distanceMetres <= bands.farMetres) return 'far';
  return 'culled';
}

/**
 * Raw classification plus directional hysteresis.
 *
 * Demotion (previous tier is closer than the raw tier) only happens once the distance exceeds the
 * previous band's edge by `hysteresisMetres`. Promotion only happens once the distance is inside
 * the target band by `hysteresisMetres`. An actor oscillating inside the margin therefore keeps a
 * single tier instead of flapping.
 */
export function resolveTier(
  distanceMetres: number,
  previousTier: InterestTier | null,
  bands: InterestBands,
  hysteresisMetres: number,
): { tier: InterestTier; heldByHysteresis: boolean } {
  const raw = classifyRaw(distanceMetres, bands);
  if (previousTier === null || previousTier === raw) return { tier: raw, heldByHysteresis: false };
  const rawRank = TIER_RANK[raw];
  const previousRank = TIER_RANK[previousTier];
  if (previousRank > rawRank) {
    const upper = bandUpper(previousTier, bands);
    if (distanceMetres > upper + hysteresisMetres) return { tier: raw, heldByHysteresis: false };
    return { tier: previousTier, heldByHysteresis: true };
  }
  const upper = bandUpper(raw, bands);
  if (distanceMetres <= upper - hysteresisMetres) return { tier: raw, heldByHysteresis: false };
  return { tier: previousTier, heldByHysteresis: true };
}

function previousTierLookup(previous: PreviousTiers | undefined): (id: ActorId) => InterestTier | null {
  if (previous === undefined) return () => null;
  if (previous instanceof Map) {
    return (id) => {
      const tier = previous.get(id);
      return tier === undefined ? null : validateTierValue(tier);
    };
  }
  if (!isPlainObject(previous)) {
    throw new NetScheduleError('invalid-option', `previousTiers must be a Map or a plain object, received ${describe(previous)}`);
  }
  return (id) => {
    const tier = previous[idKey(id)] ?? previous[String(id)];
    return tier === undefined ? null : validateTierValue(tier);
  };
}

function validateTierValue(value: unknown): InterestTier {
  if (value === 'near' || value === 'mid' || value === 'far' || value === 'culled') return value;
  throw new NetScheduleError('invalid-option', `previous tier must be near|mid|far|culled, received ${describe(value)}`);
}

function priorityFor(tier: VisibleTier, distanceMetres: number, bands: InterestBands): number {
  const upper = bandUpper(tier, bands);
  const ratio = upper === Number.POSITIVE_INFINITY ? 1 : Math.min(1, Math.max(0, distanceMetres / upper));
  return TIER_FLOOR[tier] + TIER_SPAN * (1 - ratio);
}

/**
 * Classifies every actor into near / mid / far / culled for one observer.
 *
 * Rejects (throws {@link NetScheduleError}) NaN positions, non-ascending bands, negative or
 * over-wide hysteresis, duplicate actor ids and an empty actor list — an empty list is treated as a
 * caller bug rather than a silently empty result, because "nobody is online" must be decided by the
 * host before it asks for a schedule.
 */
export function computeInterestSet(
  observer: InterestObserver,
  actors: readonly InterestActor[],
  options: InterestOptions,
): InterestSet {
  if (!isPlainObject(observer)) {
    throw new NetScheduleError('invalid-observer', `observer must be an object, received ${describe(observer)}`);
  }
  const observerId = assertActorId(observer.id, 'invalid-observer', 'observer.id');
  const observerPosition = requirePosition(observer.position, 'invalid-observer', 'observer.position');

  if (!Array.isArray(actors)) {
    throw new NetScheduleError('invalid-actor', `actors must be an array, received ${describe(actors)}`);
  }
  if (actors.length === 0) {
    throw new NetScheduleError('empty-actors', 'actors must contain at least one entry');
  }
  if (!isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const bands = validateBands(options.bands);
  const hysteresisMetres = requireFinite(options.hysteresisMetres, 'invalid-option', 'hysteresisMetres');
  if (hysteresisMetres < 0) {
    throw new NetScheduleError('invalid-option', `hysteresisMetres must be >= 0, received ${hysteresisMetres}`);
  }
  const narrowestBand = Math.min(
    bands.nearMetres,
    bands.midMetres - bands.nearMetres,
    bands.farMetres - bands.midMetres,
  );
  if (hysteresisMetres >= narrowestBand) {
    throw new NetScheduleError(
      'invalid-option',
      `hysteresisMetres (${hysteresisMetres}) must be smaller than the narrowest band (${narrowestBand})`,
    );
  }
  const maxActors = options.maxActors === undefined
    ? Number.POSITIVE_INFINITY
    : requireInteger(options.maxActors, 'invalid-option', 'maxActors');
  if (maxActors < 1) {
    throw new NetScheduleError('invalid-option', `maxActors must be >= 1, received ${maxActors}`);
  }
  const lookupPrevious = previousTierLookup(options.previousTiers);

  const seen = new Set<string>();
  const entries: InterestEntry[] = [];
  const culled: CulledEntry[] = [];
  let capacityCulled = 0;

  for (const actor of actors) {
    if (!isPlainObject(actor)) {
      throw new NetScheduleError('invalid-actor', `actor must be an object, received ${describe(actor)}`);
    }
    const id = assertActorId(actor.id, 'invalid-actor-id', 'actor.id');
    const key = idKey(id);
    if (seen.has(key)) {
      throw new NetScheduleError('duplicate-actor-id', `actor id ${describe(id)} appears more than once`);
    }
    seen.add(key);
    const position = requirePosition(actor.position, 'invalid-actor', `actor[${key}].position`);
    const distanceMetres = Math.hypot(
      position.x - observerPosition.x,
      position.y - observerPosition.y,
      position.z - observerPosition.z,
    );
    const previousTier = lookupPrevious(id);

    if (id === observerId) {
      culled.push({ id, reason: 'self', distanceMetres, previousTier, heldByHysteresis: false });
      continue;
    }
    if (actor.visible !== undefined && typeof actor.visible !== 'boolean') {
      throw new NetScheduleError('invalid-actor', `actor[${key}].visible must be a boolean when present`);
    }
    if (actor.visible === false) {
      culled.push({ id, reason: 'not-visible', distanceMetres, previousTier, heldByHysteresis: false });
      continue;
    }
    if (actor.pinned !== undefined && typeof actor.pinned !== 'boolean') {
      throw new NetScheduleError('invalid-actor', `actor[${key}].pinned must be a boolean when present`);
    }
    if (actor.pinned === true) {
      entries.push({
        id,
        tier: 'near',
        previousTier,
        distanceMetres,
        priority: 1,
        heldByHysteresis: false,
        pinned: true,
      });
      continue;
    }
    const resolved = resolveTier(distanceMetres, previousTier, bands, hysteresisMetres);
    if (resolved.tier === 'culled') {
      culled.push({
        id,
        reason: 'beyond-far',
        distanceMetres,
        previousTier,
        heldByHysteresis: resolved.heldByHysteresis,
      });
      continue;
    }
    entries.push({
      id,
      tier: resolved.tier,
      previousTier,
      distanceMetres,
      priority: priorityFor(resolved.tier, distanceMetres, bands),
      heldByHysteresis: resolved.heldByHysteresis,
      pinned: false,
    });
  }

  entries.sort((a, b) => {
    if (a.priority !== b.priority) return b.priority - a.priority;
    if (a.distanceMetres !== b.distanceMetres) return a.distanceMetres - b.distanceMetres;
    return compareIds(a.id, b.id);
  });

  const kept: InterestEntry[] = [];
  for (const entry of entries) {
    if (kept.length < maxActors) {
      kept.push(entry);
      continue;
    }
    capacityCulled++;
    culled.push({
      id: entry.id,
      reason: 'over-capacity',
      distanceMetres: entry.distanceMetres,
      previousTier: entry.previousTier,
      heldByHysteresis: false,
    });
  }

  culled.sort((a, b) => {
    if (a.distanceMetres !== b.distanceMetres) return a.distanceMetres - b.distanceMetres;
    return compareIds(a.id, b.id);
  });

  const counts: Record<InterestTier, number> = { near: 0, mid: 0, far: 0, culled: culled.length };
  for (const entry of kept) counts[entry.tier]++;

  return {
    observerId,
    entries: kept,
    culled,
    counts,
    bands,
    hysteresisMetres,
    totalActors: actors.length,
    capacityCulled,
  };
}

/** Convenience helper for hosts that keep tiers in a plain object keyed by `String(id)`. */
export function tiersToRecord(set: InterestSet): Record<string, InterestTier> {
  const record: Record<string, InterestTier> = {};
  for (const entry of set.entries) record[String(entry.id)] = entry.tier;
  for (const entry of set.culled) record[String(entry.id)] = 'culled';
  return record;
}
