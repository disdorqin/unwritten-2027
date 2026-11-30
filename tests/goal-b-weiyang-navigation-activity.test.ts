import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBWeiyangMainRing } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring.ts';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';
import { createGoalBWeiyangNavigationActivity } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-navigation-activity.ts';

test('BX05 bridge navigation simulation is footed, repeatable, time-bounded, and visual-only', () => {
  const ring = createGoalBWeiyangMainRing();
  const cabins = createGoalBWeiyangCanonCabins(ring);
  const bridge = cabins.cabins.find(cabin => cabin.id === 'bridge')!;
  const activity = createGoalBWeiyangNavigationActivity(cabins);
  try {
    assert.equal(activity.group.parent, bridge.room);
    assert.equal(activity.group.userData.authority, false);
    assert.equal(activity.group.position.z, -3.4, 'the dial prop remains on the existing chart table');
    assert.ok(Math.abs(Math.hypot(activity.anchor.east-bridge.port.east,activity.anchor.north-bridge.port.north)-Math.hypot(3.55,1.8))<1e-6,
      'focus anchor is on the clear approach side, not behind the solid chart table');
    assert.equal(cabins.floorHeightAt(activity.anchor.east, activity.anchor.north, 'bridge'), activity.anchor.height);
    const foot = activity.anchor;
    assert.equal(activity.start('keyboard', 0).reason, 'not-focused');
    assert.equal(activity.focus({ ...foot, height: foot.height + 1 }).reason, 'out-of-reach');
    assert.equal(activity.focus(foot, false).reason, 'occluded');
    assert.equal(activity.focus(foot).accepted, true);
    assert.equal(activity.start('touch', 10).accepted, true);
    assert.equal(activity.rotateDial(0, 1, 'keyboard', 20).bearings[0], 1);
    assert.equal(activity.rotateDial(0, 1, 'touch', 30).bearings[0], 2);
    assert.equal(activity.rotateDial(2, -1, 'keyboard', 40).bearings[2], 3);
    assert.equal(activity.snapshot().state, 'success');
    assert.equal(activity.focus(foot).state, 'success');
    assert.equal(activity.snapshot().progress, 3);
    assert.equal(activity.start('touch', 50).accepted, true);
    assert.deepEqual(activity.snapshot().bearings, [0, 0, 0]);
    activity.rotateDial(0, 1, 'keyboard', 60);activity.rotateDial(0, 1, 'keyboard', 70);
    activity.rotateDial(2, -1, 'keyboard', 80);
    assert.equal(activity.snapshot().state, 'success');
    assert.equal(activity.release()?.accepted, true);
    assert.equal(activity.snapshot().bearings.join(','), '0,0,0');
    assert.equal(activity.focus(foot).accepted, true);
    assert.equal(activity.start('keyboard', 100).accepted, true);
    assert.equal(activity.rotateDial(0, 1, 'keyboard', 120_101).reason, 'expired');
    assert.equal(activity.snapshot().state, 'idle');
    assert.equal(activity.rotateDial(4, 1, 'keyboard', 120_102).reason, 'not-active');
  } finally {
    activity.dispose();
    cabins.dispose();
    ring.dispose();
  }
  assert.throws(() => activity.snapshot(), /disposed/);
  assert.equal(bridge.room.getObjectByName('weiyang-navigation-simulation-console'), undefined);
});
