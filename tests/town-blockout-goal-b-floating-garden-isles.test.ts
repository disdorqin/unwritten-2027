import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { Group } from 'three';
import { buildFloatingGardenIsles, loadFloatingGardenTreeAssets } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/floating-garden-isles';
import { floatingGardenPreset, gardenZone, isInsideFloatingGarden } from '../tools/voxel-tavern/town-blockout/alien-world/presets/floating-garden';

test('floating-garden preset fixes both local 512m rooms and their separately owned POIs', () => {
  assert.equal(floatingGardenPreset.seed, 20270102);
  assert.equal(floatingGardenPreset.boundsMetres.east, 512);
  assert.deepEqual(gardenZone('alien-garden-dome')?.sampleOrigin, { east: 0, north: 0 });
  assert.deepEqual(gardenZone('alien-garden-isles')?.sampleOrigin, { east: 768, north: 768 });
  assert.deepEqual(floatingGardenPreset.treePrototypes.map(tree => tree.seed), [4101, 4102, 4103, 4104]);
  assert.ok(floatingGardenPreset.zones.every(zone => zone.poi.every(poi => isInsideFloatingGarden(poi.point))));
  assert.equal(isInsideFloatingGarden({ east: 512.01, north: 1 }), false);
  assert.equal(isInsideFloatingGarden({ east: Number.NaN, north: 1 }), false);
});

test('walkable floating isle owns a separate support surface and a real stair route from Goal-A ground', () => {
  const scene = new Group() as any;
  const garden = buildFloatingGardenIsles({ terrainSupport: () => 48 });
  scene.add(garden.group);
  assert.equal(garden.group.name, 'goal-b-floating-garden-isles-r1');
  const top = garden.surfaceAt(250, 280, 72);
  assert.deepEqual(top, { height: 72, kind: 'island-top' });
  assert.equal(garden.surfaceAt(250, 280, 48), undefined, 'air beneath the suspended island is not ground');
  assert.equal(garden.surfaceAt(512, 512, 72), undefined);

  const { start: from, end: to, treadCount: steps, rise, treadDepth } = garden.stair;
  assert.ok(steps >= 130 && steps <= 160, `expected roughly 150 real risers, got ${steps}`);
  assert.ok(rise > 0 && rise <= .18, `riser exceeds 0.18m: ${rise}`);
  assert.ok(treadDepth >= .35, `tread is too shallow: ${treadDepth}`);
  assert.ok(Math.hypot(to.east-250,to.north-280)>15.5+.28,'rising stair reaches full height outside solid rock');
  assert.ok(Math.hypot(garden.landing.end.east-250,garden.landing.end.north-280)<7.1,'level landing reaches the island-top disc');
  assert.ok(garden.group.getObjectByName('isle-level-landing-bridge'));
  assert.ok(garden.group.getObjectByName('isle-glide-launch-deck'));
  assert.deepEqual(garden.surfaceAt(from.east, from.north, 48), { height: 48 + rise, kind: 'stair' });
  for (let index = 0; index < steps; index++) {
    const fraction = (index + .5) / steps;
    const east = from.east + (to.east - from.east) * fraction;
    const north = from.north + (to.north - from.north) * fraction;
    const height = 48 + rise * (index + 1);
    const support = garden.surfaceAt(east, north, height);
    assert.ok(support, `missing stair support at tread ${index}`);
    assert.ok(Math.abs(support.height - height) < .001);
    assert.equal(garden.blocked(east, north, height), false, `stair collision must permit the supported tread ${index}`);
    if (index < steps - 1) {
      const gapFraction = (index + 1) / steps;
      const gapEast = from.east + (to.east - from.east) * gapFraction;
      const gapNorth = from.north + (to.north - from.north) * gapFraction;
      const gapFeet = 48 + rise * (index + 1.5);
      assert.ok(garden.surfaceAt(gapEast, gapNorth, gapFeet), `support gap between treads ${index} and ${index + 1}`);
    }
  }
  assert.deepEqual(garden.surfaceAt(to.east,to.north,72),{height:72,kind:'landing'},'top tread meets real level bridge');
  for(let i=0;i<=100;i++){
    const f=i/100,e=to.east+(garden.landing.end.east-to.east)*f,n=to.north+(garden.landing.end.north-to.north)*f;
    assert.equal(garden.surfaceAt(e,n,72)?.height,72,'continuous level bridge');
    assert.equal(garden.blocked(e,n,72),false,'bridge center clear of solid rock and rail');
  }
  assert.deepEqual(garden.surfaceAt(garden.landing.end.east,garden.landing.end.north,72),{height:72,kind:'island-top'});
  assert.deepEqual(garden.surfaceAt(garden.launch.east,garden.launch.north,72),{height:72,kind:'launch-platform'});
  assert.equal(garden.blocked(garden.launch.east,garden.launch.north,72),false);
  assert.equal(garden.blocked(250, 280, 52), true, 'the sloped rock body blocks walking through its underside');
  assert.equal(garden.blocked(250, 280, 72), false, 'the top support remains walkable');

  assert.equal((garden.group.getObjectByName('isle-walkable-stair-treads') as { isInstancedMesh?: boolean })?.isInstancedMesh, true);
  assert.equal(garden.group.getObjectByName('isle-root-crystal-cluster')?.type, 'Mesh');
  const tendrils = Array.from({ length: 6 }, (_, index) => garden.group.getObjectByName(`isle-crystal-root-tendril-${index}`) as any);
  assert.ok(tendrils.every(Boolean), 'six visible low roots should tie the crystal plinth into the island crust');
  assert.equal(new Set(tendrils.map(root => root.geometry)).size, 1, 'repeated tendrils share one geometry');
  assert.ok(tendrils.every(root => root.userData.visualOnly && root.userData.support === false && root.userData.collision === false));
  assert.ok(tendrils.every(root => Math.hypot(root.position.x - 250, root.position.z + 280) < 6),
    'root details remain on the inner island-top surface, away from the stair landing');
  assert.deepEqual(garden.surfaceAt(250, 280, 72), { height: 72, kind: 'island-top' }, 'root dressing does not redefine island support');
  assert.equal(garden.blocked(250, 280, 72), false, 'root dressing does not change the canonical top collision query');
  const shrubs = ['isle-understorey-moss-round', 'isle-understorey-silver-bloom']
    .map(name => garden.group.getObjectByName(name) as any);
  assert.ok(shrubs.every(shrub => shrub?.isInstancedMesh && shrub.count === 9),
    'two shared low-poly understorey prototypes provide sparse island-top foliage');
  assert.ok(shrubs.every(shrub => shrub.userData.visualOnly && shrub.userData.support === false && shrub.userData.collision === false));
  for (const [east, north] of [[240.8, 274.8], [240.6, 289.4], [257.4, 274.8], [259.1, 282.4], [254.1, 290.3], [244.1, 273.2]]) {
    assert.deepEqual(garden.surfaceAt(east!, north!, 72), { height: 72, kind: 'island-top' },
      'understorey remains on the frozen island support surface');
    assert.equal(garden.blocked(east!, north!, 72), false, 'understorey does not add collision blockers');
  }
  assert.equal(garden.group.children.filter(child => child.name.startsWith('isle-distant-rock-')).length, 2);

  garden.dispose();
  garden.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(garden.group.children.length > 0, true, 'dispose detaches but does not mutate the returned scene graph');
});

