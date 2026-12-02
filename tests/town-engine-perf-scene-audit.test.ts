import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './helpers/town-three-r183.ts';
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

test('hidden ancestors are measured separately instead of inflating visible cost', () => {
  const scene = new THREE.Scene();
  const shared = box();
  const material = new THREE.MeshLambertMaterial({name: 'wall'});
  const visible = mesh(shared, material, 'visible');
  scene.add(visible);
  const hiddenGroup = new THREE.Group();
  hiddenGroup.name = 'hidden-cellar';
  hiddenGroup.visible = false;
  hiddenGroup.add(mesh(shared, material, 'cellar-0'), mesh(shared, material, 'cellar-1'));
  scene.add(hiddenGroup);
  const audit = auditScene(scene);
  assert.equal(audit.meshes, 1, 'only the visible mesh is counted');
  assert.equal(audit.triangles, 12);
  assert.equal(audit.hidden.objects, 3, 'hidden group + two child meshes');
  assert.equal(audit.hidden.meshes, 2);
  assert.equal(audit.hidden.triangles, 24);
  assert.ok(audit.warnings.some((line) => line.includes('invisible ancestors')));
  assert.equal(audit.classification.staticMeshes, 1);
});

test('multi-material triangles follow geometry groups, not an average', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BufferGeometry();
  const position = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0]);
  geometry.addGroup(0, 6, 0);
  geometry.addGroup(6, 30, 1);
  const small = new THREE.MeshLambertMaterial({name: 'small'});
  const big = new THREE.MeshLambertMaterial({name: 'big'});
  const object = new THREE.Mesh(geometry, [small, big]);
  object.name = 'two-material-wall';
  scene.add(object);
  const audit = auditScene(scene);
  assert.equal(audit.triangles, 12);
  assert.equal(audit.classification.multiMaterialMeshes, 1);
  const smallGroup = audit.groups.find((group) => group.name === 'small');
  const bigGroup = audit.groups.find((group) => group.name === 'big');
  assert.equal(smallGroup?.triangles, 2, 'first group is only two triangles');
  assert.equal(bigGroup?.triangles, 10, 'second group owns the remaining ten');
  assert.ok(audit.warnings.some((line) => line.includes('multi-material')));
  assert.ok(audit.warnings.some((line) => line.includes('split per material group')));
});

test('dynamic ancestors, custom shaders, morph targets and zero instances are classified', () => {
  const scene = new THREE.Scene();
  const shared = box();
  const material = new THREE.MeshLambertMaterial({name: 'wall'});

  const rig = new THREE.Group();
  rig.name = 'door-rig';
  rig.userData.perfDynamic = true;
  rig.add(mesh(shared, material, 'door-leaf'), mesh(shared, material, 'door-handle'));
  scene.add(rig);

  const shader = new THREE.ShaderMaterial({name: 'custom-shader'});
  scene.add(mesh(shared, shader, 'shader-mesh'));

  const morphGeometry = box();
  morphGeometry.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(morphGeometry.getAttribute('position').count * 3), 3)];
  scene.add(mesh(morphGeometry, material, 'morph-mesh'));

  const empty = new THREE.InstancedMesh(shared, material, 0);
  empty.name = 'zero-instances';
  scene.add(empty);

  const audit = auditScene(scene);
  assert.equal(audit.classification.dynamicMeshes, 2);
  assert.equal(audit.classification.selfDynamicMeshes, 0, 'only the parent is marked dynamic');
  assert.equal(audit.classification.customShaderMeshes, 1);
  assert.equal(audit.classification.morphMeshes, 1);
  assert.equal(audit.classification.zeroInstanceMeshes, 1);
  assert.equal(audit.classification.staticMeshes, 0);
  assert.equal(audit.meshes, 5);
  assert.equal(audit.triangles, 4 * 12, 'zero-instance mesh draws nothing; the other four meshes are 12 triangles each');
  assert.ok(audit.warnings.some((line) => line.includes('animated parent')));
  assert.ok(audit.warnings.some((line) => line.includes('custom-shader')));
  assert.ok(audit.warnings.some((line) => line.includes('morph-target')));
  assert.ok(audit.warnings.some((line) => line.includes('0 instances')));
  const skipped = audit.batching.skipped.find((entry) => entry.id.startsWith('door-leaf'));
  assert.equal(skipped?.reason, 'ineligible');
  assert.equal(skipped?.detail, 'dynamic', 'the planner report explains the skip');
  const emptySkip = audit.batching.skipped.find((entry) => entry.id.startsWith('zero-instances'));
  assert.equal(emptySkip, undefined, 'zero-instance meshes are not planner candidates');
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
