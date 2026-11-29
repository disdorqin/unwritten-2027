import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import {
  GOAL_A_CAVE_DETAIL_LAYERS,
  mountGoalACaveDetailSet,
  type GoalACaveDetailMount,
} from '../tools/voxel-tavern/town-blockout/underground-cave-detail-set.js';
import { createGoalACaveDetailHost } from '../tools/voxel-tavern/town-blockout/goal-a-cave-detail-host.js';

const root = process.cwd();
const assetDir = `${root}/assets-source/goal-world/underground/kenney-modular-cave-kit`;
const evidenceDir = `${root}/.evidence/goal-assets/goal-a/kenney-modular-cave-kit`;
const licensePath = `${root}/public/licenses/goal-world/kenney-modular-cave-kit/License.txt`;

function inspectGlb(path: string) {
  const data = readFileSync(path);
  assert.equal(data.toString('ascii', 0, 4), 'glTF');
  assert.equal(data.readUInt32LE(4), 2, 'GLB 2 header');
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.toString('utf8', 20, 20 + jsonLength).trim());
  const primitive = json.meshes[0].primitives[0];
  const position = json.accessors[primitive.attributes.POSITION];
  const normal = json.accessors[primitive.attributes.NORMAL];
  const indices = json.accessors[primitive.indices];
  const normalView = json.bufferViews[normal.bufferView];
  const binStart = 20 + jsonLength + 8;
  const normalStart = binStart + (normalView.byteOffset ?? 0) + (normal.byteOffset ?? 0);
  const normalValues = Array.from({ length: normal.count * 3 }, (_, i) => data.readFloatLE(normalStart + i * 4));
  return {
    data,
    json,
    vertexCount: position.count,
    triangleCount: indices.count / 3,
    bounds: [position.min, position.max] as const,
    normalCount: normal.count,
    normalsAreFinite: normalValues.every(Number.isFinite),
    normalLengths: Array.from({ length: normal.count }, (_, i) =>
      Math.hypot(normalValues[i * 3]!, normalValues[i * 3 + 1]!, normalValues[i * 3 + 2]!)),
  };
}

test('Kenney source package and both selected GLBs match the registered CC0 source evidence', () => {
  const zip = readFileSync(`${evidenceDir}/kenney-modular-cave-kit.zip`);
  assert.equal(createHash('sha256').update(zip).digest('hex').toUpperCase(),
    '48F37A6D4F241124CD7DA17DA1C6D4ED1BF1820BB149DCB233FBD5EBDD8BA996');
  const license = readFileSync(licensePath, 'utf8');
  assert.match(license, /Modular Cave Kit \(1\.0\)/);
  assert.match(license, /Creative Commons Zero, CC0/i);

  const sources = [
    ['template-detail.glb', '9717D0D056D5416DEA0B6C2352F200CE6A5A20ACDFC6D48201B2DC870E7DE062'],
    ['template-wall-detail-a.glb', '8EE44E34E103794B60C588B617E384AD4B26FFCC8751F859373405E68954DC92'],
  ] as const;
  for (const [file, expectedSha] of sources) {
    const model = inspectGlb(`${assetDir}/${file}`);
    assert.equal(createHash('sha256').update(model.data).digest('hex').toUpperCase(), expectedSha, file);
    assert.equal(model.json.asset.version, '2.0');
    assert.ok(model.vertexCount > 500 && model.triangleCount > 300, `${file}: source mesh has detail geometry`);
    assert.equal(model.normalCount, model.vertexCount, `${file}: normals cover every vertex`);
    assert.ok(model.normalsAreFinite, `${file}: all source normals are finite`);
    assert.ok(model.normalLengths.every(length => length > .98 && length < 1.02), `${file}: normals are normalized`);
    const [min, max] = model.bounds;
    assert.ok(max[0] - min[0] > 1 && max[1] - min[1] > 2 && max[1] - min[1] < 5,
      `${file}: model is metre-scale dressing, not a whole cavern shell`);
  }
});