test('EZ-Tree deliverable contains deterministic four-prototype near/mid/far GLBs with a buildable LOD catalog', async () => {
  const base = path.resolve('public/models/goal-world/alien-world/floating-garden');
  const manifest = JSON.parse(await readFile(path.resolve('assets-source/goal-world/alien-world/floating-garden/asset-manifest.json'), 'utf8')) as { lods: { seed: number; lod: string; file: string; sha256: string }[] };
  assert.equal(manifest.lods.length, 12);
  for (const asset of manifest.lods) {
    const bytes = await readFile(path.resolve(asset.file));
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    const jsonLength = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength)) as { meshes?: unknown[] };
    assert.ok((gltf.meshes?.length ?? 0) >= 2, 'each GLB contains generated branch and foliage meshes');
  }
  const scene = new Group() as any;
  const fakeLoader = { loadAsync: async (url: string) => ({ scene: Object.assign(new Group(), { name: url }) }) };
  const models = await loadFloatingGardenTreeAssets(scene, '/models/goal-world/alien-world/floating-garden/', fakeLoader as never);
  assert.equal(models.length, 4);
  assert.deepEqual(models.map(lod => lod.levels.length), [3, 3, 3, 3]);
  assert.deepEqual(models.map(lod => lod.scale.x), [0.6, 0.35, 0.9, 0.55],
    'four reused EZ-Tree species fit the walkable isle without one broad canopy dominating it');
  assert.ok(models.every(lod => lod.scale.x === lod.scale.y && lod.scale.y === lod.scale.z),
    'all existing LODs share one uniform prototype scale so swaps do not pop');
  assert.equal(scene.children.length, 4);
  assert.ok(manifest.lods.every(asset => asset.seed >= 4101 && asset.seed <= 4104));
  assert.ok(base.length > 0);
});

test('missing or non-walkable base samples fail closed instead of inventing a ground plane', () => {
  assert.throws(() => buildFloatingGardenIsles({ terrainSupport: () => undefined }), /requires a supported Goal-A base sample/);
  assert.throws(() => buildFloatingGardenIsles({ terrainSupport: () => 100 }), /above its sampled ground start/);
  let sample = 0;
  assert.throws(() => buildFloatingGardenIsles({ terrainSupport: () => ++sample === 18 ? undefined : 48 }), /No Goal-A terrain support at floating-garden stair route station/);
  assert.throws(() => buildFloatingGardenIsles({ terrainSupport: east => east > 228 ? 50 : 48 }), /ground support changes .* reroute required/);
  const start = { east: 211, north: 344 };
  const routeLength = Math.hypot(34, 62);
  const lateralRise = (east: number, north: number) => {
    const lateral = ((east - start.east) * -62 + (north - start.north) * -34) / routeLength;
    return lateral > 1 ? 49 : 48;
  };
  assert.throws(() => buildFloatingGardenIsles({ terrainSupport: lateralRise }), /intersects floating-garden stair tread 0 across its 3.1m width/);
});
