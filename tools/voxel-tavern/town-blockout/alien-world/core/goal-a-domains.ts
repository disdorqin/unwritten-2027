import {
  createTerrainSampler, PLANET_BOUNDS, PLANET_SPECS,
  type PlanetSpec, type TerrainBounds, type TerrainSample, type TerrainSampler,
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
  readonly route: readonly ProtectedRoutePoint[];
  readonly boundaryMargin: 20;
}

/** Optional route-height control pinned to an actual POI support datum (not a second terrain oracle). */
export interface ProtectedRoutePoint extends LocalPoint {
  readonly supportReference?: Readonly<{ poiId: string; heightOffset: number }>;
}

const bounds = PLANET_BOUNDS;
const anchorYaw = Math.PI / 4; // Existing E/N yaw convention: east*sin(yaw), north*cos(yaw).
const anchor = (id: string, east: number, north: number): DomainAnchor => Object.freeze({ id, east, north, yaw: anchorYaw });
const point = (east: number, north: number): LocalPoint => Object.freeze({ east, north });
const routePoint = (
  east: number, north: number, supportReference?: ProtectedRoutePoint['supportReference'],
): ProtectedRoutePoint => Object.freeze({ east, north, ...(supportReference ? { supportReference: Object.freeze(supportReference) } : {}) });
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
    // The station faces south. Reach the 4m doorway from the south, turn away along
    // the south apron, and keep the return leg south of the building footprint.
    // Pin the two approach elevations to the station's actual support datum so the
    // road cannot raise the terrain through the hall or bury its threshold.
    route: Object.freeze([
      routePoint(64, 64, { poiId: 'landing-station', heightOffset: 3.04 }),
      routePoint(80, 82, { poiId: 'landing-station', heightOffset: 0.16 }),
      point(100, 64), point(160, 140),
      // Service track runs alongside (not through) the seven conveyor support frames.
      point(217.5, 246.6), point(349.5, 350.6), point(378, 356),
      point(320, 120), point(120, 80),
      routePoint(80, 64, { poiId: 'landing-station', heightOffset: 3.04 }),
    ]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-red-quarry', planetId: 'red-gravel', owner: 'goal-a', sampleOrigin: point(1024, 1024), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('open-pit-quarry', 'landform', 224, 256, [160, 160], 80),
      poi('old-power-material-station', 'building', 390, 380, [40, 30]),
    ]),
    route: Object.freeze([
      point(64, 64), point(120, 160), point(224, 176),
      // Skirt the conveyor's east support frame, then enter through the south door.
      point(316, 260), point(390, 362), point(390, 370.8), point(400, 140), point(80, 64),
    ]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-signal-relay', planetId: 'silent-signal', owner: 'goal-a', sampleOrigin: point(0, 0), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('impact-crater-ring', 'landform', 230, 240, [180, 180], 90),
      poi('signal-relay-station', 'building', 376, 340, [24, 24]),
    ]),
    route: Object.freeze([
      point(64, 64), point(130, 150), point(230, 150), point(320, 240),
      // Skirt the raised south apron on the east side, then approach the north-facing door.
      // The direct 320/240→400/360 segment crossed the station platform edge and created
      // a 1.6m support step that ordinary first-person movement could not climb.
      point(400, 320), point(400, 360), point(376, 360), point(376, 350),
      point(376, 344), point(376, 350), point(376, 360), point(400, 360),
      point(400, 120), point(80, 64),
    ]),
    boundaryMargin: 20,
  }),
  Object.freeze({
    id: 'alien-signal-observatory', planetId: 'silent-signal', owner: 'goal-a', sampleOrigin: point(1024, 512), bounds,
    terrainRevision: 'ga21-terrain-v1', entry: anchor('entry', 64, 64), return: anchor('return', 80, 64),
    pois: Object.freeze([
      poi('observation-center-array', 'building', 240, 240, [40, 32]),
      poi('silent-stargazing-platform', 'landform', 390, 352, [48, 32]),
    ]),
    route: Object.freeze([
      point(64, 64), point(160, 150),
      // Enter the central aisle, approach the chart from the south, and leave by the same aisle.
      point(240, 220), point(240, 236), point(240, 220), point(263, 220),
      // Enter the raised platform by its west stair, then retrace that same stair to the return loop.
      point(360, 352), point(380, 352), point(360, 352), point(360, 330), point(400, 320), point(400, 120), point(80, 64),
    ]),
    boundaryMargin: 20,
  }),
]);

