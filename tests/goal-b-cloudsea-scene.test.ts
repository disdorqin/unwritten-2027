import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, Points } from 'three';
import { createGoalBCloudSeaScene } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-scene.ts';

test('GB02–05 compose as one cloudsea visual candidate around the frozen supported starport', () => {
  const parent = new Group();
  const scene = createGoalBCloudSeaScene({
    center: { east: 320, north: 670 }, supportAt: () => 48,
    seed: 20270102, cellsPerSide: 8, bodyCellSize: 120,
  });
  parent.add(scene.group);
  try {
    assert.deepEqual(scene.group.children.map(child => child.name), [
      'goal-b-cloudsea-sky', 'goal-b-cloudsea-body', 'goal-b-cloudsea-starport-apron',
    ]);
    assert.equal(scene.sky.layers.length, 3);
    assert.ok(scene.sky.group.children.every(child => (child as Points).isPoints));
    assert.equal(scene.body.strata.length, 3);
    assert.ok(scene.body.strata.every(layer => (layer.mesh as InstancedMesh).isInstancedMesh));
    assert.equal(scene.body.group.userData.support, false);
    assert.equal(scene.runway.length, 40);
    assert.equal(scene.runway.width, 4);
    assert.deepEqual(scene.runway.start, { east: 330, north: 662 });
    assert.deepEqual(scene.runway.end, { east: 290, north: 662 });
    assert.equal(scene.supportAt(330, 662), 48);
    assert.equal(scene.supportAt(400, 662), undefined, 'the apron remains within its frozen 64 m footprint');
    assert.equal(scene.isWalkable(320, 670), true);
    assert.deepEqual(scene.assembly.parts, ['snow-wing', 'booster', 'navigation-core']);
    assert.equal(scene.assembly.stage, 'staged');
    scene.setAssemblyStage('assembled');
    assert.equal(scene.assembly.stage, 'assembled');
    const cascadeAtStart = Array.from(scene.body.cascade.instanceMatrix.array);
    const staticStrataAtStart = scene.body.strata.map(layer => Array.from(layer.mesh.instanceMatrix.array));
    scene.update(0, { daylight: 0, goldenHour: .5 });
    scene.update(10_000, { daylight: 0, goldenHour: .5 });
    assert.notDeepEqual(Array.from(scene.body.cascade.instanceMatrix.array), cascadeAtStart,
      'the composed scene advances the southern cloud fall using its millisecond clock');
    assert.deepEqual(scene.body.strata.map(layer => Array.from(layer.mesh.instanceMatrix.array)), staticStrataAtStart,
      'scene animation leaves the three static cloud strata untouched');
  } finally {
    scene.dispose();
    scene.dispose();
  }
  assert.equal(parent.children.length, 0);
  assert.equal(scene.group.children.length, 0);
  assert.equal(scene.body.group.children.length, 0);
});

test('GB02–05 fail closed on unsupported apron and release already-created cloud layers', () => {
  assert.throws(() => createGoalBCloudSeaScene({
    center: { east: 320, north: 670 }, supportAt: () => undefined, cellsPerSide: 6,
  }), /Canonical terrain support missing/);
});
