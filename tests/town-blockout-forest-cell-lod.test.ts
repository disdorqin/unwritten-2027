import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { addForestDensity, forestCellPanoramaWideAt } from '../tools/voxel-tavern/town-blockout/forest-density.ts';
import { createTerrainGrid } from '../tools/voxel-tavern/town-blockout/terrain.ts';

test('forest panorama LOD hysteresis is evaluated against each 96m render cell', () => {
  assert.equal(forestCellPanoramaWideAt(122, 50, 0, 0, false), false, 'detail remains through the far threshold');
  assert.equal(forestCellPanoramaWideAt(122.01, 50, 0, 0, false), true, 'far cells switch to panorama');
  assert.equal(forestCellPanoramaWideAt(110, 50, 0, 0, true), true, 'wide mode holds through the near threshold');
  assert.equal(forestCellPanoramaWideAt(109.99, 50, 0, 0, true), false, 'near cells return to detail');

  const parent = new Group();
  const forest = addForestDensity(parent, createTerrainGrid(), () => false);
  try {
    const collisionProbe = [54, 329] as const;
    const before = forest.blocked(...collisionProbe);
    const local = forest.setPanoramaAt(collisionProbe[0], collisionProbe[1]);
    assert.ok(local.detailed > 0 && local.wide > 0, 'near and far stands keep independent LOD states');
    assert.equal(forest.blocked(...collisionProbe), before, 'render LOD never changes forest collision');
    const detailGroups = parent.children.filter(child => child.name.startsWith('Forest detailed cell'));
    const panoramaGroups = parent.children.filter(child => child.name === 'Snow forest panorama');
    assert.equal(panoramaGroups.length, 1, 'far cells share four panorama batches instead of multiplying draw calls per cell');
    assert.ok(detailGroups.some(child => child.visible));
    assert.ok(panoramaGroups.some(child => child.visible));
    const panoramaMeshes = panoramaGroups[0]!.children.filter((child): child is InstancedMesh =>
      (child as InstancedMesh).isInstancedMesh === true);
    const visiblePanoramaInstances = () => panoramaMeshes.reduce((total, mesh) => {
      const matrix = new Matrix4();
      const scale = new Vector3();
      let visible = 0;
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix);
        matrix.decompose(new Vector3(), new Quaternion(), scale);
        if (scale.lengthSq() > 0) visible++;
      }
      return total + visible;
    }, 0);
    const localVisiblePanorama = visiblePanoramaInstances();
    assert.ok(localVisiblePanorama > 0, 'far cells show panorama instances while nearby cells remain detailed');

    const far = forest.setPanoramaAt(5_000, 5_000);
    assert.equal(far.detailed, 0);
    assert.equal(far.wide, far.cells);
    assert.ok(detailGroups.every(child => !child.visible));
    assert.ok(panoramaGroups[0]!.visible);
    assert.equal(visiblePanoramaInstances(), panoramaMeshes.reduce((total, mesh) => total + mesh.count, 0),
      'all distant cells restore their original panorama instance transforms');

    const restored = forest.setPanoramaAt(collisionProbe[0], collisionProbe[1]);
    assert.ok(restored.detailed > 0 && restored.wide > 0);
    assert.equal(forest.blocked(...collisionProbe), before);
    assert.ok(visiblePanoramaInstances() < panoramaMeshes.reduce((total, mesh) => total + mesh.count, 0),
      'returning near the forest hides only the near cells from panorama batches');
  } finally {
    parent.clear();
  }
});
