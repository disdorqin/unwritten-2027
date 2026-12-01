import { createSkyCityTransferAuthority, type SkyTransferHost } from '../../../src/shared/sky-city-transfer.js';
import type {
  WorldDomainTransferRequest,
  WorldTransferPolicy,
  AcceptedWorldTransfer,
  RejectedWorldTransfer,
} from './world-domain-transfer-router.js';

export type SkyCityAuthorityForPrincipal = (principalId: string) =>
  ReturnType<typeof createSkyCityTransferAuthority> | undefined;

const rejected = (reason: string): RejectedWorldTransfer => ({ kind: 'rejected', reason });
const isSkyPair = (source: string, target: string) =>
  (source === 'summit' && target === 'sky') || (source === 'sky' && target === 'summit');

/**
 * Thin bridge to the existing SkyCityTransferAuthority. The caller must inject
 * the server-owned authority (normally built from a real host); without one,
 * this policy stays closed. Client pose is deliberately never consulted.
 */
export function createSkyCityTransferWorldPolicy(
  authorityForPrincipal?: SkyCityAuthorityForPrincipal,
): WorldTransferPolicy {
  return Object.freeze({
    accepts: (source: string, target: string) => !!authorityForPrincipal && isSkyPair(source, target),
    resolve: async (request: WorldDomainTransferRequest, principalId: string) => {
      if (!authorityForPrincipal || !principalId || !isSkyPair(request.sourceDomain, request.targetDomain)) {
        return rejected('locked');
      }
      let authority: ReturnType<typeof createSkyCityTransferAuthority> | undefined;
      try { authority = authorityForPrincipal(principalId); } catch { return rejected('unavailable'); }
      if (!authority) return rejected('locked');

      let result;
      try {
        result = request.sourceDomain === 'summit'
          ? await authority.enter(principalId, request.requestId)
          : await authority.returnToStarport(principalId, request.requestId);
      } catch { return rejected('unavailable'); }
      if (result.kind !== 'entered' && result.kind !== 'returned') return rejected(result.kind);
      if (result.state.domain !== request.targetDomain) return rejected('wrong-domain');

      // yaw has no corresponding field in the established authority's landing;
      // use a neutral server constant, never request.acceptedPose.yaw.
      const transfer: AcceptedWorldTransfer = {
        kind: 'accepted', targetDomain: result.state.domain,
        landing: { ...result.landing, yaw: 0 },
      };
      return transfer;
    },
  });
}

/** Convenience factory for a real injected host without introducing a second authority. */
export function createSkyCityTransferWorldPolicyFromHostFactory(
  hostForPrincipal?: (principalId: string) => SkyTransferHost | undefined,
): WorldTransferPolicy {
  if (!hostForPrincipal) return createSkyCityTransferWorldPolicy();
  const authorities = new Map<string, ReturnType<typeof createSkyCityTransferAuthority>>();
  return createSkyCityTransferWorldPolicy(principalId => {
    let authority = authorities.get(principalId);
    if (!authority) {
      const host = hostForPrincipal(principalId);
      if (!host) return undefined;
      authority = createSkyCityTransferAuthority(host);
      authorities.set(principalId, authority);
    }
    return authority;
  });
}
