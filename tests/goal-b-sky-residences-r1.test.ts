import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSkyCityDistrict, skyCityDistrictPlots } from '../tools/voxel-tavern/town-blockout/sky-city-district';
import { buildSkyCityIsland } from '../tools/voxel-tavern/town-blockout/sky-city-island';

type Foot = { x: number; z: number };

function walkLine(blocked: (x: number, z: number, feet: number, radius: number) => boolean,
  from: Foot, to: Foot, radius = .28) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(distance / .05));
  const path: Foot[] = [];
  for (let step = 0; step <= steps; step++) {
    const point = {
      x: from.x + (to.x - from.x) * step / steps,
      z: from.z + (to.z - from.z) * step / steps,
    };
    assert.equal(blocked(point.x, point.z, 0, radius), false,
      `blocked at ${point.x.toFixed(2)},${point.z.toFixed(2)}`);
    path.push(point);
  }
  return path;
}

test('GB11 keeps canon clinic and seed-store plots bound to the supplied island support', () => {
  const acceptedSupport = buildSkyCityDistrict(() => true);
  assert.ok(acceptedSupport.accepted.includes('医务室'));
  assert.ok(acceptedSupport.accepted.includes('种子库'));

  // Both service rooms have an open front portal at their existing fixed plot.
  walkLine(acceptedSupport.blocked, { x: 22, z: 19.2 }, { x: 22, z: 12.8 });
  walkLine(acceptedSupport.blocked, { x: 34, z: 11.2 }, { x: 34, z: 4.8 });
  assert.equal(acceptedSupport.blocked(26, 13, 0, .28), true, 'clinic outer wall remains a solid boundary');

  // If canonical support declines a building footprint, no candidate home is emitted there.
  const noSupport = buildSkyCityDistrict(() => false);
  assert.equal(noSupport.accepted.length, 0);
  assert.deepEqual(skyCityDistrictPlots.map(plot => plot.name).filter(name => noSupport.accepted.includes(name)), []);
});

test('GB11 ordinary residences complete the seven-unit cluster on actual island support', () => {
  const island = buildSkyCityIsland();
  const homes = skyCityDistrictPlots.filter(plot => plot.use === 'home');
  assert.equal(homes.length, 6);
  for (const home of homes) {
    for (let x = home.x - home.w / 2; x <= home.x + home.w / 2; x += .5) {
      for (let z = home.z - home.d / 2; z <= home.z + home.d / 2; z += .5) {
        assert.equal(island.supports(x, z, .28), true, `${home.name} footprint at ${x},${z}`);
      }
    }
  }
  island.group.clear();
});

test('GB11 ordinary residences stay shut while the three designated service interiors remain open', () => {
  const district = buildSkyCityDistrict(() => true);
  const residences = skyCityDistrictPlots.filter(plot => plot.use === 'home');
  assert.equal(residences.length, 6, 'six houses plus the existing observatory dormitory make seven residential units');
  assert.ok(district.accepted.includes('西一民居'));
  assert.ok(district.accepted.includes('南一民居'));

  for (const residence of residences) {
    const doorZ = residence.z + residence.d / 2 + .14;
    // Ordinary houses are present as real structures but remain shut; only the
    // observatory dormitory, clinic, and seed store are chapter interiors.
    walkLine(district.blocked,
      { x: residence.x, z: doorZ + .70 },
      { x: residence.x, z: doorZ + .44 });
    assert.equal(district.blocked(residence.x, doorZ, 0, .28), true,
      `${residence.name} has a visible, collision-backed closed door`);
    assert.equal(district.blocked(residence.x + residence.w / 2, residence.z, 0, .28), true,
      `${residence.name} keeps its masonry boundary solid`);
  }
});
