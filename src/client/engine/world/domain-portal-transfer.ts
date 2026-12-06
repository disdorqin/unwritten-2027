import type { WorldDomainTransferReply } from '../../../../tools/voxel-tavern/town-blockout/world-domain-transfer-client';
import { DomainTransitionWorksets, type DomainFoot2D } from './domain-transition-worksets';

/** Authored manifest portal pair. Target coordinates are prediction only; the
 * server response remains the sole authority for domain and landing. */
export interface DomainPortalBinding {
  portalId: string;
  fromDomain: string;
  toDomain: string;
  sourceAnchor: DomainFoot2D;
  targetFoot: DomainFoot2D;
  radius: number;
}

function finiteFoot(foot: DomainFoot2D): boolean {
  return Number.isFinite(foot.east) && Number.isFinite(foot.north)
    && (foot.height === undefined || Number.isFinite(foot.height));
}

/** Validate an authored portal, prepare its predicted target workset, then
 * request the existing server authority. Rejection/transport failure cancels
 * only this speculative target; acceptance is committed by the normal
 * FormalPresence accepted callback, never by this function. */
export async function requestPreparedPortalTransfer(input: {
  worksets: DomainTransitionWorksets;
  currentDomain: string;
  currentFoot: DomainFoot2D;
  sourceReady: boolean;
  portal: DomainPortalBinding;
  request: (domain: string) => Promise<WorldDomainTransferReply>;
}): Promise<WorldDomainTransferReply> {
  const { worksets, currentDomain, currentFoot, sourceReady, portal } = input;
  const reject = (reason: string): WorldDomainTransferReply => ({ kind: 'rejected', requestId: '', reason });
  if (!portal.portalId || portal.fromDomain !== currentDomain || !portal.toDomain || portal.toDomain === currentDomain) {
    return reject('portal-domain-mismatch');
  }
  if (!sourceReady || !finiteFoot(currentFoot) || !finiteFoot(portal.sourceAnchor) || !finiteFoot(portal.targetFoot)
    || !Number.isFinite(portal.radius) || portal.radius <= 0) return reject('portal-not-ready');
  const dh = currentFoot.height !== undefined && portal.sourceAnchor.height !== undefined
    ? currentFoot.height - portal.sourceAnchor.height : 0;
  if (Math.hypot(currentFoot.east - portal.sourceAnchor.east,
    currentFoot.north - portal.sourceAnchor.north, dh) > portal.radius) return reject('not-at-portal');
  if (!worksets.prepareTarget(currentDomain, { targetDomain: portal.toDomain, targetFoot: portal.targetFoot })) {
    return reject('portal-preflight-busy-or-invalid');
  }
  try {
    const reply = await input.request(portal.toDomain);
    if (reply.kind !== 'accepted') worksets.cancelPreparedTarget(portal.toDomain);
    return reply;
  } catch (error) {
    worksets.cancelPreparedTarget(portal.toDomain);
    throw error;
  }
}
