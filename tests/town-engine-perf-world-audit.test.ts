import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './helpers/town-three-r183.ts';
import {auditWorld} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/world-audit.ts';

function boxWorld() {
  const world = new THREE.Group();
  world.name = 'world';
  const geometry = new THREE.BoxGeometry(10, 10, 10);
  const material = new THREE.MeshLambertMaterial({name: 'ashlar'});
  for (const east of [70, 80, 90, 100, 200, 220]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(east, 0, 100);
    mesh.updateMatrixWorld(true);
    world.add(mesh);
  }
  world.updateMatrixWorld(true);
  return world;
}

test('auditWorld reports chunk count, ids and batch upside for any content', () => {
  const world = boxWorld();
  const report = auditWorld(world, {owner: 'test-world', cellSize: 64});
  assert.equal(report.scene.meshes, 6);
  assert.ok(report.chunkCount >= 2, 'content spread over two 64m cells produces at least two chunks');
  assert.equal(report.chunkIds.length, report.chunkCount);
  assert.equal(report.scene.batching.savedDraws, 5, 'six identical static boxes collapse into one draw');
  assert.ok(!report.warnings.some((line) => line.includes('nothing to stream')));
});

test('auditWorld adapts to a different cell size and reports an empty world', () => {
  const world = boxWorld();
  const fine = auditWorld(world, {owner: 'test-world', cellSize: 32});
  assert.ok(fine.chunkCount > 2, 'smaller cells produce more chunks for the same content');

  const empty = auditWorld(new THREE.Group(), {owner: 'empty'});
  assert.equal(empty.chunkCount, 0);
  assert.equal(empty.scene.meshes, 0);
  assert.ok(empty.warnings.some((line) => line.includes('nothing to stream')));
});
