import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Vector3 } from 'three';
import { createQ1SummitSourceProvider } from '../../../src/client/world-v4/legacy/q1/q1-summit-source-provider';
import { mountMainSummitWingRack } from '../../../tools/voxel-tavern/town-blockout/main-summit-wing-rack';
import { mountCloudTerraceArt } from '../../../tools/voxel-tavern/town-blockout/main-summit-cloud-terrace-art';
import { buildCloudStoneRing } from '../../../tools/voxel-tavern/town-blockout/main-summit-cloud-terrace-ring';

test('summit source providers retain source collision and wing state under rigid parent transforms', () => {
  const parent = new Group();
  const rack = mountMainSummitWingRack(parent);
  const terrace = mountCloudTerraceArt(parent);
  const rackProvider = createQ1SummitSourceProvider(rack);
  const terraceProvider = createQ1SummitSourceProvider(terrace);
  try {
    let stateDifference = false;
    for (const yaw of [0, 0.7, -1.8]) {
      parent.position.set(300, 7, -676);
      parent.rotation.y = yaw;
      parent.updateWorldMatrix(true, true);
      for (let east = 66; east <= 69; east += 0.1) for (let north = 1014; north <= 1018; north += 0.1) {
        const world = new Vector3(east, 800, -north).applyMatrix4(parent.matrixWorld);
        const foot = { east: world.x, north: -world.z, height: world.y };
        const recovered = world.clone().applyMatrix4(parent.matrixWorld.clone().invert());
        rack.setClaimed(false);
        const unclaimed = rack.blocked(recovered.x, -recovered.z, recovered.y, 0.27, 1.8);
        assert.equal(rackProvider.blocked(foot, 0.27, 1.8), unclaimed);
        rack.setClaimed(true);
        const claimed = rack.blocked(recovered.x, -recovered.z, recovered.y, 0.27, 1.8);
        assert.equal(rackProvider.blocked(foot, 0.27, 1.8), claimed);
        if (claimed !== unclaimed) stateDifference = true;
      }
      for (const east of [-11.7, -11, -10.35, -8, -5.65, -5, -4.3]) {
        for (const north of [-15.77, -15.75, -15, -14.25, -14.23]) {
          const world = new Vector3(east, 347, -north).applyMatrix4(parent.matrixWorld);
          const foot = { east: world.x, north: -world.z, height: world.y };
          const recovered = world.clone().applyMatrix4(parent.matrixWorld.clone().invert());
          assert.equal(terraceProvider.blocked(foot, 0.27, 1.8), terrace.blocked(recovered.x, -recovered.z, recovered.y, 0.27, 1.8));
        }
      }
    }
    assert.ok(stateDifference, 'cloth claim state must affect collision');
    parent.scale.set(2, 1, 1);
    assert.equal(rackProvider.blocked({ east: 0, north: 0, height: 0 }, 0.27, 1.8), undefined);
    parent.scale.set(1, 1, 1);
    assert.equal(rackProvider.blocked({ east: NaN, north: 0, height: 0 }, 0.27, 1.8), undefined);
  } finally {
    rack.dispose();
    terrace.dispose();
  }
  assert.equal(rackProvider.blocked({ east: 0, north: 0, height: 0 }, 0.27, 1.8), undefined);
});

test('stone ring keeps its strict opening and original non-expanded foot boundary', () => {
  const parent = new Group();
  const ring = buildCloudStoneRing();
  parent.add(ring.group);
  const provider = createQ1SummitSourceProvider(ring);
  try {
    const point = (x: number, n: number) => ({ east: -8 + x, north: -15 + n, height: 347 });
    assert.equal(provider.blocked(point(0, 0), 0.27, 1.8), false);
    assert.equal(provider.blocked(point(2.34, 0), 0.27, 1.8), false);
    assert.equal(provider.blocked(point(2.36, 0), 0.27, 1.8), true);
    assert.equal(provider.blocked(point(3.64, 0), 0.27, 1.8), true);
    assert.equal(provider.blocked(point(3.66, 0), 0.27, 1.8), false);
    assert.equal(provider.blocked(point(3, 0.77), 0.27, 1.8), false);
    assert.equal(provider.blocked(point(3, 0.75), 0.27, 1.8), true);
  } finally {
    ring.dispose();
  }
});
