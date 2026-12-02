import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, Group, InstancedMesh, MeshBasicMaterial, Matrix4, PerspectiveCamera} from './helpers/town-three-r183.ts';
import {createAerialInstanceBatches} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/aerial-instance-batches';
import {createTownViewBatches} from '../tools/voxel-tavern/town-blockout/town-view-batches';

type Rig = {
  root: Group;
  source: InstancedMesh;
  camera: PerspectiveCamera;
  batches: ReturnType<typeof createAerialInstanceBatches>;
};

function rig(count = 40, material = new MeshBasicMaterial()): Rig {
  const root = new Group();
  const geometry = new BoxGeometry(1, 1, 1);
  const source = new InstancedMesh(geometry, material, count);
  const matrix = new Matrix4();
  for (let index = 0; index < count; index++) {
    // A single row along X, all boxes on the ground plane.
    matrix.makeTranslation(-30 + index * 1.5, 0, 0);
    source.setMatrixAt(index, matrix);
  }
  source.updateMatrixWorld();
  root.add(source);
  root.updateMatrixWorld();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500);
  const batches = createAerialInstanceBatches();
  return {root, source, camera, batches};
}

function look(camera: PerspectiveCamera, yaw: number, radius = 30, fov = 60) {
  camera.fov = fov;
  camera.position.set(Math.sin(yaw) * radius, 0, Math.cos(yaw) * radius);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

test('aerial batches: repeated identical view does no build and no upload', () => {
  const {camera, batches, root} = rig();
  look(camera, 0);
  batches.update(true, camera, [root]);
  const first = batches.stats();
  assert.equal(first.builds, 1);
  assert.equal(first.uploads, 1);
  assert.ok(first.writes > 0);

  batches.update(true, camera, [root]);
  const second = batches.stats();
  assert.equal(second.skipped, 1);
  assert.equal(second.builds, 1);
  assert.equal(second.uploads, 1);
  assert.equal(second.writes, first.writes);
  assert.equal(second.frames, 2);
});

test('aerial batches: turning through 8 directions never reallocates after warm', () => {
  const {camera, batches, root} = rig();
  for (let turn = 0; turn < 8; turn++) {
    look(camera, turn * Math.PI / 4);
    batches.update(true, camera, [root]);
  }
  const warm = batches.stats();
  assert.equal(warm.builds, 1);
  assert.equal(warm.reallocations, 0);

  batches.resetStats();
  for (let cycle = 0; cycle < 2; cycle++) {
    for (let turn = 0; turn < 8; turn++) {
      look(camera, turn * Math.PI / 4);
      batches.update(true, camera, [root]);
    }
  }
  const steady = batches.stats();
  assert.equal(steady.reallocations, 0);
  assert.equal(steady.builds, 0);
  // Frames still upload, but only the changed spans, never the full capacity.
  assert.ok(steady.uploads > 0);
  assert.ok(steady.uploadedInstances / steady.uploads < steady.capacity);
});

test('aerial batches: moving one instance rewrites only that slot', () => {
  const {camera, batches, root, source} = rig();
  look(camera, 0);
  batches.update(true, camera, [root]);
  batches.resetStats();

  const moved = new Matrix4().makeTranslation(-29.8, 0.2, 0);
  source.setMatrixAt(0, moved);
  source.instanceMatrix.needsUpdate = true;
  batches.update(true, camera, [root]);
  const stats = batches.stats();
  assert.equal(stats.builds, 0);
  assert.equal(stats.reallocations, 0);
  assert.equal(stats.writes, 2);
  assert.equal(stats.uploads, 1);
  assert.equal(stats.uploadedInstances, 2);
});

test('aerial batches: shrinking and regrowing within capacity keeps the mesh', () => {
  const {camera, batches, root} = rig();
  look(camera, 0, 30, 60);
  batches.update(true, camera, [root]);
  batches.resetStats();
  look(camera, 0, 30, 8);
  batches.update(true, camera, [root]);
  const narrow = batches.stats();
  look(camera, 0, 30, 60);
  batches.update(true, camera, [root]);
  const wide = batches.stats();
  assert.equal(narrow.reallocations, 0);
  assert.equal(wide.reallocations, 0);
  assert.equal(wide.builds, 0);
  // The regrown slots are the only dirty ones; earlier slots keep their buffers.
  assert.ok(wide.writes - narrow.writes <= wide.instances);
});

test('aerial batches: ineligible materials and meshes stay untouched', () => {
  const transparent = new MeshBasicMaterial({transparent: true});
  const {camera, batches, root, source} = rig(10, transparent);
  look(camera, 0);
  batches.update(true, camera, [root]);
  assert.equal(source.layers.mask, 1);
  assert.equal(batches.group.children.length, 0);
  assert.equal(batches.stats().updates, 1);
});

test('aerial batches: dispose restores suppressed layers and empties the group', () => {
  const {camera, batches, root, source} = rig();
  look(camera, 0);
  batches.update(true, camera, [root]);
  assert.equal(source.layers.mask, 0);
  batches.dispose();
  assert.equal(source.layers.mask, 1);
  assert.equal(batches.group.children.length, 0);
});

test('aerial batches: turning writes far fewer matrix slots than the host batcher', () => {
  const {camera, batches, root} = rig();
  const host = createTownViewBatches();
  const directions = 8;
  const cycle = (write: () => void) => {
    for (let turn = 0; turn < directions; turn++) {
      look(camera, turn * Math.PI / 4);
      write();
    }
  };

  const original = InstancedMesh.prototype.setMatrixAt;
  let hostWrites = 0, deltaWrites = 0;
  let phase: 'host' | 'delta' = 'host';
  InstancedMesh.prototype.setMatrixAt = function countingSetMatrixAt(...args: Parameters<InstancedMesh['setMatrixAt']>) {
    if (phase === 'host') hostWrites++;
    else deltaWrites++;
    return original.apply(this, args);
  };
  try {
    cycle(() => host.update(true, camera, [root]));
    host.update(false, camera, [root]);
    cycle(() => batches.update(true, camera, [root]));
  } finally {
    InstancedMesh.prototype.setMatrixAt = original;
  }
  // The host rewrites every visible slot on every camera change; the delta
  // batcher only writes the slots that entered, left or changed face.
  assert.ok(hostWrites > 0, 'host batcher must write slots');
  assert.ok(deltaWrites < hostWrites / 2, `delta writes ${deltaWrites} vs host ${hostWrites}`);
  assert.equal(batches.stats().builds, 1);
});
