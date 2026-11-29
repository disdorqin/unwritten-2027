import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Mesh, Vector3 } from 'three';
import {
  createSilentImpactCrater, createSilentObservationCenter,
  createSilentRelayStation, createSilentStargazingPlatform,
} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/silent-signal-pois';

test('GA24: relay, observation array, and open-air platform are measurable low-poly assets', () => {
  const assets = [createSilentRelayStation(), createSilentObservationCenter(), createSilentStargazingPlatform()];
  try {
    assert.deepEqual(assets.map(({ id }) => id), [
      'signal-relay-station', 'observation-center-array', 'silent-stargazing-platform',
    ]);
    assert.deepEqual(assets.map(({ size }) => [size.east, size.north]), [[24, 24], [40, 32], [48, 32]]);
    for (const asset of assets) {
      assert.ok(asset.group.children.length >= 20, `${asset.id} has distinguishable structural/detail pieces`);
      assert.ok(asset.collision.some(({ role }) => role === 'support'));
      assert.ok(asset.collision.some(({ role }) => role === 'blocker'));
      const bounds = new Box3().setFromObject(asset.group);
      const dims = bounds.getSize(new Vector3());
      assert.ok(Number.isFinite(dims.x + dims.y + dims.z));
      assert.ok(dims.x <= asset.size.east + 1.5, `${asset.id} east extent`);
      assert.ok(dims.z <= asset.size.north + 1.5, `${asset.id} north extent`);
      assert.ok(dims.y <= asset.size.height + 1.5, `${asset.id} height`);
      asset.group.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        const positions = obj.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          assert.ok(Number.isFinite(positions.getX(i)) && Number.isFinite(positions.getY(i)) && Number.isFinite(positions.getZ(i)));
        }
      });
    }
  } finally {
    assets.forEach((asset) => { asset.dispose(); asset.dispose(); });
  }
});

test('GA24: crater is an exact visual/support triangulation with frozen ranges', () => {
  const crater = createSilentImpactCrater(75, 16, 5);
  try {
    assert.equal(crater.id, 'impact-crater-ring');
    assert.deepEqual([crater.size.east, crater.size.north], [150, 150]);
    assert.equal(crater.supportGeometry, crater.group.children[0] instanceof Mesh ? crater.group.children[0].geometry : undefined);
    assert.equal(crater.collision.length, 0, 'the bowl is not replaced by a false flat support box');
    const geometry = crater.supportGeometry!;
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const indices = geometry.getIndex();
    assert.ok(positions.count > 1000);
    assert.ok(indices && indices.count > 6000);
    for (let i = 0; i < normals.count; i++) {
      if (Math.abs(normals.getY(i)) > 1e-8) assert.ok(normals.getY(i) > 0, `crater surface normal ${i}`);
    }
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      assert.ok(Number.isFinite(positions.getX(i) + y + positions.getZ(i)));
      low = Math.min(low, y); high = Math.max(high, y);
    }
    assert.ok(low <= -15 && high >= 4);
    assert.throws(() => createSilentImpactCrater(59, 16, 5), RangeError);
  } finally {
    crater.dispose();
    crater.dispose();
  }
});
