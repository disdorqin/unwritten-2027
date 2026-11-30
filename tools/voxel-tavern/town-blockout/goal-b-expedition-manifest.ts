/**
 * Goal-B candidate directory for the six fixed 512 m planetary landing rooms.
 *
 * This is routing/content metadata only: it does not create a terrain sampler,
 * certify a landing surface, mount a room, or grant access. Heights are
 * intentionally resolved from each room's canonical support at load time.
 */
export type GoalBPlanetOwner = 'A' | 'B';
export type GoalBLocalAnchor = Readonly<{
  east: number;
  north: number;
  /** Heading in radians, clockwise from north (same convention as aircraft flight). */
  yaw: number;
  heightSource: 'canonical-support';
}>;

export type GoalBExpeditionPoi = Readonly<{
  id: string;
  label: string;
  anchor: GoalBLocalAnchor;
  kind: 'arrival' | 'landmark' | 'return' | 'activity';
}>;

export type GoalBExpeditionManifest = Readonly<{
  domainId: string;
  owner: GoalBPlanetOwner;
  planetId: 'alien-red' | 'alien-garden' | 'alien-signal';
  revision: 1;
  origin: Readonly<{ east: number; north: number }>;
  bounds: Readonly<{ width: 512; depth: 512; maxHeight: 512 }>;
  /** Old 12-byte codec candidate using room-local centimeters; never enabled by this manifest. */
  presenceCodecCandidate: 'v1-uint16-cm-local';
  wireEnabled: false;
  entry: GoalBLocalAnchor;
  return: GoalBLocalAnchor;
  pois: readonly GoalBExpeditionPoi[];
  perimeterMetres: 20;
  perimeterPolicy: 'visible-natural-boundary-and-return-signage';
  status: 'candidate-unverified';
}>;

const anchor = (east: number, north: number, yaw = Math.PI / 4): GoalBLocalAnchor =>
  Object.freeze({ east, north, yaw, heightSource: 'canonical-support' });

const makeManifest = (spec: Omit<GoalBExpeditionManifest, 'revision' | 'bounds' | 'presenceCodecCandidate' |
  'wireEnabled' | 'entry' | 'return' | 'perimeterMetres' | 'perimeterPolicy' | 'status'>): GoalBExpeditionManifest => Object.freeze({
    ...spec,
    revision: 1,
    bounds: Object.freeze({ width: 512, depth: 512, maxHeight: 512 }),
    presenceCodecCandidate: 'v1-uint16-cm-local',
    wireEnabled: false,
    entry: anchor(64, 64),
    return: anchor(80, 64),
    pois: Object.freeze(spec.pois.map(poi => Object.freeze({ ...poi, anchor: Object.freeze({ ...poi.anchor }) }))),
    perimeterMetres: 20,
    perimeterPolicy: 'visible-natural-boundary-and-return-signage',
    status: 'candidate-unverified',
  });

