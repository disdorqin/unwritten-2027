import { defaultPresenceWorldDomains, validatePresenceWorldDomains, worldFootToPresenceLocal } from '../../../src/presence/world-domain-registry';
import { skyTransferEndpoints } from '../../../src/shared/sky-city-transfer';

export type SkyTransferDomainId = 'sky' | 'summit';
export type TransferFoot = Readonly<{ east: number; north: number; height: number }>;

const domains = validatePresenceWorldDomains(defaultPresenceWorldDomains);

/** Resolve the authored canonical endpoint in the same local frame used by the formal viewer. */
export function skyTransferEndpointLocal(domainId: SkyTransferDomainId) {
  const registration = domains.get(domainId);
  return registration && worldFootToPresenceLocal(registration, skyTransferEndpoints[domainId]);
}

/** A transfer prompt is reachable only in its active registered room and at its authored foot. */
export function isSkyTransferEndpointNear(
  currentDomain: string,
  domainId: SkyTransferDomainId,
  foot: TransferFoot,
  radius = 2.12,
) {
  if (currentDomain !== domainId || ![foot?.east, foot?.north, foot?.height, radius].every(Number.isFinite) || radius < 0) return false;
  const endpoint = skyTransferEndpointLocal(domainId);
  return !!endpoint && Math.hypot(foot.east - endpoint.east, foot.north - endpoint.north,
    foot.height - endpoint.height) <= radius;
}
