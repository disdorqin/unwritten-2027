import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {auditScene} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/scene-audit.ts';

function box(): THREE.BoxGeometry {
  return new THREE.BoxGeometry(2, 2, 2);
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.Mesh {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  return object;
}

function townScene() {
  const scene = new THREE.Scene();
  const town = new THREE.Group();
  town.name = 'town';
  const shared = box();
  const sharedMaterial = new THREE.MeshLambertMaterial({name: 'wall'});
  for (let index = 0; index < 4; index += 1) town.add(mesh(shared, sharedMaterial, `box-${index}`));
  const instanced = new THREE.InstancedMesh(shared, sharedMaterial, 10);
  instanced.name = 'instanced';
  town.add(instanced);
  const glass = mesh(shared, new THREE.MeshLambertMaterial({name: 'glass', transparent: true}), 'glass');
  town.add(glass);
  const animated = mesh(shared, new THREE.MeshLambertMaterial({name: 'flag'}), 'flag');
  animated.userData.perfDynamic = true;
  town.add(animated);
  const hidden = mesh(shared, sharedMaterial, 'hidden');
  hidden.visible = false;
  town.add(hidden);
  scene.add(town);
  return {scene, shared, sharedMaterial};
}

test('auditScene counts meshes, triangles, shared refs and batching upside', () => {
  const {scene} = townScene();
  const audit = auditScene(scene);
  assert.equal(audit.objects, 9, 'scene + town group + 7 visible meshes');
  assert.equal(audit.meshes, 7, 'visible meshes only: 4 boxes + instanced + glass + flag');
  assert.equal(audit.instancedMeshes, 1);
  assert.equal(audit.skinnedMeshes, 0);
  assert.equal(audit.transparentMeshes, 1);
  assert.equal(audit.triangles, 4 * 12 + 120 + 12 + 12);
  assert.equal(audit.materials.unique, 3);
  assert.equal(audit.geometries.unique, 1);
  assert.equal(audit.geometries.sharedRefs, 7);
  assert.equal(audit.batching.savedDraws, 3, 'four identical static boxes collapse into one draw');
  assert.equal(audit.batching.batches.length, 1);
  assert.equal(audit.batching.batches[0].members.length, 4);
  assert.equal(audit.batching.skipped.length, 2, 'transparent and dynamic keep their original path');
  assert.ok(audit.warnings.some((line) => line.includes('transparent meshes stay unbatched')));
});

test('auditScene honours skipInvisible=false and reports structural warnings', () => {
  const {scene, shared, sharedMaterial} = townScene();
  const visible = auditScene(scene);
  const all = auditScene(scene, {skipInvisible: false});
  assert.equal(all.meshes, visible.meshes + 1, 'hidden mesh is counted when visibility is ignored');

  const many = new THREE.Scene();
  for (let index = 0; index < 30; index += 1) {
    many.add(mesh(shared, new THREE.MeshLambertMaterial({name: `unique-${index}`}), `unique-${index}`));
  }
  const dense = auditScene(many);
  assert.equal(dense.materials.unique, 30);
  assert.ok(dense.warnings.some((line) => line.includes('material-per-mesh')));
  assert.ok(dense.warnings.some((line) => line.includes('share materials')));

  const truncated = auditScene(many, {maxMeshes: 5});
  assert.equal(truncated.meshes, 5);
  assert.ok(truncated.warnings.some((line) => line.includes('truncated')));

  const sharedTown = new THREE.Group();
  for (let index = 0; index < 4; index += 1) sharedTown.add(mesh(shared, sharedMaterial, `shared-${index}`));
  const batched = auditScene(sharedTown);
  assert.equal(batched.batching.savedDraws, 3);
  assert.ok(!batched.warnings.some((line) => line.includes('material-per-mesh')));
});

test('auditScene groups are sorted by triangles and capped', () => {
  const scene = new THREE.Scene();
  const big = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({name: 'big'}));
  const small = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({name: 'small'}));
  scene.add(big, small);
  const audit = auditScene(scene, {topGroups: 1});
  assert.equal(audit.groups.length, 1);
  assert.equal(audit.groups[0].name, 'big');
  assert.equal(audit.groups[0].triangles, 12);
});
