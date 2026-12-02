import {
  createGoalBExpeditionTransferAdapter,
  goalBExpeditionHubDomain,
  type GoalBExpeditionTransferHost,
} from './goal-b-expedition-transfer-adapter.js';
import { getGoalBExpeditionManifest, goalBExpeditionManifests } from './goal-b-expedition-manifest.js';
import type { WorldDomainTransferRequest, WorldTransferPolicy, AcceptedWorldTransfer, RejectedWorldTransfer } from './world-domain-transfer-router.js';

/** Canonical server-owned geometry, gate and authorization services for GA21. */
export type GoalBExpeditionPolicyHost = Readonly<{
  ready(domainId: string): boolean;
  authorized(principalId: string, sourceDomain: string, targetDomain: string): boolean;
  hubGate(targetDomainId: string): Readonly<{ east: number; north: number; height: number }> | undefined;
  hubLanding(): Readonly<{ east: number; north: number; height: number }> | undefined;
  resolvePlanetAnchor: GoalBExpeditionTransferHost['resolvePlanetAnchor'];
  canStand: GoalBExpeditionTransferHost['canStand'];
  prepare(domainId: string): boolean | Promise<boolean>;
  discardPrepared?(domainId: string): void | Promise<void>;
}>;

export type GoalBExpeditionPolicyHostForPrincipal = (principalId: string) => GoalBExpeditionPolicyHost | undefined;

const rejected = (reason: string): RejectedWorldTransfer => ({ kind: 'rejected', reason });
const isSixDomain = (domainId: string) => goalBExpeditionManifests.some(manifest => manifest.domainId === domainId);
const isPair = (source: string, target: string) =>
  (source === goalBExpeditionHubDomain && isSixDomain(target)) ||
  (isSixDomain(source) && target === goalBExpeditionHubDomain);

/**
 * Adapts the existing six-room transfer adapter to the sole Presence resolver.
 * It reads request.acceptedPose and the request's source revision, resolves
 * terrain in canonical GA21 coordinates, then defers the only write to the
 * Presence server's atomic source-revision commit. No resolver is installed
 * by default; callers must supply both an authenticated principal bridge and
 * the canonical host services.
 */
export function createGoalBExpeditionTransferWorldPolicy(
  hostForPrincipal?: GoalBExpeditionPolicyHostForPrincipal,
): WorldTransferPolicy {
  return Object.freeze({
    accepts: (source: string, target: string) => !!hostForPrincipal && isPair(source, target),
    resolve: async (request: WorldDomainTransferRequest, principalId: string): Promise<AcceptedWorldTransfer | RejectedWorldTransfer> => {
      if (!hostForPrincipal || !principalId || !isPair(request.sourceDomain, request.targetDomain)) return rejected('locked');
      let host: GoalBExpeditionPolicyHost | undefined;
      try { host = hostForPrincipal(principalId); } catch { return rejected('unavailable'); }
      if (!host) return rejected('locked');

      const requestState = Object.freeze({ revision: request.sourceRevision, domainId: request.sourceDomain });
      const sourceOrigin=getGoalBExpeditionManifest(request.sourceDomain)?.origin??{east:0,north:0};
      const acceptedLocal={east:request.acceptedPose.east-sourceOrigin.east,north:request.acceptedPose.north-sourceOrigin.north,height:request.acceptedPose.height};
      if(!host.canStand(request.sourceDomain,acceptedLocal))return rejected('unsafe-source');
      const boundHost: GoalBExpeditionTransferHost = {
        read: playerId => playerId === request.playerId ? requestState : undefined,
        pose: (playerId, domainId) => playerId === request.playerId && domainId === request.sourceDomain
          ? acceptedLocal
          : undefined,
        ready: domainId => host!.ready(domainId),
        authorized: (playerId, source, target) => playerId === request.playerId &&
          host!.authorized(principalId, source, target),
        hubGate: targetDomainId => host!.hubGate(targetDomainId),
        hubLanding: () => host!.hubLanding(),
        resolvePlanetAnchor: (domainId, anchor) => host!.resolvePlanetAnchor(domainId, anchor),
        canStand: (domainId, pose) => host!.canStand(domainId, pose),
        prepare: domainId => host!.prepare(domainId),
        discardPrepared: domainId => host!.discardPrepared?.(domainId),
        // The adapter's deferCommit mode never calls this mutator. The server
        // still owns the actual record/revision CAS after resolve() returns.
        commit: () => false,
      };

      const adapter = createGoalBExpeditionTransferAdapter(boundHost, { deferCommit: true });
      let result;
      try { result = await adapter.request(request.playerId, request.targetDomain, request.requestId); }
      catch { return rejected('unavailable'); }
      if (result.kind !== 'entered' && result.kind !== 'returned') return rejected(result.kind);

      const manifest = getGoalBExpeditionManifest(request.targetDomain);
      const yaw = manifest?.entry.yaw ?? 0;
      return Object.freeze({ kind: 'accepted', targetDomain: request.targetDomain,
        landing: Object.freeze({ ...result.landing, east:result.landing.east+(manifest?.origin.east??0),north:result.landing.north+(manifest?.origin.north??0),yaw }),
        ...(host.discardPrepared ? { rollback: () => host!.discardPrepared?.(request.targetDomain) } : {}),
      });
    },
  });
}
