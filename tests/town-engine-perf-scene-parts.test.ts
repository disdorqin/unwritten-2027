import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial} from './helpers/town-three-r183.ts';
import {describeSceneAssetParts} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-world-compiler';
import {AssetRegistry, assetPartKey} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/asset-descriptor';

function standard(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({color: new Color(color), roughness: 0.8, metalness: 0.1});
}

function offsetRoot(east: number, height: number, north: number): Group {
  const root = new Group();
  root.position.set(east, height, north);
  root.updateMatrixWorld(true);
  return root;
}

test('static, instanced and animated parts get classes, 3D bounds and stable ids', () => {
  const root = offsetRoot(40, 750, -12);
  const wall = new Mesh(new BoxGeometry(4, 3, 1), standard(0xcccccc));
  wall.name = 'wall';
  wall.position.set(0, 1.5, 0);
  const door = new Mesh(new BoxGeometry(1, 2, 0.2), standard(0x885522));
  door.name = 'door';
  door.userData.perfDynamic = true;
  door.position.set(2, 1, 0);
  const instanced = new InstancedMesh(new BoxGeometry(1, 1, 1), standard(0x88aa44), 2);
  instanced.name = 'fence';
  instanced.setMatrixAt(0, new Matrix4().makeTranslation(0, 0.5, 0));
  instanced.setMatrixAt(1, new Matrix4().makeTranslation(10, 0.5, 0));
  root.add(wall, door, instanced);
  root.updateMatrixWorld(true);
  const report = describeSceneAssetParts({root, owner: 'sky', domainId: 'sky-city', spaceId: 'island'});
  assert.equal(report.parts.length, 3);
  const wallPart = report.parts.find((part) => part.assetId.endsWith('wall#0'));
  const doorPart = report.parts.find((part) => part.assetId.endsWith('door#1'));
  const fencePart = report.parts.find((part) => part.assetId.endsWith('fence#2'));
  assert.ok(wallPart && doorPart && fencePart);
  assert.equal(wallPart.kind, 'static');
  assert.equal(doorPart.kind, 'rigid');
  assert.equal(fencePart.kind, 'instance');
  assert.ok(Math.abs(wallPart.bounds.minY - 750) < 0.01);
  assert.ok(Math.abs(doorPart.bounds.minY - 750) < 0.01);
  assert.ok(Math.abs(fencePart.bounds.maxX - (40 + 10 + 0.5)) < 0.01);
  assert.equal(wallPart.owner, 'sky');
  assert.equal(wallPart.spaceId, 'island');
  assert.equal(wallPart.floorId, 'ground');
  assert.notEqual(assetPartKey(wallPart), assetPartKey(doorPart));
});

test('revisions are stable across calls and change only with their own input', () => {
  const root = offsetRoot(0, 0, 0);
  const first = new Mesh(new BoxGeometry(2, 2, 2), standard(0xffffff));
  first.name = 'shared';
  const second = first.clone();
  second.name = 'shared-copy';
  second.position.x = 5;
  root.add(first, second);
  root.updateMatrixWorld(true);
  const run = () => describeSceneAssetParts({root, owner: 'town', domainId: 'town'});
  const a = run();
  const b = run();
  assert.deepEqual(a.parts.map((part) => part.geometryRev), b.parts.map((part) => part.geometryRev));
  assert.deepEqual(a.parts.map((part) => part.transformRev), b.parts.map((part) => part.transformRev));
  assert.equal(a.parts[0].geometryRev, a.parts[1].geometryRev, 'shared geometry keeps one layout revision');
  assert.notEqual(a.parts[0].transformRev, a.parts[1].transformRev, 'different transforms differ');
  second.material = standard(0x000000);
  const c = run();
  assert.notEqual(a.parts[1].materialRev, c.parts[1].materialRev);
});

test('hidden subtrees and excluded meshes are skipped, multi-material splits per group', () => {
  const root = offsetRoot(0, 0, 0);
  const hiddenGroup = new Group();
  const hidden = new Mesh(new BoxGeometry(1, 1, 1), standard(0xffffff));
  hiddenGroup.visible = false;
  hiddenGroup.add(hidden);
  const multiGeometry = new BoxGeometry(2, 2, 2);
  multiGeometry.clearGroups();
  multiGeometry.addGroup(0, 18, 0);
  multiGeometry.addGroup(18, 18, 1);
  const multi = new Mesh(multiGeometry, [standard(0xff0000), standard(0x00ff00)]);
  multi.name = 'multi';
  const excluded = new Mesh(new BoxGeometry(1, 1, 1), standard(0xffffff));
  excluded.name = 'excluded';
  root.add(hiddenGroup, multi, excluded);
  root.updateMatrixWorld(true);
  const report = describeSceneAssetParts({
    root,
    owner: 'town',
    domainId: 'town',
    include: (mesh) => mesh.name !== 'excluded',
  });
  assert.equal(report.parts.length, 2, 'multi-material produces one part per material group');
  assert.deepEqual(report.parts.map((part) => part.partId).sort(), ['mesh:g0', 'mesh:g1']);
  assert.notEqual(report.parts[0].materialRev, report.parts[1].materialRev);
  assert.equal(report.skipped, 0);
});

test('an optional registry receives one part per described group', () => {
  const root = offsetRoot(0, 0, 0);
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), standard(0x123456));
  mesh.name = 'crate';
  root.add(mesh);
  root.updateMatrixWorld(true);
  const registry = new AssetRegistry();
  const report = describeSceneAssetParts({root, owner: 'town', domainId: 'town', registry});
  assert.equal(report.registeredKeys.length, 1);
  assert.equal(registry.list().length, 1);
  assert.equal(registry.list({domainId: 'town'}).length, 1);
  assert.equal(registry.list()[0].assetId.endsWith('crate#0'), true);
  assert.equal(report.parts[0].kind, 'static');
});
