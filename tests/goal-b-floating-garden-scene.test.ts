import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { buildGoalBFloatingGardenScene } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-scene.ts';

test('GB23 composes the frozen island route, POIs and four licensed tree LODs over injected support', async () => {
  const parent = new Group();
  const requested: string[] = [];
  const scene = await buildGoalBFloatingGardenScene({
    supportAt: () => 48,
    blocked: () => false,
    treeBaseUrl: '/models/test-garden/',
    loader: { loadAsync: async (url: string) => {
      requested.push(url);
      return { scene: new Group() };
    } } as never,
  });
  parent.add(scene.group);
  try {
    assert.deepEqual(scene.group.children.map(child => child.name), [
      'goal-b-floating-garden-sky-r1', 'goal-b-floating-garden-isles-r1', 'goal-b-floating-garden-pois-r1',
    ]);
    assert.equal(scene.sky.shell.renderOrder, -1000);
    assert.equal(scene.sky.group.userData.visualOnly, true);
    assert.equal(scene.sky.group.userData.collision, false);
    assert.equal(scene.trees.length, 4);
    assert.deepEqual(scene.trees.map(tree => tree.levels.length), [3, 3, 3, 3]);
    assert.equal(requested.length, 12);
    assert.ok(requested.every(url => url.startsWith('/models/test-garden/')));
    assert.deepEqual(scene.surfaceAt(250, 280, 72), { height: 72, kind: 'island-top' });
    assert.deepEqual(scene.surfaceAt(64, 64, 48), { height: 48, kind: 'canonical-ground' });
    assert.equal(scene.surfaceAt(250, 280, 60), undefined, 'the gap between ground and island top stays unsupported');
    assert.equal(scene.surfaceAt(64, 64, 400), undefined, 'the sky visual never grants a support surface');
    assert.equal(scene.blocked(80, 64, 48), false, 'the return frame leaves its center walkable');
    assert.equal(scene.blocked(78.45, 64, 48), true, 'the return frame posts remain solid');
    assert.ok(scene.pois.group.getObjectByName('glide-ring-visual-only'));
    assert.ok(scene.islands.group.getObjectByName('isle-walkable-stair-treads'));
  } finally {
    scene.dispose();
    scene.dispose();
  }
  assert.equal(parent.children.length, 0);
  assert.equal(scene.group.children.length, 0);
});

test('GB23 composition fails closed when Goal-A support is absent', async () => {
  await assert.rejects(() => buildGoalBFloatingGardenScene({
    supportAt: () => undefined,
    blocked: () => false,
    loader: { loadAsync: async () => ({ scene: new Group() }) } as never,
  }), /supported Goal-A base sample/);
});

test('GB23 releases every loaded tree resource when a later LOD load fails', async () => {
  const disposed: string[] = [];
  let loads = 0;
  await assert.rejects(() => buildGoalBFloatingGardenScene({
    supportAt: () => 48,
    blocked: () => false,
    loader: { loadAsync: async () => {
      loads++;
      if (loads === 8) throw new Error('fixture LOD load failure');
      const id = loads;
      const geometry = new BoxGeometry(1, 1, 1);
      const material = new MeshBasicMaterial();
      geometry.addEventListener('dispose', () => disposed.push(`geometry-${id}`));
      material.addEventListener('dispose', () => disposed.push(`material-${id}`));
      const scene = new Group();
      scene.add(new Mesh(geometry, material));
      return { scene };
    } } as never,
  }), /fixture LOD load failure/);

  assert.equal(loads, 8);
  assert.equal(disposed.length, 14, 'seven successfully loaded GLBs each own one geometry and material');
  assert.equal(new Set(disposed).size, disposed.length, 'each owned resource is disposed once');
});
