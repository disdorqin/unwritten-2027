/**
 * Stable, dependency-free terrain leaf shared with Goal-B.
 *
 * This surface intentionally exposes deterministic height samples and canonical
 * chunk/support data only. It does not own material selection, multi-surface
 * collision, blocked-path queries, domain transfer, or production permissions.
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
