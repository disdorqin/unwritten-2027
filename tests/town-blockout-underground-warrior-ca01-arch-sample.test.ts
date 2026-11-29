import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh } from 'three';
import { createWarriorCityCandidate } from '../tools/voxel-tavern/town-blockout/underground-warrior-city-candidate.js';
import { mountWarriorCa01ArchSample, warriorCa01ArchSample } from '../tools/voxel-tavern/town-blockout/underground-warrior-ca01-arch-sample.js';

test('CA01 KayKit arch silhouette is re-authored as native visual masonry without changing city passage authority', () => {
  const city = createWarriorCityCandidate();
  try {
    assert.equal(warriorCa01ArchSample.owner, 'goal-a');
    assert.equal(warriorCa01ArchSample.domain, 'underground/warrior-city');
    assert.equal(warriorCa01ArchSample.state, 'S0');
    assert.equal(city.ca01Arch.group.userData.assetDescriptor, warriorCa01ArchSample);
    assert.equal(city.ca01Arch.group.parent, city.group);
    assert.equal(city.ca01Arch.group.children.length, 3, 'three shared pixel-stone material families');
    assert.ok(city.ca01Arch.count >= 40, 'segmented arch and masonry have visible authored detail');
    assert.ok(city.canStand(43, 0), 'the existing center route stays walkable beneath the raised arch');
    assert.ok(city.canStand(43, 1.7), 'the existing 3.4m contract opening stays unobstructed');
    assert.ok(city.colliders.length > 0);
    assert.ok(city.ca01Arch.group.children.every((child) => child instanceof InstancedMesh));
    assert.ok(warriorCa01ArchSample.bounds.maxY >= 7, 'visual arch preserves more than 3.2m of player clearance');
  } finally {
    city.dispose();
  }
  assert.equal(city.ca01Arch.group.children.length, 0);
  assert.equal(city.ca01Arch.group.parent, null);
});

test('CA01 sample owns no floor support or collider registration', () => {
  const parent = new Group();
  const sample = mountWarriorCa01ArchSample(parent);
  assert.equal(sample.group.parent, parent);
  assert.ok(sample.count > 0);
  assert.equal('colliders' in sample.group.userData, false);
  sample.dispose();
  assert.equal(sample.group.children.length, 0);
});
