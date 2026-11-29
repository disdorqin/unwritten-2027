import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PLANET_BOUNDS,
  PLANET_SPECS,
  SAMPLE_BOUNDS,
  SAMPLE_FIXTURE_POINTS,
  TERRAIN_REVISION,
  createTerrainSampler,
  sampleFixture,
} from '../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';

test('GA21 handoff exposes the shared deterministic sampler as a dependency-free Goal-B import', () => {
  assert.equal(TERRAIN_REVISION, 'ga21-terrain-v1');
  assert.deepEqual(PLANET_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512 });
  assert.deepEqual(SAMPLE_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256 });

  const floatingGarden = PLANET_SPECS['floating-garden'];
  assert.deepEqual([floatingGarden.seed, floatingGarden.bounds], [20270102, PLANET_BOUNDS]);
  const sampler = createTerrainSampler(floatingGarden);
  assert.deepEqual(sampler.sample(128, 128), { east: 128, north: 128, height: 49.79956268429044 });
  assert.deepEqual(sampleFixture(floatingGarden).map(({ height }) => height), [
    32.69953079630311, 42.52898528523752, 49.79956268429044, 50.348269551408706,
    48.56655897280161, 44.72788413701758, 52.47106502964808,
  ]);
  assert.equal(SAMPLE_FIXTURE_POINTS.length, 7);
});
