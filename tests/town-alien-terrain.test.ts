import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalADomainSampler, GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import {
  build256mTerrainSample, buildTerrainChunk, createTerrainSampler, PLANET_BOUNDS, PLANET_SPECS, SAMPLE_BOUNDS, SAMPLE_FIXTURE_POINTS, supportInSample, supportOnChunk,
  sampleFixture, TERRAIN_REVISION, valueNoise2D,
} from '../tools/voxel-tavern/town-blockout/alien-world/core/index';

test('GA21: planet specs freeze the shared IDs, seeds, revision, and 256m bounds', () => {
  assert.equal(TERRAIN_REVISION, 'ga21-terrain-v1');
  assert.deepEqual(Object.values(PLANET_SPECS).map(({ id, seed }) => [id, seed]), [
    ['red-gravel', 20270101], ['floating-garden', 20270102], ['silent-signal', 20270103],
  ]);
  assert.deepEqual(SAMPLE_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256 });
  assert.deepEqual(PLANET_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512 });
  assert.equal(SAMPLE_FIXTURE_POINTS.length, 7);
});

test('GA23/24: frozen Goal-A 512m domains expose two POIs, ingress, return, and safe perimeter', () => {
  assert.deepEqual(GOAL_A_DOMAINS.map(({ id }) => id), [
    'alien-red-landing', 'alien-red-quarry', 'alien-signal-relay', 'alien-signal-observatory',
  ]);
  for (const domain of GOAL_A_DOMAINS) {
    assert.equal(domain.owner, 'goal-a');
    assert.equal(domain.bounds.maxEast, 512);
    assert.equal(domain.bounds.maxNorth, 512);
    assert.deepEqual([domain.entry.east, domain.entry.north], [64, 64]);
    assert.deepEqual([domain.return.east, domain.return.north], [80, 64]);
    assert.equal(domain.pois.length, 2);
    assert.ok(domain.route.length >= 5);
    for (const p of [...domain.route, ...domain.pois]) {
      assert.ok(p.east >= domain.boundaryMargin && p.east <= 512 - domain.boundaryMargin, `${domain.id} east`);
      assert.ok(p.north >= domain.boundaryMargin && p.north <= 512 - domain.boundaryMargin, `${domain.id} north`);
    }
  }
  const landing = GOAL_A_DOMAINS[0], quarry = GOAL_A_DOMAINS[1];
  assert.notEqual(createGoalADomainSampler(landing).sample(128, 128).height,
    createGoalADomainSampler(quarry).sample(128, 128).height, 'global sample origins select distinct deterministic terrain');
});

test('GA21/22: domain sampler protects station foundations and eases route grades into terrain', () => {
  const domain = GOAL_A_DOMAINS[0];
  const sampler = createGoalADomainSampler(domain);
  const station = domain.pois.find(({ id }) => id === 'landing-station');
  assert.ok(station);
  const padA = sampler.sample(station.east - 10, station.north - 8).height;
  const padB = sampler.sample(station.east + 10, station.north + 8).height;
  assert.ok(Math.abs(padA - padB) < 1e-6, 'station footprint is flattened to a shared support height');
  for (let i = 0; i + 1 < domain.route.length; i++) {
    const a = domain.route[i], b = domain.route[i + 1];
    const length = Math.hypot(b.east - a.east, b.north - a.north);
    const steps = Math.ceil(length / 2);
    let previous = sampler.sample(a.east, a.north).height;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const current = sampler.sample(a.east + (b.east - a.east) * t, a.north + (b.north - a.north) * t).height;
      assert.ok(Math.abs(current - previous) / (length / steps) <= 0.1201, `${domain.id} route ${i} grade`);
      previous = current;
    }
  }
});

test('GA23/24: frozen quarry and impact crater POIs are carved into the support terrain', () => {
  const quarry = createGoalADomainSampler(GOAL_A_DOMAINS[1]);
  const quarryCenter = quarry.sample(224, 256).height;
  const quarryRim = quarry.sample(224, 176).height;
  assert.ok(quarryRim - quarryCenter >= 24, 'quarry has a walk-in stepped pit with real height difference');
  const relay = createGoalADomainSampler(GOAL_A_DOMAINS[2]);
  const craterFloor = relay.sample(230, 240).height;
  const craterOuter = relay.sample(321, 240).height;
  assert.ok(craterOuter - craterFloor >= 8, 'impact basin has a navigable outer rim and lower floor');
  const relaySpec = PLANET_SPECS['silent-signal'];
  const natural = createTerrainSampler({ ...relaySpec, impactCraterCount: 8 }).sample(230, 240).height;
  assert.ok(Math.abs((natural - craterFloor) - 16) < 1e-8, 'the frozen impact crater depth is in support terrain');
});

