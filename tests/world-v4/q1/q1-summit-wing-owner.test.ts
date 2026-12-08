import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { bindQ1SummitWingOwner, q1SummitWingOwnerPath } from '../../../src/client/world-v4/legacy/q1/q1-summit-wing-owner';
import { mountMainSummitWingRack } from '../../../tools/voxel-tavern/town-blockout/main-summit-wing-rack';

function mountedOwner() {
  const scene = new Group();
  const production = new Group(); production.name = q1SummitWingOwnerPath[0];
  scene.add(production);
  const assembly = new Group(); assembly.name = q1SummitWingOwnerPath[1]; production.add(assembly);
  const facilities = new Group(); facilities.name = q1SummitWingOwnerPath[2]; assembly.add(facilities);
  return { scene, production, facilities, rack: mountMainSummitWingRack(facilities) };
}

test('wing owner forwards accepted claim state and native collision to one live rack', () => {
  const { scene, production, rack } = mountedOwner();
  const bound = bindQ1SummitWingOwner(scene, production, rack)!;
  assert.ok(bound);
  let difference = false;
  try {
    for (let east = 66; east <= 69; east += .1) for (let north = 1014; north <= 1018; north += .1) {
      const foot = { east, north, height: 800 };
      assert.equal(bound.applyClaimedState(false), true);
      const before = bound.blocked(foot, .27, 1.8);
      assert.equal(before, rack.blocked(east, north, 800, .27, 1.8));
      assert.equal(bound.applyClaimedState(true), true);
      const after = bound.blocked(foot, .27, 1.8);
      assert.equal(after, rack.blocked(east, north, 800, .27, 1.8));
      difference ||= before !== after;
    }
    assert.ok(difference, 'the original cloth collider must change with claim state');
  } finally { rack.dispose(); }
  assert.equal(bound.applyClaimedState(false), false);
  assert.equal(bound.blocked({ east: 68, north: 1016, height: 800 }, .27, 1.8), undefined);
  bound.dispose();
});

test('duplicate, wrong native handle and legacy ZA22 owner fail closed', () => {
  const { scene, production, facilities, rack } = mountedOwner();
  const bound = bindQ1SummitWingOwner(scene, production, rack)!;
  // ZA22's extras can be a sibling outside the canonical production subtree.
  const duplicate = mountMainSummitWingRack(scene);
  try {
    assert.equal(bindQ1SummitWingOwner(scene, production, rack), undefined);
    assert.equal(bound.applyClaimedState(true), false);
    assert.equal(bound.blocked({ east: 68, north: 1016, height: 800 }, .27, 1.8), undefined);
    duplicate.group.removeFromParent();
    assert.equal(bindQ1SummitWingOwner(scene, production, duplicate), undefined);
    assert.equal(bound.applyClaimedState(true), true);
    production.name = 'main-summit-assembly';
    assert.equal(bindQ1SummitWingOwner(scene, production, rack), undefined);
    production.name = q1SummitWingOwnerPath[0];
    production.add(rack.group);
    assert.equal(bound.applyClaimedState(false), false);
    facilities.add(rack.group);
    const extraFacilities = new Group(); extraFacilities.name = facilities.name;
    facilities.parent!.add(extraFacilities);
    assert.equal(bindQ1SummitWingOwner(scene, production, rack), undefined);
  } finally { bound.dispose(); rack.dispose(); duplicate.dispose(); }
});

test('stable collision queries do not rescan, while late deep duplicates invalidate and disposal removes listeners', () => {
  const { scene, production, rack } = mountedOwner();
  const sibling = new Group(), deep = new Group();
  scene.add(sibling); sibling.add(deep);
  const bound = bindQ1SummitWingOwner(scene, production, rack)!;
  const traverse = scene.traverse;
  let scans = 0;
  scene.traverse = function(callback) { scans++; return traverse.call(this, callback); };
  const foot = { east: 68, north: 1016, height: 800 };
  const duplicate = mountMainSummitWingRack(new Group());
  try {
    for (let index = 0; index < 100; index++) assert.equal(typeof bound.blocked(foot, .27, 1.8), 'boolean');
    assert.equal(scans, 0);
    deep.add(duplicate.group);
    assert.equal(bound.blocked(foot, .27, 1.8), undefined);
    assert.equal(scans, 1);
    for (let index = 0; index < 100; index++) assert.equal(bound.blocked(foot, .27, 1.8), undefined);
    assert.equal(scans, 1);
    duplicate.group.removeFromParent();
    assert.equal(typeof bound.blocked(foot, .27, 1.8), 'boolean');
    assert.equal(scans, 2);
    // Add a whole new subtree, then mutate it before the next lazy rescan.
    const late = new Group(); deep.add(late); late.add(duplicate.group);
    assert.equal(bound.applyClaimedState(true), false);
    assert.equal(scans, 3);
    duplicate.group.removeFromParent();
    production.removeFromParent();
    assert.equal(bound.blocked(foot, .27, 1.8), undefined);
    scene.add(production);
    assert.equal(typeof bound.blocked(foot, .27, 1.8), 'boolean');
    bound.dispose(); bound.dispose();
    assert.equal(bound.blocked(foot, .27, 1.8), undefined);
    assert.equal(bound.applyClaimedState(true), false);
    traverse.call(scene, node => {
      const listeners = (node as unknown as { _listeners?: Record<string, unknown[]> })._listeners;
      assert.equal(listeners?.childadded?.length ?? 0, 0);
      assert.equal(listeners?.childremoved?.length ?? 0, 0);
    });
  } finally { bound.dispose(); rack.dispose(); duplicate.dispose(); scene.traverse = traverse; }
});
