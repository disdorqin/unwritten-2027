import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { mountR30CrystalObservation } from '../tools/voxel-tavern/town-blockout/town-c-r30-crystal-observation';
import { crystalCavernPlan, type CrystalCavernFrame } from '../tools/voxel-tavern/town-blockout/underground-crystal-cavern';
import { r30CrystalDomain } from '../tools/voxel-tavern/town-blockout/town-c-r30-crystal-support';

test('AX02 cavern observation needs an accepted overlook foot and actual sight target, then resets locally', () => {
  const parent = new Group();
  const frame: CrystalCavernFrame = { east: 10, north: 20, height: -140, yaw: 0, domainId: r30CrystalDomain };
  const observation = mountR30CrystalObservation(parent, frame);
  try {
    assert.ok(observation.group.getObjectByName('ax02-crystal-observation-console'));
    assert.ok(observation.group.getObjectByName('ax02-observation-lens'));
    const foot = { east: frame.east + crystalCavernPlan.overlook.east, north: frame.north + crystalCavernPlan.overlook.north, height: frame.height + crystalCavernPlan.overlook.height, domainId: r30CrystalDomain };
    assert.equal(observation.observe('15', { ...foot, east: foot.east + 8 }, () => true), 'out-of-position');
    assert.equal(observation.observe('15', foot, () => false), 'not-aimed');
    assert.equal(observation.observe('999', foot, () => true), 'unknown');
    assert.equal(observation.observe('15', foot, (point) => point === observation.targets.get('15')), 'observed');
    assert.deepEqual(observation.observed(), ['15']);
    assert.equal(observation.observe('16', foot, () => true), 'observed');
    observation.reset();
    assert.deepEqual(observation.observed(), []);
    assert.equal(observation.group.getObjectByName('ax02-cluster-indicator-15')?.userData.assetDescriptor.owner, 'goal-a');
  } finally { observation.dispose(); }
  assert.equal(parent.children.length, 0);
});
