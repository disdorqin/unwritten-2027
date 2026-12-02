import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3} from './helpers/town-three-r183.ts';
import {
  chunkAssetPart,
  compileStaticWorld,
  compiledChunkBounds,
  compiledChunkDescriptors,
  describeGeometryLayout,
  describeMaterialSignature,
  extractGroupGeometry,
  proxyGroupFor,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-world-compiler';
import {AssetRegistry, assetChunk, assetResourceKey} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/asset-descriptor';

function root(): Group {
  const group = new Group();
  group.name = 'world-root';
  group.updateMatrixWorld(true);
  return group;
}

function box(material: MeshStandardMaterial, position: [number, number, number] = [0, 0, 0], geometry = new BoxGeometry(1, 1, 1)): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.updateMatrixWorld(true);
  return mesh;
}

test('fixed geometry of one material merges into a single chunk draw', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const meshes = [0, 1, 2, 3].map((index) => box(material, [index, 0, 0]));
  for (const mesh of meshes) world.add(mesh);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  assert.equal(compile.report.sourceDraws, 4);
  assert.equal(compile.report.drawsAfter, 1);
  assert.equal(compile.report.savedDraws, 3);
  assert.equal(compile.report.mergeBatches, 1);
  assert.equal(compile.report.chunks, 1);
  assert.equal(compile.chunks.length, 1);
  const chunk = compile.chunks[0]!;
  assert.equal(chunk.chunkId, 'town/surface/surface/0/0');
  assert.equal(chunk.members, 4);
  assert.equal(chunk.object.children.length, 1);
  const draw = chunk.object.children[0] as Mesh;
  assert.equal(draw.isMesh, true);
  assert.equal((draw.geometry.index?.count ?? 0) / 3, 48);
  const bounds = compiledChunkBounds(chunk);
  assert.ok(Math.abs(bounds.minX + 0.5) < 1e-6);
  assert.ok(Math.abs(bounds.maxX - 3.5) < 1e-6);
  // Baked geometry is root-local: the compiled object needs no parent transform.
  assert.deepEqual(draw.geometry.boundingBox!.min.toArray(), [-0.5, -0.5, -0.5]);
  assert.equal(compile.masked.length, 4);
  assert.equal(compile.exemptions.length, 0);
});

test('repeated geometry becomes one InstancedMesh with world placements', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const geometry = new BoxGeometry(1, 1, 1);
  for (const x of [0, 2, 4]) world.add(box(material, [x, 0, 0], geometry));
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  const chunk = compile.chunks[0]!;
  assert.equal(chunk.object.children.length, 1);
  const instanced = chunk.object.children[0] as InstancedMesh;
  assert.equal(instanced.isInstancedMesh, true);
  assert.equal(instanced.count, 3);
  assert.equal(compile.report.instanceBatches, 1);
  assert.equal(compile.report.instancedPlacements, 3);
  const matrix = new Matrix4();
  const translation = new Vector3();
  instanced.getMatrixAt(2, matrix);
  translation.setFromMatrixPosition(matrix);
  assert.deepEqual(translation.toArray(), [4, 0, 0]);
});

test('a parent offset is baked away so the compiled chunk stays root-local', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const offset = new Group();
  offset.position.set(10, 2, -3);
  for (const x of [0, 1]) {
    const mesh = box(material, [x, 0, 0]);
    offset.add(mesh);
  }
  world.add(offset);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  const chunk = compile.chunks[0]!;
  const draw = chunk.object.children[0] as Mesh;
  const min = draw.geometry.boundingBox!.min;
  // The two boxes sit at world x 10/11, y 2: exactly what the merge bakes.
  assert.ok(Math.abs(min.x - 9.5) < 1e-6);
  assert.ok(Math.abs(min.y - 1.5) < 1e-6);
  assert.ok(Math.abs(min.z + 3.5) < 1e-6);
  const worldBounds = compiledChunkBounds(chunk);
  assert.ok(Math.abs(worldBounds.minX - 9.5) < 1e-6);
});