/** Frozen coordinates from the 3.3 construction directive; no guessed floor heights. */
export const goalBExpeditionManifests: readonly GoalBExpeditionManifest[] = Object.freeze([
  makeManifest({
    domainId: 'alien-red-landing', owner: 'A', planetId: 'alien-red',
    origin: Object.freeze({ east: 0, north: 0 }),
    pois: [
      { id: 'landing-station', label: '降落站', kind: 'arrival', anchor: anchor(80, 96) },
      { id: 'dry-river-valley', label: '干河谷运输线', kind: 'landmark', anchor: anchor(352, 336) },
    ],
  }),
  makeManifest({
    domainId: 'alien-red-quarry', owner: 'A', planetId: 'alien-red',
    origin: Object.freeze({ east: 1024, north: 1024 }),
    pois: [
      { id: 'open-pit-quarry', label: '露天矿坑', kind: 'landmark', anchor: anchor(224, 256) },
      { id: 'power-station', label: '动力站', kind: 'activity', anchor: anchor(390, 380) },
    ],
  }),
  makeManifest({
    domainId: 'alien-garden-dome', owner: 'B', planetId: 'alien-garden',
    origin: Object.freeze({ east: 0, north: 0 }),
    pois: [
      { id: 'ecology-greenhouse', label: '生态温室', kind: 'landmark', anchor: anchor(208, 192) },
      { id: 'crystal-root-garden', label: '晶根园', kind: 'activity', anchor: anchor(356, 340) },
    ],
  }),
  makeManifest({
    domainId: 'alien-garden-isles', owner: 'B', planetId: 'alien-garden',
    origin: Object.freeze({ east: 768, north: 768 }),
    pois: [
      { id: 'floating-isles', label: '浮岛群', kind: 'landmark', anchor: anchor(250, 280) },
      { id: 'glide-ring', label: '滑翔环与安全落点', kind: 'activity', anchor: anchor(380, 360) },
    ],
  }),
  makeManifest({
    domainId: 'alien-signal-relay', owner: 'A', planetId: 'alien-signal',
    origin: Object.freeze({ east: 0, north: 0 }),
    pois: [
      { id: 'impact-crater', label: '撞击坑群', kind: 'landmark', anchor: anchor(230, 240) },
      { id: 'relay-station', label: '中继站', kind: 'activity', anchor: anchor(376, 340) },
    ],
  }),
  makeManifest({
    domainId: 'alien-signal-observatory', owner: 'A', planetId: 'alien-signal',
    origin: Object.freeze({ east: 1024, north: 512 }),
    pois: [
      { id: 'observatory-array', label: '观测中心主阵', kind: 'landmark', anchor: anchor(240, 240) },
      { id: 'silent-lookout', label: '静默观星坪', kind: 'activity', anchor: anchor(390, 352) },
    ],
  }),
]);

const manifestsById = new Map(goalBExpeditionManifests.map(manifest => [manifest.domainId, manifest]));

export function getGoalBExpeditionManifest(domainId: string): GoalBExpeditionManifest | undefined {
  return manifestsById.get(domainId);
}

/** Convert a room-local E/N anchor to canonical sampling coordinates, without inventing its Y. */
export function goalBAnchorSamplingPoint(manifest: GoalBExpeditionManifest, local: GoalBLocalAnchor) {
  return Object.freeze({
    east: manifest.origin.east + local.east,
    north: manifest.origin.north + local.north,
    yaw: local.yaw,
    heightSource: local.heightSource,
  });
}

export function validateGoalBExpeditionManifest(manifest: GoalBExpeditionManifest): string[] {
  const errors: string[] = [];
  if (!manifest.domainId || !Number.isSafeInteger(manifest.revision) || manifest.revision < 1) errors.push('identity');
  if (![manifest.origin.east, manifest.origin.north].every(Number.isFinite)) errors.push('origin');
  const anchors = [manifest.entry, manifest.return, ...manifest.pois.map(poi => poi.anchor)];
  for (const [index, point] of anchors.entries()) {
    if (![point.east, point.north, point.yaw].every(Number.isFinite) || point.heightSource !== 'canonical-support') {
      errors.push(`anchor:${index}:invalid`);
      continue;
    }
    if (point.east < 0 || point.east > 512 || point.north < 0 || point.north > 512) errors.push(`anchor:${index}:out-of-bounds`);
  }
  if (manifest.entry.east !== 64 || manifest.entry.north !== 64 ||
      manifest.return.east !== 80 || manifest.return.north !== 64) errors.push('frozen-entry-return');
  if (manifest.wireEnabled !== false || manifest.status !== 'candidate-unverified') errors.push('must-remain-candidate');
  if (manifest.pois.length < 2 || new Set(manifest.pois.map(poi => poi.id)).size !== manifest.pois.length) {
    errors.push('poi-catalog');
  }
  return errors;
}
