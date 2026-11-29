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

export type TerrainLod = 2 | 8 | 32;

export interface TerrainChunk {
  readonly ownerId: string;
  readonly revision: string;
  readonly key: TerrainChunkKey;
  readonly lod: TerrainLod;
  readonly spacing: number;
  readonly resolution: number;
  readonly bounds: TerrainBounds;
  /** Row-major east/north/height triples; adjacent chunks share bit-identical edge samples. */
  readonly positions: Float32Array;
  /** Consistent diagonal (top-left to bottom-right), shared by rendering and support queries. */
  readonly indices: Uint32Array;
  isDisposed(): boolean;
  dispose(): void;
}

export interface TerrainSupport {
  readonly height: number;
  readonly normalEast: number;
  readonly normalUp: number;
  readonly normalNorth: number;
}

export interface TerrainSampleRegion {
  readonly ownerId: string;
  readonly revision: string;
  readonly bounds: TerrainBounds;
  readonly lod: TerrainLod;
  readonly chunks: readonly TerrainChunk[];
  isDisposed(): boolean;
  dispose(): void;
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
  readonly ridgeScale?: number;
  readonly ridgeAmplitude?: number;
  readonly terraceStep?: number;
  readonly terraceMix?: number;
  readonly riverValleyDepth?: number;
  readonly impactCraterCount?: number;
  readonly originEast?: number;
  readonly originNorth?: number;
}

export const TERRAIN_REVISION = 'ga21-terrain-v1';
/** First interoperable sample extent; production landing regions use the 512m planet bounds. */
export const SAMPLE_BOUNDS: TerrainBounds = Object.freeze({
  minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256,
});
export const PLANET_BOUNDS: TerrainBounds = Object.freeze({
  minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512,
});

/** GA21 hand-off specs. These parameters are the frozen macro envelopes, not final art. */
export const PLANET_SPECS: Readonly<Record<PlanetSpec['id'], PlanetSpec>> = Object.freeze({
  'red-gravel': Object.freeze({
    id: 'red-gravel', seed: 20270101, revision: TERRAIN_REVISION,
    bounds: PLANET_BOUNDS, baseline: 60, macroScale: 320, octaves: 5, amplitude: 40,
    ridgeScale: 110, ridgeAmplitude: 18, terraceStep: 4, terraceMix: 0.3, riverValleyDepth: 12,
  }),
  'floating-garden': Object.freeze({
    id: 'floating-garden', seed: 20270102, revision: TERRAIN_REVISION,
    bounds: PLANET_BOUNDS, baseline: 48, macroScale: 260, octaves: 4, amplitude: 25,
  }),
  'silent-signal': Object.freeze({
    id: 'silent-signal', seed: 20270103, revision: TERRAIN_REVISION,
    bounds: PLANET_BOUNDS, baseline: 45, macroScale: 300, octaves: 4, amplitude: 18,
    impactCraterCount: 9,
  }),
});

function hashCell(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0x100000000) * 2 - 1;
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

function craterField(spec: PlanetSpec, east: number, north: number): number {
  let height = 0;
  const count = spec.impactCraterCount ?? 0;
  for (let i = 0; i < count; i++) {
    const seed = (spec.seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0;
    const cx = (spec.originEast ?? 0) + 32 + ((hashCell(seed, i, 17) + 1) * 0.5) * 448;
    const cz = (spec.originNorth ?? 0) + 32 + ((hashCell(seed, 31, i) + 1) * 0.5) * 448;
    const radius = 30 + ((hashCell(seed, 7, i + 11) + 1) * 0.5) * 70;
    const depth = 8 + ((hashCell(seed, 13, i + 5) + 1) * 0.5) * 12;
    const rim = 3 + ((hashCell(seed, 19, i + 23) + 1) * 0.5) * 5;
    const r = Math.hypot(east - cx, north - cz) / radius;
    const basin = 1 - smoothstep(clamp01(r / 0.92));
    const rimBand = smoothstep(clamp01((r - 0.78) / 0.18)) * (1 - smoothstep(clamp01((r - 1) / 0.38)));
    height += -depth * basin + rim * rimBand;
  }
  return height;
}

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
        const globalEast = east + (spec.originEast ?? 0);
        const globalNorth = north + (spec.originNorth ?? 0);
        sum += valueNoise2D((spec.seed + octave) >>> 0, globalEast / scale, globalNorth / scale) * amplitude;
        weight += amplitude;
        scale /= 2;
        amplitude /= 2;
      }
      let height = spec.baseline + sum / weight * spec.amplitude;
      if (spec.ridgeScale && spec.ridgeAmplitude) {
        const ridgeNoise = valueNoise2D(spec.seed ^ 0xa511e9b3,
          (east + (spec.originEast ?? 0)) / spec.ridgeScale,
          (north + (spec.originNorth ?? 0)) / spec.ridgeScale);
        height += (1 - Math.abs(ridgeNoise)) * spec.ridgeAmplitude;
      }
      if (spec.terraceStep && spec.terraceMix) {
        const stepped = Math.round(height / spec.terraceStep) * spec.terraceStep;
        height += (stepped - height) * spec.terraceMix;
      }
      if (spec.riverValleyDepth) {
        const globalEast = east + (spec.originEast ?? 0), globalNorth = north + (spec.originNorth ?? 0);
        const channel = (spec.originNorth ?? 0) + 128 + valueNoise2D(spec.seed ^ 0x63d83595, globalEast / 120, 0.5) * 60;
        const shore = 1 - smoothstep(clamp01(Math.abs(globalNorth - channel) / 24));
        height -= shore * spec.riverValleyDepth;
      }
      height += craterField(spec, east + (spec.originEast ?? 0), north + (spec.originNorth ?? 0));
      return Object.freeze({ east, north, height });
    },
  });
}

