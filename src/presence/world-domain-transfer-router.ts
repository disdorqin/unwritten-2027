import {
  validatePresenceWorldDomains,
  worldFootToPresenceLocal,
  type PresenceWorldDomain,
} from './world-domain-registry.js';

export type TransferPose = Readonly<{ east: number; north: number; height: number; yaw: number }>;
export type AcceptedWorldTransfer = Readonly<{
  kind: 'accepted'; targetDomain: string; landing: TransferPose; rollback?: () => void | Promise<void>;
}>;
export type RejectedWorldTransfer = Readonly<{ kind: 'rejected'; reason: string }>;
export type WorldDomainTransferRequest = Readonly<{
  /** Opaque server peer key. It is not a durable identity by itself. */
  playerId: string;
  /** Populated exclusively by the server's authenticated transport binding. */
  principalId?:string;
  requestId: string;
  sourceDomain: string;
  sourceRevision: number;
  acceptedPose: TransferPose;
  targetDomain: string;
}>;

/**
 * A connector to an already-existing host authority, not an authority of its own.
 * A policy must derive permissions/support from its canonical server-side systems;
 * client-supplied destination, inventory or identity never enters this boundary.
 */
export type WorldTransferPolicy = Readonly<{
  accepts(sourceDomain: string, targetDomain: string): boolean;
  resolve(request: WorldDomainTransferRequest, principalId: string):
    AcceptedWorldTransfer | RejectedWorldTransfer | Promise<AcceptedWorldTransfer | RejectedWorldTransfer>;
}>;

export type WorldDomainTransferRouterOptions = Readonly<{
  domains: readonly PresenceWorldDomain[];
  /** Resolve the ephemeral presence peer to an authenticated durable principal. Missing means closed. */
  principalForPeer: (peerId: string) => string | undefined;
  policies: readonly WorldTransferPolicy[];
  authenticatedPrincipal?:boolean;
}>;

const rejected = (reason: string): RejectedWorldTransfer => ({ kind: 'rejected', reason });
const validPose = (p: TransferPose) => [p.east, p.north, p.height, p.yaw].every(Number.isFinite);

/**
 * Creates the callback accepted by createPresenceServer. The presence server
 * remains the sole commit authority; this router only selects an existing
 * domain policy, validates its world landing against the registered v1-local
 * frame, and releases prepared resources whenever that landing is unusable.
 * No identity bridge or policy is installed by default, so the result is locked.
 */
export function createWorldDomainTransferRouter(options: WorldDomainTransferRouterOptions) {
  const domains = validatePresenceWorldDomains(options.domains);
  const policies = [...options.policies];
  if (policies.some(policy => typeof policy?.accepts !== 'function' || typeof policy.resolve !== 'function')) {
    throw new TypeError('World transfer policies require accepts() and resolve().');
  }

  return async function resolveWorldDomainTransfer(request: WorldDomainTransferRequest): Promise<AcceptedWorldTransfer | RejectedWorldTransfer> {
    const source = domains.get(request.sourceDomain);
    const target = domains.get(request.targetDomain);
    if (!source || !target) return rejected('invalid-target');
    if (!request.playerId || !request.requestId || !Number.isSafeInteger(request.sourceRevision) ||
        request.sourceRevision < 0 || !validPose(request.acceptedPose)) return rejected('unavailable');

    let principalId: string | undefined;
    try { principalId = options.authenticatedPrincipal?request.principalId:options.principalForPeer(request.playerId); }
    catch { return rejected('unavailable'); }
    if (!principalId) return rejected('locked');

    const matching = policies.filter(policy => {
      try { return policy.accepts(request.sourceDomain, request.targetDomain); }
      catch { return false; }
    });
    if (matching.length !== 1) return rejected(matching.length ? 'ambiguous-policy' : 'locked');

    let decision: AcceptedWorldTransfer | RejectedWorldTransfer;
    try { decision = await matching[0]!.resolve(request, principalId); }
    catch { return rejected('unavailable'); }
    if (decision.kind !== 'accepted') return rejected(/^[a-z0-9-]{1,48}$/.test(decision.reason)
      ? decision.reason : 'locked');

    const rollback = async () => { try { await decision.rollback?.(); } catch { /* authoritative source remains unchanged */ } };
    if (decision.targetDomain !== request.targetDomain || !validPose(decision.landing) ||
        !worldFootToPresenceLocal(target, decision.landing)) {
      await rollback();
      return rejected('unsafe-landing');
    }
    // Freeze values before returning; the presence server performs the atomic
    // source revision check, wire quantization, and actual domain commit.
    return Object.freeze({ kind: 'accepted', targetDomain: decision.targetDomain,
      landing: Object.freeze({ ...decision.landing }), ...(decision.rollback ? { rollback: decision.rollback } : {}) });
  };
}
