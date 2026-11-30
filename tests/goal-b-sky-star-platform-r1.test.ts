import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, type MeshStandardMaterial } from 'three';
import { buildSkyCityTower } from '../tools/voxel-tavern/town-blockout/sky-city-tower';

test('GB10 star platform is singular, traversable at 1.8m, and keeps the orbital gate locked in both presentations', () => {
  const tower = buildSkyCityTower();
  const gates: Mesh[] = [];
  const rings: Mesh[] = [];
  tower.group.traverse(object => {
    if (object.name === 'solid-door-surface') gates.push(object as Mesh);
    if (object.name === 'sky-city-door-ring-state-trace') rings.push(object as Mesh);
  });
  assert.equal(tower.group.name, 'sky-city-observation-tower');
  assert.equal(tower.group.getObjectByName('sky-city-locked-gate')?.name, 'sky-city-locked-gate');
  assert.equal(gates.length, 1, 'the single star platform has one authoritative physical gate');
  assert.equal(rings.length, 1, 'the locked gate has one visible state ring');
  const slab = gates[0]!;
  const ring = rings[0]!;
  const ringMaterial = ring.material as MeshStandardMaterial;
  assert.equal(slab.visible, true);
  assert.equal(ring.visible, true);
  assert.equal(ringMaterial.emissiveIntensity, .04);

  // The first route point is the ground-side approach. Remaining points step the spiral
  // staircase and continue across the upper deck to the gate approach.
  assert.equal(tower.route.length, 52);
  for (const [x, y, z] of tower.route.slice(1)) {
    assert.equal(tower.supportAt(x, z, y - .01), y, `walk support at ${x},${y},${z}`);
    assert.equal(tower.blocked(x, z, y, .28), false, `1.8m capsule clears route at ${x},${y},${z}`);
  }

  const [gateX, gateY, gateZ] = tower.gate;
  assert.equal(tower.supportAt(gateX, gateZ + 1.25, gateY), gateY);
  assert.equal(tower.blocked(gateX, gateZ + 1.25, gateY, .28), false, 'door front is clear up to the threshold');
  assert.equal(tower.blocked(gateX - 2.2, gateZ, gateY, .28), false, 'west side clearance remains walkable');
  assert.equal(tower.blocked(gateX + 2.2, gateZ, gateY, .28), false, 'east side clearance remains walkable');
  assert.equal(tower.blocked(gateX, gateZ, gateY, .28), true, 'the closed door panel blocks entry');
  assert.equal(tower.blocked(gateX - 1.64, gateZ, gateY, .28), true, 'the west jamb collides');
  assert.equal(tower.blocked(gateX + 1.64, gateZ, gateY, .28), true, 'the east jamb collides');

  const lockedBefore = tower.blocked(gateX, gateZ, gateY, .28);
  tower.setDreamPresentation(true);
  assert.equal(slab.visible, true);
  assert.equal(ring.visible, true, 'dream presentation does not hide the locked ring');
  assert.equal(ringMaterial.emissiveIntensity, .65, 'dream presentation changes only the ring light');
  assert.equal(tower.blocked(gateX, gateZ, gateY, .28), lockedBefore, 'dream state grants no gate authority');
  tower.update(10);
  assert.equal(tower.blocked(gateX, gateZ, gateY, .28), lockedBefore);
  tower.setDreamPresentation(false);
  assert.equal(ringMaterial.emissiveIntensity, .04);
  assert.equal(tower.blocked(gateX, gateZ, gateY, .28), lockedBefore);
});
