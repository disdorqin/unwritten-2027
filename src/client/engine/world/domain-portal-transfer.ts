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

/** A scoped portal must be approached from the same canonical frame/room/layer.
 * Missing current scope is not treated as a wildcard when the portal authored it. */
function matchesPortalSourceScope(current: DomainFoot2D, anchor: DomainFoot2D): boolean {
  return (anchor.frameId === undefined || current.frameId === anchor.frameId)
    && (anchor.roomId === undefined || current.roomId === anchor.roomId)
    && (anchor.layerId === undefined || current.layerId === anchor.layerId);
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
  /** Fully stage target V/S before asking the authority to commit the domain. */
  prepareTarget?: () => Promise<boolean>;
  /** Recheck source domain/portal after asynchronous target preparation. */
  validateSource?: () => boolean;
  /** Immediately release only the speculative target resources owned by this attempt. */
  releasePreparedTarget?: () => void;
  request: (domain: string) => Promise<WorldDomainTransferReply>;
}): Promise<WorldDomainTransferReply> {
  const { worksets, currentDomain, currentFoot, sourceReady, portal } = input;
  const reject = (reason: string): WorldDomainTransferReply => ({ kind: 'rejected', requestId: '', reason });
  if (!portal.portalId || portal.fromDomain !== currentDomain || !portal.toDomain || portal.toDomain === currentDomain) {
    return reject('portal-domain-mismatch');
  }
  if (!sourceReady || !finiteFoot(currentFoot) || !finiteFoot(portal.sourceAnchor) || !finiteFoot(portal.targetFoot)
    || !Number.isFinite(portal.radius) || portal.radius <= 0) return reject('portal-not-ready');
  if (!matchesPortalSourceScope(currentFoot, portal.sourceAnchor)) return reject('portal-source-scope-mismatch');
  const dh = currentFoot.height !== undefined && portal.sourceAnchor.height !== undefined
    ? currentFoot.height - portal.sourceAnchor.height : 0;
  if (Math.hypot(currentFoot.east - portal.sourceAnchor.east,
    currentFoot.north - portal.sourceAnchor.north, dh) > portal.radius) return reject('not-at-portal');
  if (!worksets.prepareTarget(currentDomain, { targetDomain: portal.toDomain, targetFoot: portal.targetFoot })) {
    return reject('portal-preflight-busy-or-invalid');
  }
  const discardPreflight = () => {
    worksets.cancelPreparedTarget(portal.toDomain);
    try { input.releasePreparedTarget?.(); } catch { /* source residency and authority remain unchanged */ }
  };
  if (input.prepareTarget) {
    try {
      if (!await input.prepareTarget()) {
        discardPreflight();
        return reject('target-not-ready');
      }
    } catch {
      discardPreflight();
      return reject('target-prepare-failed');
    }
  }
  if (input.validateSource) {
    try {
      if (!input.validateSource()) {
        discardPreflight();
        return reject('source-changed-during-prepare');
      }
    } catch {
      discardPreflight();
      return reject('source-validation-failed');
    }
  }
  try {
    const reply = await input.request(portal.toDomain);
    if (reply.kind !== 'accepted') discardPreflight();
    return reply;
  } catch (error) {
    discardPreflight();
    throw error;
  }
}
