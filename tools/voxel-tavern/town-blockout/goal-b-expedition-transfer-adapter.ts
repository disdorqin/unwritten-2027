import {
  getGoalBExpeditionManifest,
  goalBAnchorSamplingPoint,
  type GoalBLocalAnchor,
} from './goal-b-expedition-manifest.js';
import { createIdempotentRequestCache, IdempotencyKeyConflict } from '../../../src/shared/idempotent-request-cache.js';

/** The logical hub is kept separate from the six room-local planet domains. */
export const goalBExpeditionHubDomain = 'weiyang-hub' as const;
export const goalBExpeditionReachMetres = 2.12;
export type GoalBExpeditionDomain = typeof goalBExpeditionHubDomain | string;
export type GoalBExpeditionPose = Readonly<{ east: number; north: number; height: number }>;
export type GoalBExpeditionState = Readonly<{ revision: number; domainId: GoalBExpeditionDomain }>;

/**
 * Host boundary for the candidate adapter. Implementations must read accepted
 * server poses and keep commit() atomic; this module never owns wire protocol,
 * permission state, resource spending, or a second terrain sampler.
 */
export type GoalBExpeditionTransferHost = Readonly<{
  read(playerId: string): GoalBExpeditionState | undefined | Promise<GoalBExpeditionState | undefined>;
  /** Accepted feet in the caller's currently authoritative domain. */
  pose(playerId: string, domainId: GoalBExpeditionDomain): GoalBExpeditionPose | undefined;
  ready(domainId: GoalBExpeditionDomain): boolean;
  authorized(playerId: string, sourceDomain: GoalBExpeditionDomain, targetDomain: GoalBExpeditionDomain): boolean;
  /** Registered hub-side console/door approach; coordinates are resolved by the host, not the request. */
  hubGate(targetDomainId: string): GoalBExpeditionPose | undefined;
  /** Registered safe return landing in the hub. */
  hubLanding(): GoalBExpeditionPose | undefined;
  /** Resolve the manifest anchor against canonical support for this domain. */
  resolvePlanetAnchor(domainId: string, anchor: Readonly<{
    east: number; north: number; yaw: number; heightSource: 'canonical-support';
  }>): GoalBExpeditionPose | undefined;
  canStand(domainId: GoalBExpeditionDomain, pose: GoalBExpeditionPose): boolean;
  /** Prepares scene + support without changing the player's authoritative location. */
  prepare(domainId: GoalBExpeditionDomain): boolean | Promise<boolean>;
  /** Called after a failed commit to release only this request's unused preparation, if any. */
  discardPrepared?(domainId: GoalBExpeditionDomain): void | Promise<void>;
  /** Recheck revision and guard at the write boundary; commit domain and pose together or neither. */
  commit(
    playerId: string,
    expectedRevision: number,
    next: GoalBExpeditionState,
    landing: GoalBExpeditionPose,
    guard: () => boolean,
  ): boolean | Promise<boolean>;
}>;

export type GoalBExpeditionTransferResult =
  | { kind: 'entered' | 'returned'; state: GoalBExpeditionState; landing: GoalBExpeditionPose }
  | { kind: 'unavailable' | 'invalid-target' | 'wrong-domain' | 'out-of-reach' | 'locked' |
      'unsafe-landing' | 'prepare-failed' | 'conflict' };

const isPose = (value: GoalBExpeditionPose | undefined): value is GoalBExpeditionPose =>
  !!value && [value.east, value.north, value.height].every(Number.isFinite);

const withinReach = (feet: GoalBExpeditionPose, approach: GoalBExpeditionPose, reach: number) =>
  Math.hypot(feet.east - approach.east, feet.north - approach.north, feet.height - approach.height) <= reach;

function sampledPoint(host: GoalBExpeditionTransferHost, domainId: string, anchor: GoalBLocalAnchor) {
  return host.resolvePlanetAnchor(domainId, goalBAnchorSamplingPoint(
    getGoalBExpeditionManifest(domainId)!, anchor,
  ));
}

/**
 * Candidate Weiyang hub ⇄ fixed landing-room adapter. Requests contain only
 * a registered domain ID; player position, target Y and legal landing are
 * always derived from the authoritative host and canonical support.
 */
