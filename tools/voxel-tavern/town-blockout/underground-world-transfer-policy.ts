import { firstMineDownFoot, secondMineRegisteredFeet, secondMineWorldFrame } from '../../../src/shared/underground-second-mine-presence-domain.js';
import { r30DeepWorldFeet } from './town-c-r30-deep-layer-contract.js';
import type { TransferPose, WorldTransferPolicy, WorldDomainTransferRequest } from './world-domain-transfer-router.js';

export type UndergroundTransferConnection = Readonly<{
  id: string;
  fromDomain: string;
  toDomain: string;
  departure: Readonly<{ east: number; north: number; height: number }>;
  landing: Readonly<{ east: number; north: number; height: number }>;
  /** Fixed world-space facing at the surveyed receiving foot. */
  yaw: number;
  /** Radius of the actual authored threshold, not a movement allowance. */
  departureRadius: number;
}>;

export type UndergroundTransferAuthorization = Readonly<{
  accepted: boolean;
  /** Release an existing prepared receipt if the router/server later rejects the landing. */
  rollback?: () => void | Promise<void>;
}>;

/**
 * Canonical underground thresholds. Geometry is data only; it grants no room,
 * item, lift trip, mining action, or principal. The server owner must bind each
 * link to its existing accepted interaction/transport authority in authorize().
 */
export const undergroundTransferConnections: readonly UndergroundTransferConnection[] = Object.freeze([
  { id: 'mine1-to-mine2-lift', fromDomain: 'underground/mine', toDomain: 'underground/mine-2',
    departure: firstMineDownFoot, landing: secondMineRegisteredFeet.entry,
    yaw: secondMineWorldFrame.yaw, departureRadius: .45 },
  { id: 'mine2-to-mine1-lift', fromDomain: 'underground/mine-2', toDomain: 'underground/mine',
    departure: secondMineRegisteredFeet.entry, landing: firstMineDownFoot,
    yaw: secondMineWorldFrame.yaw + Math.PI, departureRadius: .45 },
  { id: 'mine2-to-warrior-city-ramp', fromDomain: 'underground/mine-2', toDomain: 'underground/warrior-city',
    departure: r30DeepWorldFeet.minus140.exit, landing: r30DeepWorldFeet.minus165.entry,
    yaw: secondMineWorldFrame.yaw + Math.PI / 2, departureRadius: .6 },
  { id: 'warrior-city-to-mine2-ramp', fromDomain: 'underground/warrior-city', toDomain: 'underground/mine-2',
    departure: r30DeepWorldFeet.minus165.entry, landing: r30DeepWorldFeet.minus140.exit,
    yaw: secondMineWorldFrame.yaw - Math.PI / 2, departureRadius: .6 },
  { id: 'warrior-city-to-palace-ramp', fromDomain: 'underground/warrior-city', toDomain: 'underground/palace',
    departure: r30DeepWorldFeet.minus165.exit, landing: r30DeepWorldFeet.minus190.entry,
    yaw: secondMineWorldFrame.yaw, departureRadius: .6 },
  { id: 'palace-to-warrior-city-ramp', fromDomain: 'underground/palace', toDomain: 'underground/warrior-city',
    departure: r30DeepWorldFeet.minus190.entry, landing: r30DeepWorldFeet.minus165.exit,
    yaw: secondMineWorldFrame.yaw + Math.PI, departureRadius: .6 },
]);

/** Build the surface-shaft pair from the mounted, surveyed ZA31 winch foot. */
export function createUndergroundShaftTransferConnections(winchFoot: Readonly<{east:number;north:number;height:number}>, yaw: number) {
  if (![winchFoot.east, winchFoot.north, winchFoot.height, yaw].every(Number.isFinite)) {
    throw new TypeError('A finite mounted ZA31 winch survey is required.');
  }
  const shaft = Object.freeze({ east: winchFoot.east, north: winchFoot.north, height: winchFoot.height });
  return Object.freeze([
    Object.freeze({ id: 'west-to-mine1-winch', fromDomain: 'west', toDomain: 'underground/mine',
      departure: shaft, landing: undergroundMineLandingFoot, yaw, departureRadius: .7 }),
    Object.freeze({ id: 'mine1-to-west-winch', fromDomain: 'underground/mine', toDomain: 'west',
      departure: undergroundMineLandingFoot, landing: shaft, yaw: yaw + Math.PI, departureRadius: .7 }),
  ] satisfies readonly UndergroundTransferConnection[]);
}

