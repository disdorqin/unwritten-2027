import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh } from 'three';
import { buildGoalBFloatingGardenTerrain } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain.ts';

test('Goal-B floating-garden candidate renders and supports from the accepted GA21 triangle mesh', () => {
  const terrain = buildGoalBFloatingGardenTerrain('alien-garden-dome');
  try {
    assert.equal(terrain.sampler.revision, 'ga21-terrain-v1');
    assert.equal(terrain.sampler.seed, 20270102);
    assert.deepEqual(terrain.sampler.bounds, { minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512 });
    assert.equal(terrain.group.userData.authority, false);
    assert.equal(terrain.group.userData.supportTrianglesMatchRenderedGeometry, true);
    assert.equal(terrain.group.children.length, 1);
    const ground = terrain.group.children[0] as Mesh;
    const position = ground.geometry.getAttribute('position');
    assert.ok(position.count > 60_000, 'the candidate retains the full near-support triangle terrain');
    assert.ok(ground.geometry.index!.count > 390_000, 'rendered triangles are not a flattened pad');

    for (const [east, north] of [[64, 64], [208, 192], [267.83, 290.97], [511.5, 511.5]]) {
      const support = terrain.supportAt(east, north);
      assert.ok(Number.isFinite(support), `frozen point (${east}, ${north}) has triangle support`);
      assert.equal(terrain.blocked(east, north, support!, .28, 1.8), false);
    }
    assert.equal(terrain.supportAt(-.01, 1), undefined);
    assert.equal(terrain.supportAt(512.01, 1), undefined);
    assert.equal(terrain.blocked(512.01, 1, 40, .28, 1.8), true);
  } finally {
    terrain.dispose();
    terrain.dispose();
  }
  assert.equal(terrain.group.children.length, 0);
  assert.equal(terrain.supportAt(64, 64), undefined, 'disposed support cannot silently fall back to a plane');
  assert.equal(terrain.blocked(64, 64, 40, .28, 1.8), true);
});
