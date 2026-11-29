import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSkyCityDistrict, skyCityDistrictPlots } from '../tools/voxel-tavern/town-blockout/sky-city-district';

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

test('GB11 ordinary residence doors are visually open and no longer register a full-width solid panel', () => {
  const district = buildSkyCityDistrict(() => true);
  const residence = skyCityDistrictPlots.find(plot => plot.use === 'home');
  assert.ok(residence);

  const entryZ = residence.z + residence.d / 2;
  // The exterior approach and interior aisle share the existing plot axis.
  walkLine(district.blocked,
    { x: residence.x, z: entryZ + 2.4 },
    { x: residence.x, z: residence.z + .15 });
  walkLine(district.blocked,
    { x: residence.x, z: residence.z + .15 },
    { x: residence.x, z: entryZ + 2.4 });

  // Adjacent masonry and a nearby furniture footprint must still block; this is
  // an opening fix, not a global weakening of residence collision.
  assert.equal(district.blocked(residence.x + residence.w / 2, residence.z, 0, .28), true);
  assert.equal(district.blocked(residence.x - 1.93, residence.z - 1.27, 0, .28), true,
    'the bed remains a real interior obstacle');
});