const undergroundMineLandingFoot = Object.freeze({ east: -119, north: 189, height: -90 });

const near = (a: TransferPose, b: UndergroundTransferConnection['departure'], radius: number) =>
  [a.east, a.north, a.height, a.yaw].every(Number.isFinite) &&
  Math.hypot(a.east - b.east, a.north - b.north) <= radius && Math.abs(a.height - b.height) <= .3;

/** Return only a walking-ramp portal shared by the live body and latest server foot. */
export function findAcceptedUndergroundRamp(
  accepted: Readonly<{domainId:string;east:number;north:number;height:number}>|undefined,
  body: Readonly<{east:number;north:number;height:number}>,
) {
  if (!accepted || ![accepted.east,accepted.north,accepted.height,body.east,body.north,body.height].every(Number.isFinite)) return;
  return undergroundTransferConnections.find(link => link.id.includes('ramp') &&
    link.fromDomain === accepted.domainId &&
    Math.hypot(body.east-link.departure.east,body.north-link.departure.north)<=.9 &&
    Math.hypot(accepted.east-link.departure.east,accepted.north-link.departure.north)<=.65 &&
    Math.abs(body.height-link.departure.height)<=.25 && Math.abs(accepted.height-link.departure.height)<=.25);
}

/**
 * B-owned Presence adapter. `authorize` must consult the existing server-side
 * receipt (accepted lift trip / room-link traversal / winch operation); it is
 * never inferred from a nickname, client request, inventory claim, or geometry.
 * `supports` must query the mounted authoritative host's real floor/collision.
 */
export function createUndergroundWorldTransferPolicy(options: Readonly<{
  authorize: (principalId: string, connection: UndergroundTransferConnection,
    request: WorldDomainTransferRequest) => UndergroundTransferAuthorization | Promise<UndergroundTransferAuthorization>;
  supports: (domainId: string, foot: UndergroundTransferConnection['landing']) => boolean;
  extraConnections?: readonly UndergroundTransferConnection[];
}>): WorldTransferPolicy {
  const connections = [...undergroundTransferConnections, ...(options.extraConnections ?? [])];
  if (new Set(connections.map(link => link.id)).size !== connections.length ||
      connections.some(link => !link.id || !link.fromDomain || !link.toDomain || link.fromDomain === link.toDomain ||
        ![link.departure.east, link.departure.north, link.departure.height, link.landing.east,
          link.landing.north, link.landing.height, link.yaw, link.departureRadius].every(Number.isFinite) ||
        link.departureRadius <= 0 || link.departureRadius > 2)) {
    throw new TypeError('Invalid or duplicate underground transfer connection.');
  }
  return Object.freeze({
    accepts(source, target) { return connections.filter(link => link.fromDomain === source && link.toDomain === target).length === 1; },
    async resolve(request, principalId) {
      const matches = connections.filter(link => link.fromDomain === request.sourceDomain && link.toDomain === request.targetDomain);
      if (matches.length !== 1) return { kind: 'rejected', reason: 'locked' };
      const link = matches[0]!;
      if (!near(request.acceptedPose, link.departure, link.departureRadius)) return { kind: 'rejected', reason: 'wrong-domain' };
      let grant: UndergroundTransferAuthorization;
      try { grant = await options.authorize(principalId, link, request); }
      catch { return { kind: 'rejected', reason: 'unavailable' }; }
      if (!grant?.accepted) return { kind: 'rejected', reason: 'locked' };
      let supported = false;
      try { supported = options.supports(request.targetDomain, link.landing); } catch { /* fail closed */ }
      if (!supported) {
        try { await grant.rollback?.(); } catch { /* existing authority retains its own state */ }
        return { kind: 'rejected', reason: 'unsafe-landing' };
      }
      return { kind: 'accepted', targetDomain: request.targetDomain,
        landing: Object.freeze({ ...link.landing, yaw: link.yaw }), ...(grant.rollback ? { rollback: grant.rollback } : {}) };
    },
  });
}