export function createGoalBExpeditionTransferAdapter(
  host: GoalBExpeditionTransferHost,
  options: Readonly<{ reachMetres?: number; deferCommit?: boolean }> = {},
) {
  const idempotency = createIdempotentRequestCache<GoalBExpeditionTransferResult>();
  const reach = options.reachMetres ?? goalBExpeditionReachMetres;
  if (!Number.isFinite(reach) || reach <= 0) throw new RangeError('Transfer reach must be positive and finite.');

  async function transferOnce(playerId: string, requestedTarget: unknown): Promise<GoalBExpeditionTransferResult> {
    if (!playerId || typeof requestedTarget !== 'string') return { kind: 'invalid-target' };
    const targetManifest = requestedTarget === goalBExpeditionHubDomain
      ? undefined
      : getGoalBExpeditionManifest(requestedTarget);
    if (requestedTarget !== goalBExpeditionHubDomain && !targetManifest) return { kind: 'invalid-target' };

    const current = await host.read(playerId);
    if (!current || !Number.isSafeInteger(current.revision) || current.revision < 0 || !current.domainId) {
      return { kind: 'unavailable' };
    }
    const fromHub = current.domainId === goalBExpeditionHubDomain;
    if (fromHub === (requestedTarget === goalBExpeditionHubDomain)) return { kind: 'wrong-domain' };

    const sourceManifest = fromHub ? undefined : getGoalBExpeditionManifest(current.domainId);
    if (!fromHub && !sourceManifest) return { kind: 'wrong-domain' };
    const sourceDomain = current.domainId;
    const targetDomain = requestedTarget as GoalBExpeditionDomain;
    const sourceAnchor = fromHub
      ? host.hubGate(targetDomain)
      : sampledPoint(host, sourceManifest!.domainId, sourceManifest!.return);
    if (!isPose(sourceAnchor)) return { kind: 'unavailable' };

    if (!host.ready(sourceDomain)) return { kind: 'unavailable' };
    const feet = host.pose(playerId, sourceDomain);
    if (!isPose(feet)) return { kind: 'unavailable' };
    if (!withinReach(feet, sourceAnchor, reach)) return { kind: 'out-of-reach' };
    if (!host.authorized(playerId, sourceDomain, targetDomain)) return { kind: 'locked' };

    let prepared = false;
    try { prepared = await host.prepare(targetDomain); }
    catch {
      await host.discardPrepared?.(targetDomain);
      return { kind: 'prepare-failed' };
    }
    if (!prepared || !host.ready(targetDomain)) {
      await host.discardPrepared?.(targetDomain);
      return { kind: 'prepare-failed' };
    }

    const landing = fromHub
      ? sampledPoint(host, targetManifest!.domainId, targetManifest!.entry)
      : host.hubLanding();
    if (!isPose(landing) || !host.canStand(targetDomain, landing)) {
      await host.discardPrepared?.(targetDomain);
      return { kind: 'unsafe-landing' };
    }
    if (!Number.isSafeInteger(current.revision + 1)) {
      await host.discardPrepared?.(targetDomain);
      return { kind: 'unavailable' };
    }

    const next = { revision: current.revision + 1, domainId: targetDomain };
    const guard = () => {
      const acceptedFeet = host.pose(playerId, sourceDomain);
      return host.ready(sourceDomain) && host.ready(targetDomain) &&
        isPose(acceptedFeet) && withinReach(acceptedFeet, sourceAnchor, reach) &&
        host.authorized(playerId, sourceDomain, targetDomain) && host.canStand(targetDomain, landing);
    };
    let committed = false;
    try {
      // A presence-server adapter performs only its final read-side guard
      // here. The one actual write is deferred to createPresenceServer's
      // source-revision compare-and-swap after this resolver returns.
      committed = options.deferCommit ? guard() : await host.commit(playerId, current.revision, next, { ...landing }, guard);
    } catch { committed = false; }

    if (!committed) {
      await host.discardPrepared?.(targetDomain);
      return { kind: 'conflict' };
    }
    return { kind: fromHub ? 'entered' : 'returned', state: next, landing: { ...landing } };
  }

  async function request(playerId: string, requestedTarget: unknown, requestId?: string) {
    try {
      const fingerprint = typeof requestedTarget === 'string'
        ? `expedition-transfer:${requestedTarget}` : 'expedition-transfer:invalid';
      return await idempotency.run(playerId, requestId, fingerprint,
        () => transferOnce(playerId, requestedTarget));
    } catch (error) {
      if (error instanceof IdempotencyKeyConflict) return { kind: 'conflict' } as const;
      if (error instanceof TypeError) return { kind: 'unavailable' } as const;
      throw error;
    }
  }
  return Object.freeze({ request });
}
