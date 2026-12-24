export type PresenceWorldDomain = Readonly<{
  id: string;
  /** Local metres, encoded as unsigned centimetres by the existing v1 frame. */
  width: number;
  depth: number;
  height: number;
  /** World-space origin of this registered wire-local room. */
  origin?: Readonly<{ east: number; north: number; height: number }>;
  /** World metres per wire-local metre. Summit preserves its established 4/4/2 compression. */
  scale?: Readonly<{ east: number; north: number; height: number }>;
}>;

export const maxPresenceCoordinateMetres = 655.35;

/** Canonical wire-local domains registered by the current presence service. */
export const defaultPresenceWorldDomains: readonly PresenceWorldDomain[] = Object.freeze([
  { id: 'town', width: 640, depth: 655.35, height: 655.35 },
  { id: 'mountain', width: 640, depth: 260, height: 655.35, origin: { east: 0, north: 540, height: 0 } },
  { id: 'west', width: 240, depth: 540, height: 655.35, origin: { east: -240, north: 0, height: -64 } },
  { id: 'summit', width: 550, depth: 459, height: 365,
    origin: { east: -800, north: 630, height: 120 }, scale: { east: 4, north: 4, height: 2 } },
  // 4.0 extends the original sky to E448/N320. Keep the same world origin
  // and uint16 frame, with 1.25cm east precision and unchanged north/height.
  // Bounds are only wire limits; the mounted S policy still certifies feet.
  { id: 'sky', width: 616, depth: 592, height: 150,
    origin: { east: -320, north: -270, height: 750 }, scale: { east: 1.25, north: 1, height: 1 } },
  { id: 'mine', width: 210, depth: 210, height: 64, origin: { east: -180, north: 70, height: -128 } },
  { id: 'underground/mine', width: 210, depth: 210, height: 64, origin: { east: -180, north: 70, height: -128 } },
  // Surveyed from the installed R30 crystal frame; only the wire bounds,
  // not a substitute for the mounted crystal floor/door authority.
  { id: 'underground/crystal', width: 169, depth: 226, height: 40, origin: { east: -9, north: 35, height: -95.936 } },
  { id: 'underground/mine-2', width: 240, depth: 190, height: 26, origin: { east: -20, north: 30, height: -155 } },
  // These local coordinate rooms use the AABB registration emitted by the
  // R30 layer/link contract. The actual A frames remain world-space geometry;
  // only these registered offsets enter the legacy uint16-centimetre frame.
  { id: 'underground/warrior-city', width: 195, depth: 104, height: 22,
    origin: { east: 318, north: 11, height: -178 } },
  { id: 'underground/palace', width: 175, depth: 74, height: 23,
    origin: { east: 613, north: -30, height: -202 } },
  { id: 'underground/link/minus140-to-minus165', width: 135, depth: 34, height: 31,
    origin: { east: 195, north: 78, height: -167 } },
  { id: 'underground/link/minus165-to-minus190', width: 121, depth: 31, height: 29,
    origin: { east: 501, north: 17, height: -190 } },
  // The authored lower/middle/upper decks are Y=-6/0/+6. Keep world
  // checkpoint heights unchanged and encode all three as unsigned cm.
  { id: 'weiyang-hub', width: 512, depth: 512, height: 512, origin: { east: 0, north: 0, height: -8 } },
  // Wire coordinates remain 0..512 m in every landing room. These origins
  // bridge each independent frame to its frozen GA21 canonical sample grid;
  // no 1 km/2 km global geometry coordinate enters the legacy uint16 frame.
  { id: 'alien-red-landing', width: 512, depth: 512, height: 512,
    origin: { east: 0, north: 0, height: 0 } },
  { id: 'alien-red-quarry', width: 512, depth: 512, height: 512,
    origin: { east: 1024, north: 1024, height: 0 } },
  { id: 'alien-garden-dome', width: 512, depth: 512, height: 512,
    origin: { east: 0, north: 0, height: 0 } },
  { id: 'alien-garden-isles', width: 512, depth: 512, height: 512,
    origin: { east: 768, north: 768, height: 0 } },
  { id: 'alien-signal-relay', width: 512, depth: 512, height: 512,
    origin: { east: 0, north: 0, height: 0 } },
  { id: 'alien-signal-observatory', width: 512, depth: 512, height: 512,
    origin: { east: 1024, north: 512, height: 0 } },
]);

export function validatePresenceWorldDomains(input: readonly PresenceWorldDomain[]) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 64) {
    throw new RangeError('Presence domain registry must contain 1–64 domains.');
  }
  const domains = new Map<string, PresenceWorldDomain>();
  for (const domain of input) {
    const origin = domain?.origin ?? { east: 0, north: 0, height: 0 };
    const scale = domain?.scale ?? { east: 1, north: 1, height: 1 };
    if (!domain || !/^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/.test(domain.id) || domain.id.length > 64 || domains.has(domain.id) ||
        ![domain.width, domain.depth, domain.height].every(value => Number.isFinite(value) && value > 0 &&
          value <= maxPresenceCoordinateMetres) ||
        ![origin.east, origin.north, origin.height].every(Number.isFinite) ||
        ![scale.east, scale.north, scale.height].every(value => Number.isFinite(value) && value > 0 && value <= 100)) {
      throw new RangeError(`Invalid or duplicate v1 presence domain: ${domain?.id ?? '<missing>'}`);
    }
    domains.set(domain.id, Object.freeze({ ...domain, origin: Object.freeze({ ...origin }), scale: Object.freeze({ ...scale }) }));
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

/** Decode an accepted wire-local pose to the host's registered world metres. */
export function presenceLocalFootToWorld(domain: PresenceWorldDomain,
  point: Readonly<{ east: number; north: number; height: number }>) {
  if (!validLocalPresenceFoot(domain, point)) return;
  const origin = domain.origin ?? { east: 0, north: 0, height: 0 };
  const scale = domain.scale ?? { east: 1, north: 1, height: 1 };
  return { east: origin.east + point.east * scale.east,
    north: origin.north + point.north * scale.north,
    height: origin.height + point.height * scale.height };
}

/** Encode a host-resolved world landing into this domain's v1-local metres. */
export function worldFootToPresenceLocal(domain: PresenceWorldDomain,
  point: Readonly<{ east: number; north: number; height: number }>) {
  if (![point.east, point.north, point.height].every(Number.isFinite)) return;
  const origin = domain.origin ?? { east: 0, north: 0, height: 0 };
  const scale = domain.scale ?? { east: 1, north: 1, height: 1 };
  const local = { east: (point.east - origin.east) / scale.east,
    north: (point.north - origin.north) / scale.north,
    height: (point.height - origin.height) / scale.height };
  return validLocalPresenceFoot(domain, local) ? local : undefined;
}
