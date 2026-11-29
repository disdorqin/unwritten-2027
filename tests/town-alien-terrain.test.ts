import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createTerrainSampler, PLANET_SPECS, SAMPLE_BOUNDS, SAMPLE_FIXTURE_POINTS,
  sampleFixture, TERRAIN_REVISION, valueNoise2D,
} from '../tools/voxel-tavern/town-blockout/alien-world/core/index';

test('GA21: planet specs freeze the shared IDs, seeds, revision, and 256m bounds', () => {
  assert.equal(TERRAIN_REVISION, 'ga21-terrain-v1');
  assert.deepEqual(Object.values(PLANET_SPECS).map(({ id, seed }) => [id, seed]), [
    ['red-gravel', 20270101], ['floating-garden', 20270102], ['silent-signal', 20270103],
  ]);
  assert.deepEqual(SAMPLE_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256 });
  assert.equal(SAMPLE_FIXTURE_POINTS.length, 7);
});

test('GA21: seeded value noise and terrain samples are repeatable', () => {
  assert.equal(valueNoise2D(20270101, 2.25, 3.75), valueNoise2D(20270101, 2.25, 3.75));
  const spec = PLANET_SPECS['red-gravel'];
  const a = createTerrainSampler(spec), b = createTerrainSampler(spec);
  for (const [east, north] of SAMPLE_FIXTURE_POINTS)
    assert.deepEqual(a.sample(east, north), b.sample(east, north));
  assert.equal(a.sample(128, 128).height, 68.65723645569602);
});

test('GA21: 256m fixture matches canonical fixed-seed samples for each planet', () => {
  const expected: Record<keyof typeof PLANET_SPECS, number[]> = {
    'red-gravel': [62.82068001382354, 72.31175651336868, 68.65723645569602, 66.57268304442745, 57.38253590622915, 66.9262733520411, 66.51448245695848],
    'floating-garden': [32.699530798561455, 42.52898528978446, 49.79956269053021, 50.34826955777622, 48.56655897875429, 44.727884142076505, 52.47106503650985],
    'silent-signal': [36.960513158412766, 42.08064605934959, 45.00672723717631, 46.45075095037177, 48.547492192952454, 55.948232247818716, 36.170600242556404],
  };
  for (const id of Object.keys(expected) as (keyof typeof PLANET_SPECS)[]) {
    const fixture = sampleFixture(PLANET_SPECS[id]);
    assert.deepEqual(fixture.map(({ height }) => height), expected[id], id);
    assert.ok(fixture.every(({ east, north }) => east >= 0 && east <= 256 && north >= 0 && north <= 256));
  }
});

test('GA21: sampler rejects non-finite and out-of-bounds coordinates', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['silent-signal']);
  assert.throws(() => sampler.sample(-0.01, 0), RangeError);
  assert.throws(() => sampler.sample(257, 128), RangeError);
  assert.throws(() => sampler.sample(Number.NaN, 10), RangeError);
});
