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

export interface TerrainChunkKey {
  /** Global 64m chunk coordinate; negative values are allowed for domains offset from origin. */
  readonly x: number;
  readonly z: number;
}

export interface TerrainChunk {
  readonly key: TerrainChunkKey;
  readonly spacing: number;
  readonly resolution: number;
  /** Row-major east/north/height triples; adjacent chunks share bit-identical edge samples. */
  readonly positions: Float32Array;
  /** Consistent diagonal (top-left to bottom-right), shared by rendering and support queries. */
  readonly indices: Uint32Array;
}

export interface TerrainSupport {
  readonly height: number;
  readonly normalEast: number;
  readonly normalUp: number;
  readonly normalNorth: number;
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

/** Build a 64m chunk at the canonical 2m near LOD. This is the geometry authority for the
 * 256m hand-off sample and is intentionally plain data so client and server use identical input. */
export function buildTerrainChunk(sampler: TerrainSampler, key: TerrainChunkKey): TerrainChunk {
  if (!Number.isInteger(key.x) || !Number.isInteger(key.z)) throw new RangeError('chunk key must be integral');
  const size = 64, spacing = 2, cells = size / spacing, resolution = cells + 1;
  const east0 = key.x * size, north0 = key.z * size;
  const positions = new Float32Array(resolution * resolution * 3);
  const indices = new Uint32Array(cells * cells * 6);
  let p = 0;
  for (let row = 0; row < resolution; row++) {
    for (let col = 0; col < resolution; col++) {
      const sample = sampler.sample(east0 + col * spacing, north0 + row * spacing);
      positions[p++] = sample.east;
      positions[p++] = sample.height;
      positions[p++] = -sample.north;
    }
  }
  let i = 0;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const a = row * resolution + col;
      const b = a + 1;
      const c = a + resolution;
      const d = c + 1;
      // Winding faces up in Three coordinates (X=east, Z=-north).
      indices[i++] = a; indices[i++] = c; indices[i++] = b;
      indices[i++] = b; indices[i++] = c; indices[i++] = d;
    }
  }
  return Object.freeze({ key: Object.freeze({ ...key }), spacing, resolution, positions, indices });
}

/** Sample support from the exact chunk triangles rather than bilinear interpolation. */
export function supportOnChunk(chunk: TerrainChunk, east: number, north: number): TerrainSupport | undefined {
  const { x, z } = chunk.key;
  const size = chunk.spacing * (chunk.resolution - 1);
  const east0 = x * size, north0 = z * size;
  const colF = (east - east0) / chunk.spacing, rowF = (north - north0) / chunk.spacing;
  const cells = chunk.resolution - 1;
  if (!Number.isFinite(colF) || !Number.isFinite(rowF) || colF < 0 || rowF < 0 || colF > cells || rowF > cells)
    return undefined;
  const col = Math.min(Math.floor(colF), cells - 1), row = Math.min(Math.floor(rowF), cells - 1);
  const u = colF - col, v = rowF - row;
  const at = (c: number, r: number): [number, number, number] => {
    const offset = (r * chunk.resolution + c) * 3;
    return [chunk.positions[offset], chunk.positions[offset + 1], chunk.positions[offset + 2]];
  };
  const a = at(col, row), b = at(col + 1, row), c = at(col, row + 1), d = at(col + 1, row + 1);
  // Same a-c diagonal as the emitted indices.
  const firstTriangle = u + v <= 1;
  const tri = firstTriangle
    ? { p0: a, p1: c, p2: b, w0: 1 - u - v, w1: v, w2: u }
    : { p0: b, p1: c, p2: d, w0: 1 - v, w1: 1 - u, w2: u + v - 1 };
  const height = tri.p0[1] * tri.w0 + tri.p1[1] * tri.w1 + tri.p2[1] * tri.w2;
  // The terrain sampler's triangle slope is local and stable across client/server.
  const de = firstTriangle ? (b[1] - a[1]) / chunk.spacing : (d[1] - c[1]) / chunk.spacing;
  const dn = firstTriangle ? (c[1] - a[1]) / chunk.spacing : (d[1] - b[1]) / chunk.spacing;
  const inv = 1 / Math.hypot(de, 1, dn);
  return Object.freeze({ height, normalEast: -de * inv, normalUp: inv, normalNorth: -dn * inv });
}

/** Stable golden fixture: 256m square bounds and fixed sample locations for cross-runtime checks. */
export const SAMPLE_FIXTURE_POINTS: readonly (readonly [number, number])[] = Object.freeze([
  [0, 0], [64, 64], [128, 128], [192, 192], [256, 256], [32, 224], [224, 32],
]);

export function sampleFixture(spec: PlanetSpec): readonly TerrainSample[] {
  const sampler = createTerrainSampler(spec);
  return Object.freeze(SAMPLE_FIXTURE_POINTS.map(([east, north]) => sampler.sample(east, north)));
}
