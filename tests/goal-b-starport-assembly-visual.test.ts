import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { Box3, Object3D, Vector3 } from 'three';
import { createGoalBStarportAssemblyVisual } from '../tools/voxel-tavern/town-blockout/goal-b-starport-assembly-visual.js';
import { createGoalBCloudSeaStarport } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-starport.js';

const center = { east: 320, north: 670 };
const apron = createGoalBCloudSeaStarport({ center, supportAt: () => 3 });
after(() => apron.dispose());

function byName(root: Object3D, name: string) {
  const object = root.getObjectByName(name);
  assert.ok(object, `missing ${name}`);
  return object;
}

function partBounds(part: Object3D) {
  part.updateMatrixWorld(true);
  return new Box3().setFromObject(part);
}

function close(a: Vector3, b: Vector3, epsilon = 1e-6) {
  assert.ok(a.distanceTo(b) <= epsilon, `${a.toArray()} != ${b.toArray()}`);
}

test('Goal-B visual-only assembly has three fitted slots and canonical mounted alignment', () => {
  const baselineChildren = apron.group.children.length;
  const preview = createGoalBStarportAssemblyVisual(apron);
  assert.deepEqual(preview.parts, ['snow-wing', 'booster', 'navigation-core']);
  assert.equal(preview.group.parent, apron.group);
  assert.equal(preview.group.userData.visualOnly, true);
  assert.equal(preview.group.userData.collision, false);
  assert.equal(preview.group.userData.resourceAuthority, false);
  assert.equal(preview.group.userData.persistent, false);

  for (const part of preview.parts) {
    const plate = byName(preview.group, `goal-b-assembly-slot-${part}`);
    const rim = byName(preview.group, `goal-b-assembly-slot-rim-${part}`);
    assert.ok(plate.type === 'Mesh' && 'geometry' in plate);
    assert.ok(rim.type === 'Mesh' && 'geometry' in rim);
  }
  const core = byName(preview.group, 'goal-b-navigation-core-visual-only');
  assert.equal(core.userData.visualOnly, true);
  assert.equal(core.userData.collision, false);
  assert.equal(core.userData.resourceAuthority, false);
  assert.equal(core.userData.persistent, false);
  byName(core, 'goal-b-navigation-core-crystal');
  byName(core, 'goal-b-navigation-core-cradle');

  // Every part fits its own rack in staged state, with gaps between staged assets.
  const wing = byName(preview.group, 'snow-wing');
  const booster = byName(preview.group, 'flight-booster');
  const wingBounds = partBounds(wing);
  const boosterBounds = partBounds(booster);
  const coreBounds = partBounds(core);
  const wingPlate = partBounds(byName(preview.group, 'goal-b-assembly-slot-snow-wing'));
  const boosterPlate = partBounds(byName(preview.group, 'goal-b-assembly-slot-booster'));
  const corePlate = partBounds(byName(preview.group, 'goal-b-assembly-slot-navigation-core'));
  assert.ok(wingBounds.min.x >= wingPlate.min.x && wingBounds.max.x <= wingPlate.max.x);
  assert.ok(boosterBounds.min.x >= boosterPlate.min.x && boosterBounds.max.x <= boosterPlate.max.x);
  assert.ok(coreBounds.min.x >= corePlate.min.x && coreBounds.max.x <= corePlate.max.x);
  assert.ok(wingBounds.max.x < boosterBounds.min.x);
  assert.ok(boosterBounds.max.x < coreBounds.min.x);
  // Assembly marker is 21 m east of the apron center; runway ends at +10 m.
  // The westmost staged item therefore stays outside the surveyed runway envelope.
  assert.ok(preview.group.position.x + wingBounds.min.x > 10);

  preview.setPreviewStage('assembled');
  preview.group.updateMatrixWorld(true);
  const wingSocket = byName(wing, 'mount:boosterBay').getWorldPosition(new Vector3());
  const boosterSocket = byName(booster, 'mount:wingSocket').getWorldPosition(new Vector3());
  close(wingSocket, boosterSocket);
  const boosterCoreSocket = byName(booster, 'mount:navigationCore').getWorldPosition(new Vector3());
  const coreMount = byName(core, 'mount:navigationCore').getWorldPosition(new Vector3());
  close(boosterCoreSocket, coreMount);
  assert.equal(core.parent, booster);

  preview.dispose();
  assert.equal(apron.group.children.length, baselineChildren);
});

test('preview state changes are deterministic, resource-neutral, and dispose exactly once', () => {
  const baselineChildren = apron.group.children.length;
  const preview = createGoalBStarportAssemblyVisual(apron);
  const resources = new Set<{ dispose: () => void; addEventListener: (type: string, listener: () => void) => void }>();
  preview.group.traverse(object => {
    if ((object.type === 'Mesh' || object.type === 'InstancedMesh') && 'geometry' in object && 'material' in object) {
      resources.add(object.geometry as never);
      const materialList = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materialList) resources.add(material);
    }
  });
  const counts = new Map<object, number>();
  for (const resource of resources) {
    counts.set(resource, 0);
    resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource)! + 1));
  }

  const sequence = ['staged', 'wing-installed', 'booster-installed', 'assembled'] as const;
  for (let cycle = 0; cycle < 20; cycle++) {
    for (const stage of sequence) {
      preview.setPreviewStage(stage);
      assert.equal(preview.stage, stage);
      assert.equal(preview.group.parent, apron.group);
      assert.equal(preview.group.userData.persistent, false);
      preview.group.updateMatrixWorld(true);
      assert.equal(preview.group.getObjectByName('goal-b-navigation-core-crystal') !== null, true);
    }
  }
  assert.equal(resources.size, counts.size, 'changing stages must not allocate meshes/materials');
  preview.dispose();
  preview.dispose();
  assert.equal(apron.group.children.length, baselineChildren);
  for (const [resource, count] of counts) assert.equal(count, 1, 'each owned geometry/material is disposed once');
  assert.throws(() => preview.setPreviewStage('staged'), /disposed/);
});

