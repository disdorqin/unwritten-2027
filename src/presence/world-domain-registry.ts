export type PresenceWorldDomain = Readonly<{
  id: string;
  /** Local metres, encoded as unsigned centimetres by the existing v1 frame. */
  width: number;
  depth: number;
  height: number;
}>;

export const maxPresenceCoordinateMetres = 655.35;

/** Canonical wire-local domains registered by the current presence service. */
export const defaultPresenceWorldDomains: readonly PresenceWorldDomain[] = Object.freeze([
  { id: 'town', width: 640, depth: 655.35, height: 655.35 },
  { id: 'mountain', width: 640, depth: 260, height: 655.35 },
  { id: 'west', width: 240, depth: 540, height: 655.35 },
  { id: 'summit', width: 550, depth: 459, height: 365 },
  { id: 'sky', width: 640, depth: 540, height: 150 },
  { id: 'mine', width: 210, depth: 210, height: 64 },
  { id: 'underground/mine-2', width: 240, depth: 190, height: 26 },
  { id: 'weiyang-hub', width: 512, depth: 512, height: 512 },
  { id: 'alien-red-landing', width: 512, depth: 512, height: 512 },
  { id: 'alien-red-quarry', width: 512, depth: 512, height: 512 },
  { id: 'alien-garden-dome', width: 512, depth: 512, height: 512 },
  { id: 'alien-garden-isles', width: 512, depth: 512, height: 512 },
  { id: 'alien-signal-relay', width: 512, depth: 512, height: 512 },
  { id: 'alien-signal-observatory', width: 512, depth: 512, height: 512 },
]);

export function validatePresenceWorldDomains(input: readonly PresenceWorldDomain[]) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 64) {
    throw new RangeError('Presence domain registry must contain 1–64 domains.');
  }
  const domains = new Map<string, PresenceWorldDomain>();
  for (const domain of input) {
    if (!domain || !/^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)?$/.test(domain.id) || domain.id.length > 64 || domains.has(domain.id) ||
        ![domain.width, domain.depth, domain.height].every(value => Number.isFinite(value) && value > 0 &&
          value <= maxPresenceCoordinateMetres)) {
      throw new RangeError(`Invalid or duplicate v1 presence domain: ${domain?.id ?? '<missing>'}`);
    }
    domains.set(domain.id, Object.freeze({ ...domain }));
  }
  return domains as ReadonlyMap<string, PresenceWorldDomain>;
}

export function validLocalPresenceFoot(domain: PresenceWorldDomain,
  point: Readonly<{ east: number; north: number; height: number }>) {
  return [point.east, point.north, point.height].every(Number.isFinite) &&
    point.east >= 0 && point.east <= domain.width &&
    point.north >= 0 && point.north <= domain.depth &&
    point.height >= 0 && point.height <= domain.height;
}
