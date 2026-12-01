import { createIdempotentRequestCache, IdempotencyKeyConflict } from '../../../src/shared/idempotent-request-cache.js';
import type { AircraftPoint } from '../../../src/shared/aircraft-flight.js';
import type { GoalBFlightSnapshot } from '../../../src/shared/goal-b-flight-authority.js';

export const goalBSkyDomain = 'sky' as const;
export type GoalBSkyFlightState = Readonly<{ revision: number; domainId: string; feet: AircraftPoint }>;

/** Single Presence-owner callback for the aircraft's already accepted touchdown. */
export type GoalBSkyFlightHandoffHost = Readonly<{
  read(playerId: string): GoalBSkyFlightState | undefined | Promise<GoalBSkyFlightState | undefined>;
  acceptedFlight(playerId: string): GoalBFlightSnapshot | undefined | Promise<GoalBFlightSnapshot | undefined>;
  canEnterSky(playerId: string): boolean;
  ready(domainId: string): boolean;
  /** Must use the real mounted sky host's landingFoot/canonical support, not client Y. */
  resolveLanding(point: AircraftPoint): AircraftPoint | undefined;
  prepareSky(): boolean | Promise<boolean>;
  discardSky?(): void | Promise<void>;
  canStand(point: AircraftPoint): boolean;
  commit(playerId: string, expectedRevision: number, next: GoalBSkyFlightState, guard: () => boolean): boolean | Promise<boolean>;
}>;

const finitePoint = (p: AircraftPoint | undefined): p is AircraftPoint =>
  !!p && [p.east, p.north, p.height].every(Number.isFinite);

/** No destination or coordinates are accepted from callers. Landing comes from the persisted physics snapshot. */
export function createGoalBSkyFlightHandoff(host: GoalBSkyFlightHandoffHost) {
  const cache = createIdempotentRequestCache<{ kind: 'entered'; state: GoalBSkyFlightState } | {
    kind: 'unavailable' | 'wrong-domain' | 'not-landed' | 'locked' | 'unsafe-landing' | 'prepare-failed' | 'conflict'
  }>();

  async function once(playerId: string) {
    if (!playerId) return { kind: 'unavailable' } as const;
    const current = await host.read(playerId);
    if (!current || !Number.isSafeInteger(current.revision) || current.revision < 0 || !finitePoint(current.feet)) {
      return { kind: 'unavailable' } as const;
    }
    if (current.domainId !== 'mountain') return { kind: 'wrong-domain' } as const;
    const flight = await host.acceptedFlight(playerId);
    if (!flight || flight.phase !== 'landed' || !finitePoint(flight.point)) return { kind: 'not-landed' } as const;
    if (!host.canEnterSky(playerId)) return { kind: 'locked' } as const;
    let prepared = false;
    try { prepared = await host.prepareSky(); } catch { await host.discardSky?.(); }
    if (!prepared || !host.ready(goalBSkyDomain)) {
      await host.discardSky?.();
      return { kind: 'prepare-failed' } as const;
    }
    const landing = host.resolveLanding(flight.point);
    if (!finitePoint(landing) || !host.canStand(landing)) {
      await host.discardSky?.();
      return { kind: 'unsafe-landing' } as const;
    }
    if (!Number.isSafeInteger(current.revision + 1)) {
      await host.discardSky?.();
      return { kind: 'unavailable' } as const;
    }
    const next = { revision: current.revision + 1, domainId: goalBSkyDomain, feet: { ...landing } };
    const guard = () => host.ready('mountain') && host.ready(goalBSkyDomain) && host.canEnterSky(playerId) &&
      host.canStand(landing);
    let committed = false;
    try { committed = await host.commit(playerId, current.revision, next, guard); } catch { committed = false; }
    if (!committed) {
      await host.discardSky?.();
      return { kind: 'conflict' } as const;
    }
    return { kind: 'entered', state: next } as const;
  }

  async function request(playerId: string, requestId?: string) {
    try {
      return await cache.run(playerId, requestId, 'sky-flight-handoff:landed', () => once(playerId));
    } catch (error) {
      if (error instanceof IdempotencyKeyConflict) return { kind: 'conflict' } as const;
      if (error instanceof TypeError) return { kind: 'unavailable' } as const;
      throw error;
    }
  }
  return Object.freeze({ request });
}
