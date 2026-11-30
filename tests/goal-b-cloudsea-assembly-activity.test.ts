import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBCloudSeaStarport } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-starport.ts';
import { createGoalBCloudSeaAssemblyActivity } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-assembly-activity.ts';
import { createGoalBStarportAssemblyVisual } from '../tools/voxel-tavern/town-blockout/goal-b-starport-assembly-visual.ts';

const center = { east: 320, north: 670 };
const supportAt = (east: number, north: number) => 502 + east * .025 + north * .012;

test('BX01 assembly is locally playable, ordered, replayable, and releases owned scene resources', () => {
  const starport = createGoalBCloudSeaStarport({ center, supportAt });
  const assembly = createGoalBStarportAssemblyVisual(starport);
  const activity = createGoalBCloudSeaAssemblyActivity(starport, stage => assembly.setPreviewStage(stage));
  const marker = starport.markers.find(item => item.id === 'assembly')!;
  const foot = { east: marker.east, north: marker.north, height: supportAt(marker.east, marker.north) };
  try {
    assert.equal(activity.focus(foot).accepted, true);
    assert.equal(activity.start('keyboard', 10).accepted, true);
    assert.equal(activity.install('booster', 'keyboard', 20).reason, 'wrong-part');
    assert.equal(activity.install('snow-wing', 'keyboard', 30).stage, 'wing-installed');
    assert.equal(activity.install('booster', 'touch', 40).stage, 'booster-installed');
    assert.equal(activity.install('navigation-core', 'touch', 50).state, 'success');
    assert.equal(assembly.stage, 'assembled');
    assert.equal(activity.release()?.accepted, true);
    assert.equal(assembly.stage, 'staged');
    assert.equal(activity.focus(foot).accepted, true);
    assert.equal(activity.start('touch', 100).accepted, true);
    assert.equal(activity.install('snow-wing', 'keyboard', 120_101).reason, 'expired');
    assert.equal(assembly.stage, 'staged');
  } finally {
    activity.dispose();
    assembly.dispose();
    starport.dispose();
  }
  assert.throws(() => activity.snapshot(), /disposed/);
  assert.equal(starport.group.children.length, 0);
});

test('BX01 rejects distant, occluded, unstarted, and invalid actions', () => {
  const starport = createGoalBCloudSeaStarport({ center, supportAt });
  const activity = createGoalBCloudSeaAssemblyActivity(starport, () => {});
  const marker = starport.markers.find(item => item.id === 'assembly')!;
  const height = supportAt(marker.east, marker.north);
  try {
    assert.equal(activity.focus({ east: marker.east + 5, north: marker.north, height }).reason, 'out-of-reach');
    assert.equal(activity.focus({ east: marker.east, north: marker.north, height }, false).reason, 'occluded');
    assert.equal(activity.install('snow-wing', 'keyboard', 1).reason, 'not-active');
    assert.equal(activity.focus({ east: marker.east, north: marker.north, height }).accepted, true);
    assert.equal(activity.start('keyboard', 0).accepted, true);
    assert.equal(activity.install('snow-wing', 'invalid' as never, 1).reason, 'invalid-input');
  } finally {
    activity.dispose();
    starport.dispose();
  }
});