export function createGoalADomainSampler(domain: GoalADomainManifest): TerrainSampler {
  const planetSpec = PLANET_SPECS[domain.planetId];
  const spec: PlanetSpec = Object.freeze({
    ...planetSpec,
    bounds: domain.bounds,
    originEast: domain.sampleOrigin.east,
    originNorth: domain.sampleOrigin.north,
    impactCraterCount: domain.id === 'alien-signal-relay' ? 8 : planetSpec.impactCraterCount,
  });
  const baseSampler = createTerrainSampler(spec);
  const foundationHeights = domain.pois.filter(({ kind }) => kind === 'building').map((building) => ({
    building,
    height: baseSampler.sample(building.east, building.north).height,
  }));
  const foundation = (east: number, north: number, sample: TerrainSample): number => {
    let height = sample.height;
    for (const { building, height: padHeight } of foundationHeights) {
      const [width, depth] = building.footprint;
      const dx = Math.max(0, Math.abs(east - building.east) - width / 2);
      const dz = Math.max(0, Math.abs(north - building.north) - depth / 2);
      const distance = Math.hypot(dx, dz);
      const blend = 1 - smoothstep(clamp01(distance / 8));
      height += (padHeight - height) * blend;
    }
    return height;
  };
  const quarry = domain.pois.find(({ id }) => id === 'open-pit-quarry');
  const impact = domain.pois.find(({ id }) => id === 'impact-crater-ring');
  const landformHeight = (east: number, north: number): number => {
    let offset = 0;
    if (quarry) {
      const radius = Math.hypot(east - quarry.east, north - quarry.north) / (quarry.radius ?? 80);
      // Four readable mining benches: broad flat work floor, three stepped cuts, raised rim.
      if (radius < 1.08) {
        const bands = [
          { edge: 0.36, height: -30 },
          { edge: 0.55, height: -22 },
          { edge: 0.73, height: -14 },
          { edge: 0.9, height: -6 },
          { edge: 1.0, height: 4 },
          { edge: 1.08, height: 0 },
        ];
        let priorEdge = 0, priorHeight = bands[0].height;
        for (const band of bands) {
          if (radius <= band.edge) {
            const t = clamp01((radius - priorEdge) / Math.max(0.0001, band.edge - priorEdge));
            offset = priorHeight + (band.height - priorHeight) * smoothstep(t);
            break;
          }
          priorEdge = band.edge;
          priorHeight = band.height;
        }
      }
    }
    if (impact) {
      const r = Math.hypot(east - impact.east, north - impact.north) / (impact.radius ?? 75);
      if (r <= 0.72) offset += -16 * (1 - smoothstep(clamp01(r / 0.72)));
      else if (r < 1) offset += 5 * smoothstep(clamp01((r - 0.72) / 0.28));
    }
    return offset;
  };
  const routeHeights = domain.route.map((routePoint) => {
    const reference = routePoint.supportReference
      ? foundationHeights.find(({ building }) => building.id === routePoint.supportReference!.poiId)
      : undefined;
    return reference
      ? reference.height + routePoint.supportReference!.heightOffset
      : baseSampler.sample(routePoint.east, routePoint.north).height;
  });
  for (let i = 1; i < routeHeights.length; i++) {
    const previous = domain.route[i - 1], current = domain.route[i];
    const maxGrade = Math.hypot(current.east - previous.east, current.north - previous.north) * 0.12;
    routeHeights[i] = Math.min(routeHeights[i - 1] + maxGrade, Math.max(routeHeights[i - 1] - maxGrade, routeHeights[i]));
  }
  const routeHeightAt = (east: number, north: number): number => {
    let closestDistance = Number.POSITIVE_INFINITY, closestHeight = 0;
    for (let i = 0; i + 1 < domain.route.length; i++) {
      const a = domain.route[i], b = domain.route[i + 1];
      const dx = b.east - a.east, dz = b.north - a.north;
      const length2 = dx * dx + dz * dz;
      const t = length2 === 0 ? 0 : clamp01(((east - a.east) * dx + (north - a.north) * dz) / length2);
      const pe = a.east + dx * t, pn = a.north + dz * t;
      const distance = Math.hypot(east - pe, north - pn);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestHeight = routeHeights[i] + (routeHeights[i + 1] - routeHeights[i]) * t;
      }
    }
    return closestHeight;
  };
  return Object.freeze({
    ...baseSampler,
    sample(east: number, north: number): TerrainSample {
      const natural = baseSampler.sample(east, north);
      let height = foundation(east, north, natural);
      height += landformHeight(east, north);
      const edgeDistance = Math.min(east, north, domain.bounds.maxEast - east, domain.bounds.maxNorth - north);
      if (edgeDistance < domain.boundaryMargin) {
        const cliff = smoothstep(clamp01((domain.boundaryMargin - edgeDistance) / domain.boundaryMargin));
        height -= cliff * 25;
      }
      // POI/path protection produces a 3.5m clear road bed with eased, finite shoulders.
      const distance = Math.min(...domain.route.slice(0, -1).map((a, i) => {
        const b = domain.route[i + 1];
        const dx = b.east - a.east, dz = b.north - a.north;
        const length2 = dx * dx + dz * dz;
        const t = length2 === 0 ? 0 : clamp01(((east - a.east) * dx + (north - a.north) * dz) / length2);
        return Math.hypot(east - (a.east + dx * t), north - (a.north + dz * t));
      }));
      if (distance < 8) {
        const routeBlend = 1 - smoothstep(clamp01(Math.max(0, distance - 1.75) / 6.25));
        height += (routeHeightAt(east, north) - height) * routeBlend;
      }
      return Object.freeze({ east, north, height });
    },
  });
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