test('multi-material meshes split per group and vend the extracted group geometry', () => {
  const world = root();
  const materialA = new MeshStandardMaterial();
  const materialB = new MeshStandardMaterial();
  const geometry = new BoxGeometry(1, 1, 1);
  geometry.clearGroups();
  geometry.addGroup(0, 18, 0);
  geometry.addGroup(18, 18, 1);
  const materials = [materialA, materialB];
  for (const x of [0, 2]) {
    const mesh = new Mesh(geometry, materials);
    mesh.position.x = x;
    world.add(mesh);
  }
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  assert.equal(compile.report.sourceDraws, 4);
  assert.equal(compile.report.drawsAfter, 2);
  assert.deepEqual(compile.report.exempt, {});
  assert.equal(compile.chunks[0]!.object.children.length, 2);
  for (const child of compile.chunks[0]!.object.children) {
    const instanced = child as InstancedMesh;
    assert.equal(instanced.isInstancedMesh, true);
    assert.equal(instanced.count, 2);
    assert.equal(instanced.geometry.groups.length, 0);
    // Two authored boxes feed this material group: 2 x 12 triangles / 2 boxes, one group each.\n    assert.equal((instanced.geometry.index?.count ?? 0) / 3, 6);
    assert.equal(instanced.material === materialA || instanced.material === materialB, true);
  }
  // Every source group triangle survives the split.
  assert.equal(compile.report.triangles, 24);
});

test('dynamic ancestors, interaction, picking and transparency keep the original path', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const animated = new Group();
  animated.userData.perfDynamic = true;
  animated.add(box(material, [0, 0, 0]));
  world.add(animated);
  const interactive = box(material, [10, 0, 0]);
  interactive.userData.perfInteractive = true;
  world.add(interactive);
  const picked = box(material, [20, 0, 0]);
  world.add(picked);
  const transparent = box(new MeshStandardMaterial({transparent: true}), [30, 0, 0]);
  world.add(transparent);
  const shader = box(new MeshStandardMaterial(), [40, 0, 0]);
  (shader.material as MeshStandardMaterial).onBeforeCompile = () => undefined;
  world.add(shader);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({
    root: world,
    owner: 'world',
    domainId: 'town',
    pickOf: (mesh) => (mesh === picked ? 'door-pick' : undefined),
  });
  const reasons = compile.plan.exemptions.map((entry) => entry.reason).sort();
  assert.deepEqual(reasons, ['custom-shader', 'dynamic-ancestor', 'interactive', 'pick-owner', 'transparent']);
  assert.equal(compile.report.sourceDraws, 5);
  assert.equal(compile.report.drawsAfter, 5);
  assert.equal(compile.masked.length, 0);
  assert.equal(compile.chunks.length, 0);
});

test('hidden subtrees and zero-instance nodes are never counted as draws', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const hidden = new Group();
  hidden.visible = false;
  hidden.add(box(material, [0, 0, 0]));
  world.add(hidden);
  const empty = new InstancedMesh(new BoxGeometry(1, 1, 1), material, 4);
  empty.count = 0;
  world.add(empty);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  assert.equal(compile.report.sourceDraws, 0);
  assert.deepEqual(compile.plan.exemptions.map((entry) => entry.reason), ['zero-instances']);
  assert.equal(compile.report.drawsAfter, 1);
  assert.equal(compile.masked.length, 0);
});

test('the same XZ column with different floors produces distinct chunks', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const surface = box(material, [0, 0.5, 0]);
  const surfaceB = box(material, [1, 0.5, 0]);
  const basement = box(material, [0, -9.5, 0]);
  const basementB = box(material, [1, -9.5, 0]);
  world.add(surface, surfaceB, basement, basementB);
  const roof = box(material, [0, 20, 0]);
  const roofB = box(material, [1, 20, 0]);
  world.add(roof, roofB);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({
    root: world,
    owner: 'world',
    domainId: 'town',
    floorOf: (mesh) => (mesh.position.y < -1 ? 'basement' : mesh.position.y > 10 ? 'roof' : 'surface'),
    cellSize: 8,
  });
  assert.equal(compile.chunks.length, 3);
  assert.deepEqual(compile.chunks.map((chunk) => chunk.chunkId).sort(), [
    'town/basement/surface/0/0',
    'town/roof/surface/0/0',
    'town/surface/surface/0/0',
  ]);
  // One merged draw per chunk: nothing merges across a floor boundary.
  for (const chunk of compile.chunks) {
    assert.equal(chunk.object.children.length, 1);
    assert.equal(chunk.members, 2);
  }
});

