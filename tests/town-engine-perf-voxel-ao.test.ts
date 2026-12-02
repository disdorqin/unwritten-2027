import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from './helpers/town-three-r183.ts';
import {
  addBox,
  aoBrightness,
  aoForFaceCorners,
  aoLevel,
  assertStaticBake,
  createSetOccupancy,
  mergeFaceMask,
  voxelQuadKey,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/voxel-ao.ts';
import {
  bakeVertexAo,
  enableBakedVertexColors,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/voxel-ao-bake.ts';
import {compileStaticWorld} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-world-compiler.ts';

function topQuad(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0,
    1, 0, 0,
    1, 0, 1,
    0, 0, 1,
  ], 3));
  geometry.setAttribute('normal', new Float32BufferAttribute([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function boxAt(x: number, y: number, z: number, material: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
  mesh.name = `box-${x}-${y}-${z}`;
  mesh.updateMatrixWorld(true);
  return mesh;
}

test('aoLevel follows the three-sample rule and brightness stays bounded', () => {
  assert.equal(aoLevel(false, false, false), 3);
  assert.equal(aoLevel(true, false, false), 2);
  assert.equal(aoLevel(true, false, true), 1);
  assert.equal(aoLevel(true, true, false), 0);
  assert.equal(aoLevel(true, true, true), 0);
  assert.equal(aoBrightness(3), 1);
  assert.equal(aoBrightness(0), 0.45);
  assert.equal(aoBrightness(2), 0.8166666666666667);
});

test('open floors keep all corners bright, wall-adjacent corners darken', () => {
  const occupancy = createSetOccupancy();
  addBox(occupancy, {minX: 0, minY: -1, minZ: 0, maxX: 0, maxY: -1, maxZ: 0});
  const open = aoForFaceCorners('py', occupancy, 0, -1, 0);
  assert.deepEqual(open.levels, [3, 3, 3, 3]);

  occupancy.add(1, 0, 0); // wall one voxel above and to +x of the floor voxel
  const corners = aoForFaceCorners('py', occupancy, 0, -1, 0);
  // Only the +x corners have a side neighbour; the far corners stay open.
  assert.deepEqual([...corners.levels].sort(), [2, 2, 3, 3]);
});

test('AO participates in the greedy merge key', () => {
  const base = {materialId: 'm1', side: 'py' as const, uv: [0, 0, 1, 1] as const};
  const bright = voxelQuadKey({...base, levels: [3, 3, 3, 3]});
  const dark = voxelQuadKey({...base, levels: [2, 3, 3, 3]});
  assert.notEqual(bright, dark);
  assert.equal(bright, voxelQuadKey({...base, levels: [3, 3, 3, 3]}));
});

test('mergeFaceMask only merges identical keys and never merges holes', () => {
  const same = mergeFaceMask(3, 1, () => 'k');
  assert.equal(same.length, 1);
  assert.deepEqual([same[0]!.u0, same[0]!.u1], [0, 2]);

  const split = mergeFaceMask(3, 1, (u) => (u === 1 ? 'k2' : 'k'));
  assert.equal(split.length, 3);

  const blocks = mergeFaceMask(4, 1, (u) => (u < 2 ? 'k' : 'k2'));
  assert.equal(blocks.length, 2);

  const hole = mergeFaceMask(3, 2, (u, v) => (u === 1 && v === 0 ? null : 'k'));
  const area = hole.reduce((sum, rect) => sum + (rect.u1 - rect.u0 + 1) * (rect.v1 - rect.v0 + 1), 0);
  assert.equal(area, 5);
});

test('dynamic sun is rejected instead of being baked silently', () => {
  assert.throws(() => assertStaticBake({dynamicSun: true}), /dynamic sun/);
});

test('bakeVertexAo writes a color attribute without touching the source geometry', () => {
  const occupancy = createSetOccupancy();
  occupancy.add(0, -1, 0);
  occupancy.add(1, 0, 0);
  const geometry = topQuad();
  const result = bakeVertexAo(geometry, new Matrix4(), {
    occupancy,
    grid: {cellSize: 1},
  });
  assert.equal(result.vertexCount, 6);
  assert.equal(result.bakedVertices, 6);
  assert.equal(result.skippedVertices, 0);
  assert.equal(geometry.getAttribute('color'), undefined);
  const colors = result.geometry.getAttribute('color');
  assert.ok(colors instanceof BufferAttribute);
  assert.equal(colors.count, 6);
  // Vertices at x=1 sit next to the wall and must be darker than x=0 ones.
  assert.ok(colors.getX(0) > colors.getX(1));
  assert.ok(colors.getX(0) <= 1 && colors.getX(0) >= 0.45);
  const triangles = result.levels.reduce((sum, count) => sum + count, 0);
  assert.equal(triangles, 2);
});

test('enableBakedVertexColors clones only lit materials and keeps the original intact', () => {
  const standard = new MeshStandardMaterial({color: 0x8899aa});
  const clone = enableBakedVertexColors(standard);
  assert.ok(clone instanceof MeshStandardMaterial);
  assert.equal(clone!.vertexColors, true);
  assert.equal(standard.vertexColors, false);
  assert.equal(enableBakedVertexColors(new MeshBasicMaterial()), undefined);
});

test('compiler bakes AO into merged batches and leaves instanced batches to the live path', () => {
  const material = new MeshStandardMaterial({color: 0xffffff});
  const root = new Group();
  root.add(boxAt(0, 0, 0, material), boxAt(2, 0, 0, material));

  const occupancy = createSetOccupancy();
  occupancy.add(0, 0, 0);
  occupancy.add(1, 0, 0);
  occupancy.add(2, 0, 0);
  occupancy.add(3, 0, 0);

  const compile = compileStaticWorld({
    root,
    owner: 'town',
    domainId: 'surface',
    cellSize: 16,
    ao: {occupancy, grid: {cellSize: 1}},
  });
  assert.ok(compile.report.ao.bakedGeometries >= 1);
  assert.ok(compile.report.ao.bakedVertices > 0);
  const merged = compile.chunks.flatMap((chunk) => chunk.object.children).find((child) => child.name.startsWith('compiled-merge'));
  assert.ok(merged);
  const mergedMesh = merged as Mesh;
  assert.ok(mergedMesh.geometry.getAttribute('color'));
  const mergedMaterial = mergedMesh.material as MeshStandardMaterial;
  assert.equal(mergedMaterial.vertexColors, true);
  assert.notEqual(mergedMaterial, material);
  assert.equal(material.vertexColors, false);
  compile.dispose();
});

test('repeated identical geometry stays instanced and is reported as AO-skipped', () => {
  const material = new MeshStandardMaterial({color: 0xffffff});
  const shared = new BoxGeometry(1, 1, 1);
  const root = new Group();
  for (const x of [0, 2]) {
    const mesh = new Mesh(shared, material);
    mesh.position.set(x + 0.5, 0.5, 0.5);
    mesh.name = `shared-${x}`;
    root.add(mesh);
  }
  const occupancy = createSetOccupancy();
  occupancy.add(0, 0, 0);
  occupancy.add(2, 0, 0);
  const compile = compileStaticWorld({
    root,
    owner: 'town',
    domainId: 'surface',
    cellSize: 16,
    ao: {occupancy, grid: {cellSize: 1}},
  });
  const instanced = compile.chunks.flatMap((chunk) => chunk.object.children).find((child) => child.name.startsWith('compiled-instance'));
  assert.ok(instanced);
  assert.equal(compile.report.ao.bakedGeometries, 0);
  assert.equal(compile.report.ao.instancedSkipped, 1);
  compile.dispose();
});