test('one visual-only corner, fractured wall, fissure and ore detail set mounts to all four existing Goal-A layers', () => {
  const corner = new Group();
  corner.add(new Mesh(new BoxGeometry(2.64, 4.35, 2.81), new MeshStandardMaterial()));
  const wall = new Group();
  wall.add(new Mesh(new BoxGeometry(4, 4.4, 2), new MeshStandardMaterial()));
  const mounts: GoalACaveDetailMount[] = GOAL_A_CAVE_DETAIL_LAYERS.map((layer, index) => ({
    layer: layer.id,
    target: new Group(),
    pose: { position: [index * 3, 0, -index * 2] as const, yaw: index * Math.PI / 4 },
  }));
  const result = mountGoalACaveDetailSet(mounts, { corner, wall });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.deepEqual(result.mountedLayers, GOAL_A_CAVE_DETAIL_LAYERS.map(layer => layer.id));
  assert.equal(result.visualMeshCount, 16, 'four layers × two GLB meshes + fissure + ore batch');
  for (const mount of mounts) {
    const root = mount.target.children[0] as Group;
    assert.match(root.name, new RegExp(`goal-a/underground/${mount.layer}`));
    assert.equal(root.userData.depth,
      GOAL_A_CAVE_DETAIL_LAYERS.find(layer => layer.id === mount.layer)?.depth);
    assert.equal(root.userData.collision, false);
    assert.equal(root.userData.interaction, false);
    assert.ok(root.getObjectByName(`goal-a/${mount.layer}/cave-corner`));
    assert.ok(root.getObjectByName(`goal-a/${mount.layer}/fractured-wall-detail`));
    assert.ok(root.getObjectByName(`goal-a/${mount.layer}/rock-fissures`));
    assert.ok(root.getObjectByName(`goal-a/${mount.layer}/exposed-ore-flecks`));
    root.traverse(node => assert.notEqual(node.userData.collision, true, 'decorative mesh must never register as collision'));
  }
  const preexisting = new Group();
  const retained = new Group();
  preexisting.add(retained);
  const disposeMount = { ...mounts[0]!, target: preexisting };
  // Use a second complete fixture to prove cleanup only removes this module's roots.
  const disposableMounts = mounts.map((m, i) => i === 0 ? disposeMount : m);
  const second = mountGoalACaveDetailSet(disposableMounts, { corner, wall });
  assert.equal(second.kind, 'ready');
  if (second.kind === 'ready') {
    second.dispose();
    assert.equal(preexisting.children.length, 1);
    assert.equal(preexisting.children[0], retained);
  }
  result.dispose();
  assert.ok(mounts.every(mount => mount.target.children.length === 0));
  assert.equal(corner.children.length, 1, 'source model remains owned by its loader/cache');
  assert.equal(wall.children.length, 1, 'source model remains owned by its loader/cache');
});

test('invalid or incomplete four-layer registrations do not mutate any existing model', () => {
  const corner = new Group().add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const wall = new Group().add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const mounts = GOAL_A_CAVE_DETAIL_LAYERS.map(layer => ({ layer: layer.id, target: new Group(), pose: { position: [0, 0, 0] as const } }));
  const duplicate = mounts.map((mount, index) => index === 3
    ? { ...mount, layer: mounts[0]!.layer }
    : mount);
  assert.deepEqual(mountGoalACaveDetailSet(duplicate, { corner, wall }), { kind: 'unavailable' });
  assert.deepEqual(mountGoalACaveDetailSet(mounts.slice(0, 3), { corner, wall }), { kind: 'unavailable' });
  assert.ok(mounts.every(mount => mount.target.children.length === 0));
});

test('incremental cave host remounts replaced roots and leaves shared templates owned by the loader', () => {
  const corner = new Group().add(new Mesh(new BoxGeometry(2, 3, 2), new MeshStandardMaterial()));
  const wall = new Group().add(new Mesh(new BoxGeometry(3, 3, 1), new MeshStandardMaterial()));
  const bridge = createGoalACaveDetailHost();
  const first = new Group();
  const staleUnregister = bridge.register('crystal-cavern', first, { position: [1, 2, 3] });
  assert.equal(bridge.status().kind, 'awaiting-layers');
  assert.equal(first.children.length, 0, 'must not synthesize a layer before assets arrive');
  assert.equal(bridge.setTemplates({ corner, wall }), true);
  assert.deepEqual(bridge.status().mountedLayers, ['crystal-cavern']);
  assert.equal(first.children.length, 1);

  const replacement = new Group();
  const unregisterReplacement = bridge.register('crystal-cavern', replacement, { position: [4, 5, 6] });
  assert.equal(first.children.length, 0, 'replacement detaches its old visual root');
  assert.equal(replacement.children.length, 1);
  staleUnregister();
  assert.equal(replacement.children.length, 1, 'stale unregister cannot detach a newer registration');
  unregisterReplacement();
  assert.deepEqual(bridge.status().mountedLayers, []);
  assert.equal(replacement.children.length, 0);

  const last = new Group();
  bridge.register('vault', last, { position: [0, 0, 0] });
  bridge.dispose();
  assert.equal(last.children.length, 0);
  assert.equal(bridge.status().kind, 'disposed');
  assert.equal(corner.children.length, 1, 'mount/dispose never takes ownership of loader templates');
  assert.equal(wall.children.length, 1, 'mount/dispose never takes ownership of loader templates');
});