test('mirrored fixed parts merge with flipped winding instead of instancing', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const geometry = new BoxGeometry(1, 1, 1);
  for (const x of [0, 3]) {
    const mesh = new Mesh(geometry, material);
    mesh.position.x = x;
    mesh.scale.x = -1;
    mesh.updateMatrixWorld(true);
    world.add(mesh);
  }
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  assert.equal(compile.report.mergeBatches, 1);
  assert.equal(compile.report.instanceBatches, 0);
  const draw = compile.chunks[0]!.object.children[0] as Mesh;
  assert.equal(draw.isMesh, true);
  assert.equal((draw.geometry.index?.count ?? 0) / 3, 24);
  const bounds = compiledChunkBounds(compile.chunks[0]!);
  assert.ok(Math.abs(bounds.minX + 0.5) < 1e-6);
  assert.ok(Math.abs(bounds.maxX - 3.5) < 1e-6);
});

test('apply masks only proxied originals and restore brings them back', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const meshes = [0, 1].map((index) => box(material, [index, 0, 0]));
  for (const mesh of meshes) world.add(mesh);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  assert.equal(compile.report.hiddenMembers, 2);
  compile.apply();
  for (const mesh of meshes) assert.equal(mesh.layers.mask, 0);
  compile.apply(); // idempotent, original masks preserved
  compile.restore();
  for (const mesh of meshes) assert.equal(mesh.layers.mask, 1);
  compile.restore();
  assert.equal(meshes[0]!.layers.mask, 1);

  const parent = new Group();
  compile.attach(parent);
  assert.equal(parent.children.length, 1);
  assert.equal(meshes[0]!.layers.mask, 0);
  compile.detach();
  assert.equal(parent.children.length, 0);
  assert.equal(meshes[0]!.layers.mask, 1);
});

test('the residency builder resolves compiled chunks without reallocation', async () => {
  const world = root();
  const material = new MeshStandardMaterial();
  for (const x of [0, 1]) world.add(box(material, [x, 0, 0]));
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town'});
  const chunk = compile.chunks[0]!;
  const builder = compile.builder();
  const signal = new AbortController().signal;
  const resource = await builder.build({key: {owner: 'world', id: chunk.chunkId, revision: chunk.descriptor.revision, tier: 'near'}, priority: 0, signal});
  assert.equal(resource.value.object, chunk.object);
  assert.equal(resource.bytes, chunk.bytes);
  assert.equal(resource.value.owned, false);
  await assert.rejects(async () => builder.build({key: {owner: 'world', id: 'missing', revision: 'r', tier: 'near'}, priority: 0, signal}));
  const descriptors = compiledChunkDescriptors(compile);
  assert.equal(descriptors.length, 1);
  assert.equal(descriptors[0]!.staticGeometry, true);
  assert.equal(descriptors[0]!.owner, 'world');
  const part = chunkAssetPart(chunk, 'world');
  assert.equal(part.domainId, 'town');
  assert.equal(part.floorId, 'surface');
  assert.equal(part.kind, 'static');
  assert.equal(part.bounds.maxX >= 1.5, true);
});

test('geometry and material description reject what cannot be merged', () => {
  const geometry = new BoxGeometry(1, 1, 1);
  const layout = describeGeometryLayout(geometry);
  assert.ok(layout);
  assert.equal(layout.groups, 6);
  assert.equal(layout.indexed, true);
  assert.equal(describeGeometryLayout(geometry)!.key, layout.key);

  const material = new MeshStandardMaterial();
  const signature = describeMaterialSignature(material);
  assert.equal(signature.custom, false);
  assert.equal(signature.transparent, false);
  assert.equal(describeMaterialSignature(new MeshStandardMaterial()).key, signature.key);
  const custom = new MeshStandardMaterial();
  custom.onBeforeCompile = () => undefined;
  assert.equal(describeMaterialSignature(custom).custom, true);
  const texturedA = new MeshStandardMaterial();
  const texturedB = new MeshStandardMaterial();
  assert.equal(describeMaterialSignature(texturedA).key, describeMaterialSignature(texturedB).key);

  const extracted = extractGroupGeometry(geometry, {start: 0, count: 18, materialIndex: 0});
  assert.ok(extracted);
  assert.equal((extracted.index?.count ?? 0) / 3, 6);
  assert.equal(extracted.getAttribute('position').count, 12);
  assert.equal(extracted.groups.length, 0);
});

