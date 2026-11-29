/** Shared deterministic terrain primitives. Coordinates are metres: east and north.
 * Keep this module dependency-free so client, server, and offline tools can share it.
 */

export interface TerrainBounds {
  readonly minEast: number;
  readonly minNorth: number;
  readonly maxEast: number;
  readonly maxNorth: number;
}

export interface TerrainSample {
  readonly east: number;
  readonly north: number;
  readonly height: number;
}

export interface TerrainSampler {
  readonly planetId: string;
  readonly seed: number;
  readonly revision: string;
  readonly bounds: TerrainBounds;
  sample(east: number, north: number): TerrainSample;
}

export interface PlanetSpec {
  readonly id: 'red-gravel' | 'floating-garden' | 'silent-signal';
  readonly seed: number;
  readonly revision: string;
  readonly bounds: TerrainBounds;
  readonly baseline: number;
  readonly macroScale: number;
  readonly octaves: number;
  readonly amplitude: number;
}

export const TERRAIN_REVISION = 'ga21-terrain-v1';
export const SAMPLE_BOUNDS: TerrainBounds = Object.freeze({
  minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256,
});

/** GA21 hand-off specs. These parameters are the frozen macro envelopes, not final art. */
export const PLANET_SPECS: Readonly<Record<PlanetSpec['id'], PlanetSpec>> = Object.freeze({
  'red-gravel': Object.freeze({
    id: 'red-gravel', seed: 20270101, revision: TERRAIN_REVISION,
    bounds: SAMPLE_BOUNDS, baseline: 60, macroScale: 320, octaves: 5, amplitude: 40,
  }),
  'floating-garden': Object.freeze({
    id: 'floating-garden', seed: 20270102, revision: TERRAIN_REVISION,
    bounds: SAMPLE_BOUNDS, baseline: 48, macroScale: 260, octaves: 4, amplitude: 25,
  }),
  'silent-signal': Object.freeze({
    id: 'silent-signal', seed: 20270103, revision: TERRAIN_REVISION,
    bounds: SAMPLE_BOUNDS, baseline: 45, macroScale: 300, octaves: 4, amplitude: 18,
  }),
});

function hashCell(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 0xffffffff * 2 - 1;
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t);

/** Deterministic value noise on integer lattice coordinates, interpolated smoothly. */
export function valueNoise2D(seed: number, x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smoothstep(x - ix), fy = smoothstep(y - iy);
  const a = hashCell(seed, ix, iy), b = hashCell(seed, ix + 1, iy);
  const c = hashCell(seed, ix, iy + 1), d = hashCell(seed, ix + 1, iy + 1);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

export function createTerrainSampler(spec: PlanetSpec): TerrainSampler {
  const bounds = Object.freeze({ ...spec.bounds });
  return Object.freeze({
    planetId: spec.id, seed: spec.seed >>> 0, revision: spec.revision, bounds,
    sample(east: number, north: number): TerrainSample {
      if (!Number.isFinite(east) || !Number.isFinite(north)) throw new RangeError('coordinates must be finite');
      if (east < bounds.minEast || east > bounds.maxEast || north < bounds.minNorth || north > bounds.maxNorth)
        throw new RangeError(`sample outside ${spec.id} bounds`);
      let sum = 0, weight = 0, scale = spec.macroScale, amplitude = spec.amplitude;
      for (let octave = 0; octave < spec.octaves; octave++) {
        sum += valueNoise2D((spec.seed + octave) >>> 0, east / scale, north / scale) * amplitude;
        weight += amplitude;
        scale /= 2;
        amplitude /= 2;
      }
      return Object.freeze({ east, north, height: spec.baseline + sum / weight * spec.amplitude });
    },
  });
}

/** Stable golden fixture: 256m square bounds and fixed sample locations for cross-runtime checks. */
export const SAMPLE_FIXTURE_POINTS: readonly (readonly [number, number])[] = Object.freeze([
  [0, 0], [64, 64], [128, 128], [192, 192], [256, 256], [32, 224], [224, 32],
]);

export function sampleFixture(spec: PlanetSpec): readonly TerrainSample[] {
  const sampler = createTerrainSampler(spec);
  return Object.freeze(SAMPLE_FIXTURE_POINTS.map(([east, north]) => sampler.sample(east, north)));
}
