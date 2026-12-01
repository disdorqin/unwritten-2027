import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type InstancedMesh } from 'three';
import { createWarriorCityCandidate } from '../tools/voxel-tavern/town-blockout/underground-warrior-city-candidate.js';
import { mountWarriorCa01ArchSample, warriorCa01ArchSample } from '../tools/voxel-tavern/town-blockout/underground-warrior-ca01-arch-sample.js';

test('CA01 KayKit silhouette becomes grounded voxel masonry repeated only at supported street sites', () => {
  const city = createWarriorCityCandidate();
  try {
    assert.equal(warriorCa01ArchSample.owner, 'goal-a');
    assert.equal(warriorCa01ArchSample.domain, 'underground/warrior-city');
    assert.equal(warriorCa01ArchSample.state, 'S0');
    assert.equal(city.ca01Arch.group.userData.assetDescriptor, warriorCa01ArchSample);
    assert.equal(city.ca01Arch.group.parent, city.group);
    assert.deepEqual(city.ca01Arch.sites,[43,57,77,153]);
    assert.equal(city.ca01Arch.group.children.length, 12,'three shared material families per spatial site');
    assert.ok(city.ca01Arch.count>=400&&city.ca01Arch.colliders.length>=140);
    for(const e of city.ca01Arch.sites){
      assert.ok(city.canStand(e,0)&&city.canStand(e,1.7));
      for(const n of [-3.73,3.73])assert.equal(city.canStand(e,n),false,'actual pier blocks feet');
      assert.ok(city.ca01Arch.colliders.some(b=>Math.abs((b.min[0]+b.max[0])/2-e)<.001&&Math.abs(b.min[1])<.001));
    }
    assert.ok(city.canStand(43, 0), 'the existing center route stays walkable beneath the raised arch');
    assert.ok(city.canStand(43, 1.7), 'the existing 3.4m contract opening stays unobstructed');
    assert.ok(city.colliders.length > 0);
    assert.ok(city.ca01Arch.group.children.every((child) =>
      'isInstancedMesh' in child && child.isInstancedMesh === true));
    assert.ok(warriorCa01ArchSample.bounds.maxY >= 7, 'visual arch preserves more than 3.2m of player clearance');
  } finally {
    city.dispose();
  }
  assert.equal(city.ca01Arch.group.children.length, 0);
  assert.equal(city.ca01Arch.group.parent, null);
});

test('CA01 standalone geometry returns same-geometry blockers without claiming floor or domain registration', () => {
  const parent = new Group();
  const sample = mountWarriorCa01ArchSample(parent);
  assert.equal(sample.group.parent, parent);
  assert.ok(sample.count > 0);
  assert.equal('colliders' in sample.group.userData, false);
  assert.ok(sample.colliders.length>0);
  sample.dispose();
  assert.equal(sample.group.children.length, 0);
});