test('an exempt mesh sharing a chunk with compiled members is never masked away', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const first = new Mesh(new BoxGeometry(1, 1, 1), material);
  first.position.set(0, 0, 0);
  world.add(first);
  const second = new Mesh(new BoxGeometry(1, 1, 1), material);
  second.position.set(1.6, 0, 0);
  world.add(second);
  const glass = new Mesh(new BoxGeometry(0.4, 0.4, 0.4), new MeshStandardMaterial({transparent: true, opacity: 0.4}));
  glass.position.set(0.8, 0, 0);
  world.add(glass);

  const compile = compileStaticWorld({root: world, owner: 'mask', domainId: 'mask', cellSize: 32, version: 'mask'});
  // The two opaque boxes merge; the transparent pane is exempt but sits in the
  // same chunk. Masking it would delete geometry no proxy draws.
  assert.equal(compile.report.exempt.transparent, 1);
  assert.equal(compile.report.candidates, 2);
  compile.apply();
  assert.equal(first.layers.mask, 0);
  assert.equal(second.layers.mask, 0);
  assert.equal(glass.layers.mask & 1, 1);
  assert.equal(compile.report.hiddenMembers, 2);
  compile.restore();
  assert.equal(glass.layers.mask & 1, 1);
  compile.dispose();
});

test('proxyGroupFor carries the source root world transform so proxies do not drift to the origin', () => {
  const world = root();
  world.position.set(40, 7, -12);
  const inner = new Group();
  inner.position.set(3, 0, 4);
  world.add(inner);
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  inner.add(mesh);
  const second = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  second.position.set(1.6, 0, 0);
  inner.add(second);
  world.updateMatrixWorld(true);

  const compile = compileStaticWorld({root: world, owner: 'sample', domainId: 'd', cellSize: 32, version: 'test'});
  assert.ok(compile.chunks.length > 0);
  const holder = proxyGroupFor(world);
  assert.equal(holder.matrixAutoUpdate, false);
  assert.deepEqual(holder.matrix.toArray(), world.matrixWorld.toArray());
  const point = new Vector3().setFromMatrixPosition(holder.matrix);
  assert.deepEqual(point.toArray(), [40, 7, -12]);
  compile.dispose();
});

test('an asset registry receives every compiled part and owns the chunk ids', () => {
  const world = root();
  const material = new MeshStandardMaterial();
  const meshes = [0, 1, 2].map((index) => box(material, [index * 2, 0, 0]));
  for (const mesh of meshes) world.add(mesh);
  const instanced = new InstancedMesh(new BoxGeometry(1, 1, 1), material, 3);
  for (let index = 0; index < 3; index += 1) {
    instanced.setMatrixAt(index, new Matrix4().makeTranslation(0, 0, 20 + index * 2));
  }
  instanced.instanceMatrix.needsUpdate = true;
  world.add(instanced);
  world.updateMatrixWorld(true);

  const registry = new AssetRegistry();
  const compile = compileStaticWorld({root: world, owner: 'world', domainId: 'town', cellSize: 32, assetRegistry: registry});
  assert.equal(compile.report.assetsRegistered, 4);
  assert.equal(registry.size, 4);
  const kinds = registry.list().map((part) => part.kind).sort();
  assert.deepEqual(kinds, ['instance', 'static', 'static', 'static']);
  const assetIds = new Set(registry.list().map((part) => part.assetId));
  assert.equal(assetIds.size, 4, 'each compiled mesh keeps its stable authored path as assetId');

  const chunkIds = new Set(compile.chunks.map((chunk) => chunk.chunkId));
  for (const part of registry.list()) {
    const cellX = Math.floor(((part.bounds.minX + part.bounds.maxX) / 2) / 32);
    const cellZ = Math.floor(((part.bounds.minZ + part.bounds.maxZ) / 2) / 32);
    assert.ok(chunkIds.has(assetChunk(part, `${cellX}/${cellZ}`).id), `missing registry chunk for ${part.assetId}`);
  }
});

test('an unchanged scene registers identical resource keys on a second compile', () => {
  function compileOnce(): string[] {
    const world = root();
    const material = new MeshStandardMaterial();
    for (const index of [0, 2, 4]) world.add(box(material, [index, 0, 0]));
    world.updateMatrixWorld(true);
    const registry = new AssetRegistry();
    compileStaticWorld({root: world, owner: 'world', domainId: 'town', assetRegistry: registry});
    return registry.list().map((part) => assetResourceKey(part));
  }
  assert.deepEqual(compileOnce(), compileOnce());
});