/** Build a 64m chunk at the canonical 2m near LOD. This is the geometry authority for the
 * 256m hand-off sample and is intentionally plain data so client and server use identical input. */
export function buildTerrainChunk(
  sampler: TerrainSampler, key: TerrainChunkKey, lod: TerrainLod = 2, signal?: AbortSignal,
): TerrainChunk {
  if (!Number.isInteger(key.x) || !Number.isInteger(key.z)) throw new RangeError('chunk key must be integral');
  if (lod !== 2 && lod !== 8 && lod !== 32) throw new RangeError('unsupported terrain LOD');
  const size = 64, spacing = lod, cells = size / spacing, resolution = cells + 1;
  const east0 = key.x * size, north0 = key.z * size;
  const bounds = Object.freeze({ minEast: east0, minNorth: north0, maxEast: east0 + size, maxNorth: north0 + size });
  const positions = new Float32Array(resolution * resolution * 3);
  const indices = new Uint32Array(cells * cells * 6);
  let p = 0;
  for (let row = 0; row < resolution; row++) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('terrain build aborted', 'AbortError');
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
      indices[i++] = a; indices[i++] = b; indices[i++] = c;
      indices[i++] = b; indices[i++] = d; indices[i++] = c;
    }
  }
  let disposed = false;
  const chunk: TerrainChunk = {
    ownerId: sampler.planetId, revision: sampler.revision, key: Object.freeze({ ...key }), lod, spacing, resolution,
    bounds, positions, indices,
    isDisposed: () => disposed,
    dispose: () => {
      if (disposed) return;
      positions.fill(0);
      indices.fill(0);
      disposed = true;
    },
  };
  return Object.freeze(chunk);
}

/** Sample support from the exact chunk triangles rather than bilinear interpolation. */
export function supportOnChunk(chunk: TerrainChunk, east: number, north: number): TerrainSupport | undefined {
  if (chunk.isDisposed() || chunk.lod !== 2) return undefined;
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

/** Build the required 256x256m first hand-off from sixteen stable 64m chunks. */
export function build256mTerrainSample(
  sampler: TerrainSampler, lod: TerrainLod = 2, signal?: AbortSignal,
): TerrainSampleRegion {
  const chunks: TerrainChunk[] = [];
  try {
    for (let z = 0; z < 4; z++) {
      for (let x = 0; x < 4; x++) {
        if (signal?.aborted) throw signal.reason ?? new DOMException('terrain sample build aborted', 'AbortError');
        chunks.push(buildTerrainChunk(sampler, { x, z }, lod, signal));
      }
    }
  } catch (error) {
    for (const chunk of chunks) chunk.dispose();
    throw error;
  }
  let disposed = false;
  return Object.freeze({
    ownerId: sampler.planetId, revision: sampler.revision, bounds: SAMPLE_BOUNDS, lod,
    chunks: Object.freeze(chunks),
    isDisposed: () => disposed,
    dispose: () => {
      if (disposed) return;
      for (const chunk of chunks) chunk.dispose();
      disposed = true;
    },
  });
}

/** Find the ready near-LOD support mesh for a point; coarse visual chunks are never accepted. */
export function supportInSample(region: TerrainSampleRegion, east: number, north: number): TerrainSupport | undefined {
  if (region.isDisposed() || region.lod !== 2 ||
    east < region.bounds.minEast || east > region.bounds.maxEast ||
    north < region.bounds.minNorth || north > region.bounds.maxNorth) return undefined;
  const chunk = region.chunks.find(({ bounds }) =>
    east >= bounds.minEast && east <= bounds.maxEast && north >= bounds.minNorth && north <= bounds.maxNorth);
  if (!chunk) return undefined;
  // Prefer east/south chunk at exact seams except the outer boundary for stable selection.
  const preferred = region.chunks.find(({ bounds }) =>
    east >= bounds.minEast && (east < bounds.maxEast || bounds.maxEast === region.bounds.maxEast) &&
    north >= bounds.minNorth && (north < bounds.maxNorth || bounds.maxNorth === region.bounds.maxNorth));
  return supportOnChunk(preferred ?? chunk, east, north);
}

/** Stable golden fixture: 256m square bounds and fixed sample locations for cross-runtime checks. */
export const SAMPLE_FIXTURE_POINTS: readonly (readonly [number, number])[] = Object.freeze([
  [0, 0], [64, 64], [128, 128], [192, 192], [256, 256], [32, 224], [224, 32],
]);

export function sampleFixture(spec: PlanetSpec): readonly TerrainSample[] {
  const sampler = createTerrainSampler(spec);
  return Object.freeze(SAMPLE_FIXTURE_POINTS.map(([east, north]) => sampler.sample(east, north)));
}
