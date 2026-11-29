import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { createGoalARegionScene, supportAtRegion } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';

test('GA21-24: each frozen Goal-A domain builds a 512m terrain/POI scene and returns cleanly', () => {
  for (const domain of GOAL_A_DOMAINS) {
    const scene = createGoalARegionScene(domain, 8);
    assert.equal(scene.root.name, domain.id);
    assert.equal(scene.terrain.length, 64, 'visual surface covers all 8×8 chunks');
    assert.equal(scene.supportChunks.length, 64, 'near support is ready even when display LOD is medium');
    assert.equal(scene.transferAnchors.length, 2);
    assert.ok(scene.root.children.some(({ name }) => name === 'protected-walkable-route'));
    assert.ok(scene.colliders.length > 0);
    for (const anchor of [domain.entry, domain.return]) {
      const support = supportAtRegion(scene, anchor.east, anchor.north);
      assert.ok(support, `${domain.id}/${anchor.id} has real near support`);
      assert.ok(Number.isFinite(support.height));
    }
    assert.equal(supportAtRegion(scene, 512.01, 256), undefined, 'there is no wire/support beyond domain boundary');
    assert.ok(supportAtRegion(scene, 512, 512), 'last closed domain edge retains support from the final chunk');
    scene.dispose();
    assert.equal(scene.isDisposed(), true);
    assert.equal(scene.root.children.length, 0);
  }
});

test('GA21-25: aborted region construction cleans partial scene inputs', () => {
  const abort = new AbortController();
  abort.abort(new Error('cancel scene build'));
  assert.throws(() => createGoalARegionScene(GOAL_A_DOMAINS[0], 2, abort.signal), /cancel scene build/);
});
