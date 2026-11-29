import {
  createTerrainSampler, PLANET_BOUNDS, PLANET_SPECS,
  type PlanetSpec, type TerrainBounds, type TerrainSampler,
} from './index';

export interface LocalPoint {
  readonly east: number;
  readonly north: number;
}

export interface DomainAnchor extends LocalPoint {
  readonly id: string;
  readonly yaw: number;
}

export interface GoalAPoi extends LocalPoint {
  readonly id: string;
  readonly kind: 'building' | 'landform';
  readonly footprint: readonly [number, number];
  readonly radius?: number;
}

export interface GoalADomainManifest {
  readonly id: 'alien-red-landing' | 'alien-red-quarry' | 'alien-signal-relay' | 'alien-signal-observatory';
  readonly planetId: 'red-gravel' | 'silent-signal';
  readonly owner: 'goal-a';
  /** Global deterministic terrain coordinate origin; network/domain coordinates stay local. */
  readonly sampleOrigin: LocalPoint;
  readonly bounds: TerrainBounds;
  readonly terrainRevision: string;
  readonly entry: DomainAnchor;
  readonly return: DomainAnchor;
  readonly pois: readonly GoalAPoi[];
  readonly route: readonly LocalPoint[];
  readonly boundaryMargin: 20;
}

const bounds = PLANET_BOUNDS;
const anchorYaw = Math.PI / 4; // Existing E/N yaw convention: east*sin(yaw), north*cos(yaw).
const anchor = (id: string, east: number, north: number): DomainAnchor => Object.freeze({ id, east, north, yaw: anchorYaw });
const point = (east: number, north: number): LocalPoint => Object.freeze({ east, north });
const poi = (
  id: string, kind: GoalAPoi['kind'], east: number, north: number,
  footprint: readonly [number, number], radius?: number,
): GoalAPoi => Object.freeze({ id, kind, east, north, footprint: Object.freeze([...footprint]) as unknown as readonly [number, number], ...(radius === undefined ? {} : { radius }) });

/** Frozen R0 coordinates. The only permitted POI shifts are later measured slope avoidance within ±16m. */
export const GOAL_A_DOMAINS: readonly GoalADomainManifest[] = Object.freeze([
  Object.freeze({
    id: 'alien-red-landing', planetId: 'red-gravel', owner: 'goal-a', sampleOrigin: point(0, 0), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('landing-station', 'building', 80, 96, [36, 28]),
      poi('dry-river-transport', 'landform', 352, 336, [180, 24]),
    ]),
    route: Object.freeze([point(64, 64), point(160, 140), point(240, 240), point(352, 336), point(320, 120), point(120, 100), point(80, 64)]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-red-quarry', planetId: 'red-gravel', owner: 'goal-a', sampleOrigin: point(1024, 1024), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('open-pit-quarry', 'landform', 224, 256, [160, 160], 80),
      poi('old-power-material-station', 'building', 390, 380, [40, 30]),
    ]),
    route: Object.freeze([point(64, 64), point(120, 160), point(224, 176), point(304, 256), point(390, 380), point(400, 140), point(80, 64)]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-signal-relay', planetId: 'silent-signal', owner: 'goal-a', sampleOrigin: point(0, 0), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('impact-crater-ring', 'landform', 230, 240, [180, 180], 90),
      poi('signal-relay-station', 'building', 376, 340, [24, 24]),
    ]),
    route: Object.freeze([point(64, 64), point(130, 150), point(230, 150), point(320, 240), point(376, 340), point(400, 120), point(80, 64)]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-signal-observatory', planetId: 'silent-signal', owner: 'goal-a', sampleOrigin: point(1024, 512), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('observation-center-array', 'building', 240, 240, [40, 32]),
      poi('silent-stargazing-platform', 'landform', 390, 352, [48, 32]),
    ]),
    route: Object.freeze([point(64, 64), point(160, 150), point(240, 240), point(390, 352), point(400, 120), point(80, 64)]),
    boundaryMargin: 20,
  }),
]);

export function createGoalADomainSampler(domain: GoalADomainManifest): TerrainSampler {
  const base = PLANET_SPECS[domain.planetId];
  const spec: PlanetSpec = Object.freeze({
    ...base,
    bounds: domain.bounds,
    originEast: domain.sampleOrigin.east,
    originNorth: domain.sampleOrigin.north,
  });
  return createTerrainSampler(spec);
}
