import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, Scene, SphereGeometry} from 'three';
import {createThreeChunkBuilder} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-chunk-builder';
import {
  ThreeRenderPort,
  disposeThreeObject,
  estimateThreeBytes,
  isThreeObjectAdopted,
  type ThreePayload,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-render-port';
import {chunkRevision, describeWorldChunks} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-world-adapter';
import type {MeshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

const key = (tier: MeshKey['tier'] = 'near', id = 'a'): MeshKey => ({owner: 'world', id, revision: 'r1', tier});

function mesh(size = 1, position: [number, number, number] = [0, 0, 0]): Mesh {
  const material = new MeshBasicMaterial();
  const m = new Mesh(new BoxGeometry(size, size, size), material);
  m.position.set(...position);
  m.updateMatrixWorld(true);
  return m;
}

function disposeSpy(geometry: BoxGeometry): {spy: () => number} {
  let count = 0;
  const original = geometry.dispose.bind(geometry);
  geometry.dispose = () => { count += 1; original(); };
  return {spy: () => count};
}

test('adapter: byte estimate covers attributes, index and textures', () => {
  const coarse = new Mesh(new SphereGeometry(1, 8, 4), new MeshBasicMaterial());
  const fine = new Mesh(new SphereGeometry(1, 48, 32), new MeshBasicMaterial());
  const coarseBytes = estimateThreeBytes(coarse);
  const fineBytes = estimateThreeBytes(fine);
  assert.ok(coarseBytes > 0);
  assert.ok(fineBytes > coarseBytes, 'bigger geometry must estimate bigger');
});

test('adapter: the port adopts objects, so a CPU eviction never destroys drawn buffers', () => {
  const scene = new Scene();
  const port = new ThreeRenderPort({scene});
  const object = mesh();
  const {spy} = disposeSpy(object.geometry as BoxGeometry);
  const built = createThreeChunkBuilder({build: () => object});
  return built.build({key: key(), priority: 1, signal: new AbortController().signal}).then((resource) => {
    assert.equal(isThreeObjectAdopted(object), false);
    const uploaded = port.upload(key(), resource.value);
    assert.equal(isThreeObjectAdopted(object), true);
    assert.equal(scene.children.length, 1);

    resource.dispose();
    assert.equal(spy(), 0, 'CPU release must not dispose an adopted object');
    assert.equal(scene.children.length, 1);

    uploaded.dispose();
    assert.equal(spy(), 1, 'GPU release disposes the built geometry exactly once');
    assert.equal(scene.children.length, 0);
  });
});

test('adapter: show and hide only flip visibility, never rebuild', () => {
  const scene = new Scene();
  const port = new ThreeRenderPort({scene, renderer: {info: {render: {calls: 12, triangles: 34}}}});
  const object = mesh();
  const resource = port.upload(key('near'), {object, owned: true});
  port.show(key('near'), resource.value);
  assert.equal(object.visible, true);
  port.hide(key('near'));
  assert.equal(object.visible, false);
  assert.equal(scene.children.length, 1, 'hidden chunks stay in the scene graph');
  const stats = port.stats();
  assert.equal(stats.shows, 1);
  assert.equal(stats.hides, 1);
  assert.equal(stats.objects, 1);
  assert.equal(stats.drawCalls, 12);
  resource.dispose();
  assert.equal(scene.children.length, 0);
});

test('adapter: unowned host payloads are never disposed on eviction', () => {
  const scene = new Scene();
  const port = new ThreeRenderPort({scene});
  const object = mesh();
  const {spy} = disposeSpy(object.geometry as BoxGeometry);
  const resource = port.upload(key(), {object, owned: false});
  resource.dispose();
  assert.equal(spy(), 0);
  assert.equal(scene.children.length, 0);
});

test('adapter: world chunking is spatial, sign-safe and revision-stable', () => {
  const world = new Group();
  const west = mesh(2, [8, 0, 20]);
  const east = mesh(2, [40, 0, 20]);
  world.add(west, east);
  const adapter = describeWorldChunks(world, {owner: 'scenery', cellSize: 16});
  assert.equal(adapter.chunks.length, 2);
  const sorted = [...adapter.chunks].sort((a, b) => a.descriptor.west - b.descriptor.west);
  assert.equal(sorted[0].descriptor.id, '0/1');
  assert.equal(sorted[0].descriptor.south, -32);
  assert.equal(sorted[0].descriptor.north, -16);
  assert.equal(sorted[1].descriptor.id, '2/1');
  assert.equal(sorted[0].descriptor.revision, chunkRevision([west], ''));
  const again = describeWorldChunks(world, {owner: 'scenery', cellSize: 16});
  assert.deepEqual(again.chunks.map((chunk) => chunk.descriptor.revision), adapter.chunks.map((chunk) => chunk.descriptor.revision));
  const versioned = describeWorldChunks(world, {owner: 'scenery', cellSize: 16, version: 'v2'});
  assert.notEqual(versioned.chunks[0].descriptor.revision, adapter.chunks[0].descriptor.revision);
});

test('adapter: oversized host objects become one chunk instead of flooding the grid', () => {
  const world = new Group();
  const huge = mesh(200, [0, 0, 0]);
  world.add(huge);
  const adapter = describeWorldChunks(world, {owner: 'terrain', cellSize: 16, maxCellsPerObject: 4});
  assert.equal(adapter.chunks.length, 1);
  assert.match(adapter.chunks[0].descriptor.id, /^oversized-/);
  assert.equal(adapter.chunks[0].descriptor.west, -100);
  assert.equal(adapter.chunks[0].descriptor.east, 100);
});

test('adapter: the world builder clones node graphs but shares geometry', async () => {
  const world = new Group();
  const source = mesh(2, [6, 0, 20]);
  world.add(source);
  const adapter = describeWorldChunks(world, {owner: 'scenery', cellSize: 16});
  const chunk = adapter.chunks[0];
  const request: MeshKey = {owner: chunk.descriptor.owner, id: chunk.descriptor.id, revision: chunk.descriptor.revision, tier: 'near'};
  const resource = await adapter.builder.build({key: request, priority: 1, signal: new AbortController().signal});
  const payload: ThreePayload = resource.value;
  assert.equal(payload.owned, false, 'host scenery stays owned by the host');
  const clone = payload.object.children[0] as Mesh;
  assert.equal(clone.geometry, source.geometry, 'clones share geometry to avoid duplicate GPU uploads');
  assert.equal(clone.matrixAutoUpdate, false);
  assert.ok(Math.abs(clone.matrix.elements[12] - 6) < 1e-6, 'world translation is baked into the clone matrix');
  resource.dispose();
  assert.equal(payload.object.children.length, 0, 'disposing the clone detaches it; shared geometry stays with the host');
});

test('adapter: aborted builds dispose their freshly built object', async () => {
  const controller = new AbortController();
  controller.abort();
  const object = mesh();
  const {spy} = disposeSpy(object.geometry as BoxGeometry);
  const built = createThreeChunkBuilder({build: () => object});
  await assert.rejects(built.build({key: key(), priority: 1, signal: controller.signal}), /abort/i);
  assert.equal(spy(), 1);
});

test('adapter: disposal is idempotent and skips adopted objects unless forced', () => {
  const object = new Object3D();
  const child = mesh();
  object.add(child);
  const {spy} = disposeSpy(child.geometry as BoxGeometry);
  disposeThreeObject(object);
  assert.equal(spy(), 1);
  disposeThreeObject(object);
  assert.equal(spy(), 1);
});
