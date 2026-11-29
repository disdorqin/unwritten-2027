/**
 * Stable, dependency-free terrain leaf shared with Goal-B.
 *
 * Deterministic height, canonical triangles, material samples, explicit
 * multi-surface support and oriented body clearance. No scene/transfer or
 * production authority is granted by these pure queries.
 * Coordinates are local metres (east, north); mesh positions use X=east, Z=-north.
 */
export {
  PLANET_BOUNDS,
  PLANET_SPECS,
  SAMPLE_BOUNDS,
  SAMPLE_FIXTURE_POINTS,
  TERRAIN_REVISION,
  build256mTerrainSample,
  buildTerrainChunk,
  createTerrainSampler,
  sampleFixture,
  supportInSample,
  supportOnChunk,
  valueNoise2D,
} from './index';
export {sampleMaterial,materialForTerrainVertex,supportAt,supportSurfacesAt,blocked,validateTerrainCollider} from './terrain-surfaces';
export type {TerrainCollider,TerrainMaterialSample,SurfaceSupport,SurfaceQuery} from './terrain-surfaces';

export type {
  PlanetSpec,
  TerrainBounds,
  TerrainChunk,
  TerrainChunkKey,
  TerrainLod,
  TerrainSample,
  TerrainSampleRegion,
  TerrainSampler,
  TerrainSupport,
} from './index';