test('GA21: 64m chunks share exact edges and emit the canonical 2m near grid', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['red-gravel']);
  const west = buildTerrainChunk(sampler, { x: 0, z: 0 });
  const east = buildTerrainChunk(sampler, { x: 1, z: 0 });
  assert.equal(west.resolution, 33);
  assert.equal(west.spacing, 2);
  assert.equal(west.positions.length, 33 * 33 * 3);
  assert.equal(west.indices.length, 32 * 32 * 6);
  for (let row = 0; row < 33; row++) {
    const westOffset = (row * 33 + 32) * 3;
    const eastOffset = (row * 33) * 3;
    assert.deepEqual(Array.from(west.positions.slice(westOffset, westOffset + 3)),
      Array.from(east.positions.slice(eastOffset, eastOffset + 3)));
  }
});

test('GA21: shared 256m sample covers sixteen stable chunks with near-only support', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['red-gravel']);
  const sample = build256mTerrainSample(sampler);
  assert.equal(sample.ownerId, 'red-gravel');
  assert.equal(sample.revision, TERRAIN_REVISION);
  assert.deepEqual(sample.bounds, SAMPLE_BOUNDS);
  assert.equal(sample.chunks.length, 16);
  assert.deepEqual(sample.chunks.map(({ key }) => [key.x, key.z]),
    Array.from({ length: 16 }, (_, i) => [i % 4, Math.floor(i / 4)]));
  for (const [east, north] of [[0, 0], [64, 64], [128, 128], [256, 256]]) {
    const support = supportInSample(sample, east, north);
    assert.ok(support);
    assert.ok(Math.abs(support.height - sampler.sample(east, north).height) < 1e-5);
  }
  const coarse = build256mTerrainSample(sampler, 8);
  assert.equal(supportInSample(coarse, 128, 128), undefined);
  sample.dispose();
  assert.equal(sample.isDisposed(), true);
  assert.equal(supportInSample(sample, 128, 128), undefined);
  coarse.dispose();
});

test('GA22: LOD chunks retain owner/revision, fixed outer samples, abort, and dispose lifecycle', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['red-gravel']);
  const near = buildTerrainChunk(sampler, { x: 3, z: 2 }, 2);
  const medium = buildTerrainChunk(sampler, { x: 3, z: 2 }, 8);
  const far = buildTerrainChunk(sampler, { x: 3, z: 2 }, 32);
  assert.equal(near.ownerId, 'red-gravel');
  assert.equal(near.revision, TERRAIN_REVISION);
  assert.equal(near.bounds.maxEast, medium.bounds.maxEast);
  assert.equal(medium.bounds.maxNorth, far.bounds.maxNorth);
  assert.deepEqual(Array.from(near.positions.slice(0, 3)), Array.from(far.positions.slice(0, 3)));
  assert.deepEqual(Array.from(near.positions.slice(-3)), Array.from(far.positions.slice(-3)));
  assert.equal(supportOnChunk(medium, 200, 160), undefined, 'coarse visual LOD is never collision authority');
  const abort = new AbortController();
  abort.abort(new Error('test abort'));
  assert.throws(() => buildTerrainChunk(sampler, { x: 3, z: 2 }, 2, abort.signal), /test abort/);
  near.dispose();
  assert.equal(near.isDisposed(), true);
  assert.deepEqual(Array.from(near.positions.slice(0, 3)), [0, 0, 0]);
  near.dispose();
});

test('GA21: collision support interpolates the same fixed mesh triangles', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['silent-signal']);
  const chunk = buildTerrainChunk(sampler, { x: 2, z: 1 });
  const foot = supportOnChunk(chunk, 130, 66);
  assert.ok(foot);
  assert.ok(Math.abs(foot.height - sampler.sample(130, 66).height) < 1e-5);
  assert.ok(Math.abs(Math.hypot(foot.normalEast, foot.normalUp, foot.normalNorth) - 1) < 1e-12);
  assert.equal(supportOnChunk(chunk, 192.01, 65), undefined);
  assert.equal(supportOnChunk(chunk, 127.99, 64), undefined);
});

test('GA21: seeded value noise and terrain samples are repeatable', () => {
  assert.equal(valueNoise2D(20270101, 2.25, 3.75), valueNoise2D(20270101, 2.25, 3.75));
  const spec = PLANET_SPECS['red-gravel'];
  const a = createTerrainSampler(spec), b = createTerrainSampler(spec);
  for (const [east, north] of SAMPLE_FIXTURE_POINTS)
    assert.deepEqual(a.sample(east, north), b.sample(east, north));
  assert.equal(a.sample(128, 128).height, 71.88441846031334);
});

test('GA21: 256m fixture matches canonical fixed-seed samples for each planet', () => {
  const expected: Record<keyof typeof PLANET_SPECS, number[]> = {
    'red-gravel': [64.5401778772293, 90.66345255031268, 71.88441846031334, 82.7953586803396, 73.1372530036817, 80.27154996781186, 81.33625921039253],
    'floating-garden': [32.69953079630311, 42.52898528523752, 49.79956268429044, 50.348269551408706, 48.56655897280161, 44.72788413701758, 52.47106502964808],
    'silent-signal': [36.960513156093654, 42.08064605583836, 47.258439892665166, 43.15136644040449, 48.54749218793554, 54.66248612569874, 39.31237559093727],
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
  assert.throws(() => sampler.sample(513, 128), RangeError);
  assert.throws(() => sampler.sample(Number.NaN, 10), RangeError);
});
