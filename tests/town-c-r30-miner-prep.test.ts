import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { mountR30MinerPrep } from '../tools/voxel-tavern/town-blockout/town-c-r30-miner-prep';

test('AX01 supported mine camp preparation station is visible, repeatable, and authority-free', () => {
  const parent = new Group();
  const camp = { east: 12, north: 48, height: -91 };
  const bay = mountR30MinerPrep(parent, camp, (point) => point.east === 16);
  assert.equal(bay.kind, 'ready');
  if (bay.kind !== 'ready') return;
  try {
    assert.deepEqual(bay.site, { east: 16, north: 48, height: -91 });
    assert.ok(bay.group.getObjectByName('ax01-prep-bench'));
    for (const item of ['boots', 'lamp', 'pick']) assert.ok(bay.group.getObjectByName(`ax01-item-${item}`));
    assert.equal(bay.press('place', 'boots').status, 'idle');
    assert.equal(bay.press('start').status, 'active');
    assert.equal(bay.press('place', 'lamp').step, 0);
    assert.equal(bay.press('place', 'boots').step, 1);
    assert.equal(bay.press('place', 'lamp').step, 2);
    assert.equal(bay.press('place', 'pick').status, 'success');
    assert.equal(bay.press('reset').status, 'idle');
    assert.equal(bay.press('start').status, 'active');
    assert.equal(bay.press('cancel').status, 'idle');
    assert.equal(bay.group.getObjectByName('ax01-item-boots')?.userData.assetDescriptor.owner, 'goal-a');
  } finally { bay.dispose(); }
  assert.equal(parent.children.length, 0);
  assert.equal(mountR30MinerPrep(parent, camp, () => false).kind, 'blocked');
});
