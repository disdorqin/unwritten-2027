import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {Color, Fog, InstancedMesh, PerspectiveCamera, Scene, Vector3} from 'three';
import type {Texture} from 'three';
import {VegetationImpostorSwitch} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/vegetation-impostor-switch';
import {
  IMPOSTOR_LOD_RULES,
  impostorAtlasBytes,
  validateImpostorManifest,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';
import type {ImpostorManifest, ImpostorPrototype} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';
import {
  planVegetationImpostorFrame,
  prototypeInstanceHeight,
  prototypeViewBandDegrees,
  vegetationImpostorRepresentations,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/vegetation-impostor-lod';
import type {VegetationImpostorTree} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/vegetation-impostor-lod';
import {createFrontRidgeVegetation} from '../tools/voxel-tavern/town-blockout/front-ridge-vegetation';
import {parseFrontRidgeVegetationImpostorMode} from '../tools/voxel-tavern/town-blockout/front-ridge-vegetation-impostor-mode';

const MANIFEST_PATH = join('assets-source', 'impostor', 'front-ridge', 'manifest.json');
const MANIFEST: ImpostorManifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as ImpostorManifest;
const VEGETATION_SOURCE = join('tools', 'voxel-tavern', 'town-blockout', 'front-ridge-vegetation.ts');
const ATLAS_DIR = join('assets-source', 'impostor', 'front-ridge');

function prototype(overrides: Partial<ImpostorPrototype> = {}): ImpostorPrototype {
  return {
    key: 'front-ridge-pine',
    domainId: 'front-ridge',
    spaceId: 'front-ridge/south-face',
    sourceRevision: 'front-ridge-vegetation.ts@9527ef41593d',
    atlasFile: 'front-ridge-pine.png',
    atlasRevision: '2aa668de',
    atlasWidth: 1024,
    atlasHeight: 128,
    tileSize: 128,
    columns: 8,
    elevations: [0],
    pivot: {x: 0, y: 0, z: 0},
    bounds: {minX: -1.852, minY: 0, minZ: -1.712, maxX: 1.852, maxY: 8.5, maxZ: 1.9},
    alphaCutoff: 0.5,
    lighting: 'view-aligned-neutral',
    colorSpace: 'srgb',
    memoryBytes: impostorAtlasBytes(1024, 128),
    coverage: Array.from({length: 8}, () => 0.096),
    ...overrides,
  };
}

function tree(slot: number, x: number, z: number, options: {y?: number; height?: number; kind?: string} = {}): VegetationImpostorTree {
  return {
    id: `${options.kind ?? 'pine'}#${slot}`,
    kind: options.kind ?? 'pine',
    slot,
    prototypeId: 'front-ridge-pine',
    x,
    y: options.y ?? 0,
    z,
    height: options.height ?? 8.5,
    scale: (options.height ?? 8.5) / 8.5,
  };
}

function cameraAt(position: [number, number, number], target: [number, number, number], fov = 58): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 2400);
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(new Vector3(target[0], target[1], target[2]));
  camera.updateMatrixWorld();
  return camera;
}

function cameraSample(camera: PerspectiveCamera, viewportHeightPx = 1080) {
  const position = camera.getWorldPosition(new Vector3());
  const forward = camera.getWorldDirection(new Vector3());
  return {
    x: position.x, y: position.y, z: position.z,
    forwardX: forward.x, forwardY: forward.y, forwardZ: forward.z,
    fovYRadians: camera.fov * (Math.PI / 180),
    viewportHeightPx,
  };
}

function fakeTexture(): Texture {
  return {
    isTexture: true,
    dispose(): void {},
    colorSpace: '',
    generateMipmaps: true,
    minFilter: 0,
    magFilter: 0,
    anisotropy: 1,
  } as unknown as Texture;
}

function fakeLoader(): () => Promise<Texture> {
  return async () => fakeTexture();
}

function sceneWithFog(): Scene {
  const scene = new Scene();
  scene.fog = new Fog(0xadc2dd, 360, 1300);
  return scene;
}

function snapshotOf(mesh: InstancedMesh): Float32Array {
  return Float32Array.from(mesh.instanceMatrix.array as ArrayLike<number>);
}

describe('front-ridge vegetation impostor mode switch', () => {
  it('parses the vegImpostor search value', () => {
    assert.equal(parseFrontRidgeVegetationImpostorMode(null), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode(undefined), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode(''), 'impostor');
    assert.equal(parseFrontRidgeVegetationImpostorMode('1'), 'impostor');
    assert.equal(parseFrontRidgeVegetationImpostorMode(' ON '), 'impostor');
    assert.equal(parseFrontRidgeVegetationImpostorMode('impostor'), 'impostor');
    assert.equal(parseFrontRidgeVegetationImpostorMode('0'), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode('off'), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode('false'), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode('none'), 'off');
    assert.equal(parseFrontRidgeVegetationImpostorMode('3d'), '3d');
    assert.equal(parseFrontRidgeVegetationImpostorMode('baseline'), '3d');
    assert.equal(parseFrontRidgeVegetationImpostorMode('shrub'), 'impostor');
  });
});

describe('front-ridge vegetation impostor planner', () => {
  const prototypes = [prototype()];
  // Camera at the origin looking down -z: a tree at z = -d is d metres in front.
  const camera = cameraSample(cameraAt([0, 10, 0], [0, 10, -1]));

  it('keeps every tree on the 3D path when no kind is allowed', () => {
    const trees = [tree(0, -20, 0), tree(1, 20, 0)];
    const plan = planVegetationImpostorFrame({trees, prototypes, camera});
    assert.equal(plan.instances.length, 0);
    assert.equal(plan.stats.near, 2);
    assert.equal(plan.stats.unsupportedKind, 2);
    assert.deepEqual(plan.near.get('pine'), [0, 1]);
    assert.deepEqual(plan.decisions.map((decision) => decision.reason), ['kind', 'kind']);
  });

  it('applies the shipped 32px / 38.4px hysteresis band', () => {
    // 8.5m tree, 1080px viewport, 58deg fov: ~35px at 236m (inside the band),
    // ~28px at 300m (enters the atlas), ~138px at 60m (leaves it).
    const band = tree(0, 0, -236);
    const far = tree(1, 0, -300);
    const close = tree(2, 0, -60);
    const first = planVegetationImpostorFrame({
      trees: [band], prototypes, camera, options: {kinds: ['pine']},
    });
    assert.equal(first.decisions[0].tier, 'near');
    assert.ok(first.decisions[0].projectedPx >= IMPOSTOR_LOD_RULES.impostorPx);
    assert.ok(first.decisions[0].projectedPx <= IMPOSTOR_LOD_RULES.impostorPx * (1 + IMPOSTOR_LOD_RULES.hysteresis));

    const held = planVegetationImpostorFrame({
      trees: [band],
      prototypes,
      camera,
      previous: new Map([[band.id, 'impostor']]),
      options: {kinds: ['pine']},
    });
    assert.equal(held.decisions[0].tier, 'impostor');
    assert.equal(held.decisions[0].heldByHysteresis, true);
    assert.equal(held.stats.heldByHysteresis, 1);

    const enters = planVegetationImpostorFrame({
      trees: [far], prototypes, camera, options: {kinds: ['pine']},
    });
    assert.equal(enters.decisions[0].tier, 'impostor');

    const holdsFull = planVegetationImpostorFrame({
      trees: [band],
      prototypes,
      camera,
      previous: new Map([[band.id, 'full']]),
      options: {kinds: ['pine']},
    });
    assert.equal(holdsFull.decisions[0].tier, 'near');
    assert.equal(holdsFull.decisions[0].reason, 'detail');
    assert.equal(holdsFull.decisions[0].heldByHysteresis, true);

    const exits = planVegetationImpostorFrame({
      trees: [close],
      prototypes,
      camera,
      previous: new Map([[close.id, 'impostor']]),
      options: {kinds: ['pine']},
    });
    assert.equal(exits.decisions[0].tier, 'near');
    assert.equal(exits.decisions[0].heldByHysteresis, false);
  });

  it('gates steep camera elevations back to real 3D', () => {
    const rows = prototype();
    assert.deepEqual(prototypeViewBandDegrees(rows), {min: -20, max: 20});
    const steepRows = prototype({elevations: [-30, 0, 30]});
    assert.deepEqual(prototypeViewBandDegrees(steepRows), {min: -50, max: 50});
    const target = tree(0, 0, 0);
    const overhead = cameraSample(cameraAt([0, 200, 0.001], [0, 0, 0]));
    const plan = planVegetationImpostorFrame({trees: [target], prototypes, camera: overhead, options: {kinds: ['pine']}});
    assert.equal(plan.decisions[0].tier, 'near');
    assert.equal(plan.decisions[0].reason, 'elevation');
    assert.equal(plan.stats.elevationGated, 1);
    assert.equal(plan.stats.impostor, 0);
  });

  it('keeps trees behind the camera on the 3D path', () => {
    const behind = tree(0, 0, 200);
    const plan = planVegetationImpostorFrame({trees: [behind], prototypes, camera, options: {kinds: ['pine']}});
    assert.equal(plan.decisions[0].tier, 'near');
    assert.equal(plan.decisions[0].reason, 'behind-camera');
    assert.equal(plan.stats.behindCamera, 1);
  });

  it('spends the billboard budget nearest-first', () => {
    const trees = [tree(0, 0, -600), tree(1, 0, -400), tree(2, 0, -500), tree(3, 0, -300)];
    const plan = planVegetationImpostorFrame({
      trees, prototypes, camera, options: {kinds: ['pine'], maxImpostorInstances: 2},
    });
    assert.equal(plan.instances.length, 2);
    assert.deepEqual(plan.instances.map((instance) => instance.slot), [1, 3]);
    assert.deepEqual(plan.near.get('pine'), [0, 2]);
    assert.equal(plan.stats.budgetSkipped, 2);
    assert.equal(plan.stats.near + plan.stats.impostor, 4);
  });

  it('selects the tile column from the object->camera azimuth', () => {
    const single = tree(0, 0, 0);
    const eastCamera = cameraSample(cameraAt([280, 2, 0], [0, 2, 0]));
    const plan = planVegetationImpostorFrame({
      trees: [single], prototypes, camera: eastCamera, options: {kinds: ['pine']},
    });
    // Camera sits east of the tree => object->camera azimuth = +pi/2 => column 2.
    assert.equal(plan.instances[0].column, 2);
    assert.equal(plan.instances[0].tile, 2);
    assert.ok(Math.abs(plan.instances[0].azimuthRadians - Math.PI / 2) < 1e-6);
  });

  it('keeps decisions in tree order and instance order stable', () => {
    const trees = [tree(0, 0, -500), tree(1, 0, -200), tree(2, 0, -400)];
    const plan = planVegetationImpostorFrame({trees, prototypes, camera, options: {kinds: ['pine']}});
    assert.deepEqual(plan.decisions.map((decision) => decision.slot), [0, 1, 2]);
    assert.deepEqual(plan.instances.map((instance) => instance.slot), [0, 2]);
    assert.deepEqual(plan.near.get('pine') ?? [], [1]);
    const representations = vegetationImpostorRepresentations(plan);
    assert.equal(representations.get('pine#0'), 'impostor');
  });

  it('falls back to 3D when the prototype or the kind is unknown', () => {
    const unknown = {...tree(0, 0, 500), prototypeId: 'no-such-prototype'};
    const plan = planVegetationImpostorFrame({trees: [unknown], prototypes, camera, options: {kinds: ['pine']}});
    assert.equal(plan.decisions[0].reason, 'prototype');
    assert.equal(plan.stats.missingPrototype, 1);
  });

  it('reports prototype height from the manifest bounds', () => {
    assert.ok(Math.abs(prototypeInstanceHeight(prototype(), 2) - 17) < 1e-6);
  });
});

describe('front-ridge baked atlas reuse', () => {
  it('validates the shipped manifest and pins the vegetation source revision', () => {
    assert.deepEqual(validateImpostorManifest(MANIFEST), []);
    const sha1 = createHash('sha1').update(readFileSync(VEGETATION_SOURCE)).digest('hex');
    for (const entry of MANIFEST.prototypes) {
      const suffix = entry.sourceRevision.split('@')[1] ?? '';
      assert.equal(sha1.slice(0, suffix.length), suffix, `${entry.key} was baked from a different vegetation file`);
      assert.equal(entry.atlasWidth, entry.columns * entry.tileSize);
      assert.equal(entry.atlasHeight, entry.elevations.length * entry.tileSize);
      assert.equal(entry.memoryBytes, impostorAtlasBytes(entry.atlasWidth, entry.atlasHeight));
      assert.ok(statSync(join(ATLAS_DIR, entry.atlasFile)).size > 0);
    }
  });
});

describe('front-ridge vegetation impostor switch adapter', () => {
  it('compacts the source meshes and restores them on dispose', async () => {
    const scene = sceneWithFog();
    const vegetation = createFrontRidgeVegetation();
    scene.add(vegetation.group);
    const pine = vegetation.group.getObjectByName('vegetation-pines') as InstancedMesh;
    const flagPine = vegetation.group.getObjectByName('vegetation-flag-pines') as InstancedMesh;
    const pineBefore = snapshotOf(pine);
    const flagBefore = snapshotOf(flagPine);
    const prototypes = MANIFEST.prototypes.filter((entry) => entry.key === 'front-ridge-pine' || entry.key === 'front-ridge-flagpine');
    const switchField = new VegetationImpostorSwitch({
      sources: [
        {kind: 'pine', mesh: pine, prototypeKey: 'front-ridge-pine'},
        {kind: 'flagpine', mesh: flagPine, prototypeKey: 'front-ridge-flagpine'},
      ],
      prototypes,
      parent: scene,
      loadTexture: fakeLoader(),
    });
    await switchField.ready();
    assert.equal(switchField.getStats().loadedPrototypes, 2);
    assert.equal(switchField.getStats().textureMemoryBytes, 2 * impostorAtlasBytes(1024, 128));

    const plan = switchField.update(cameraAt([320, 26, 120], [330, 80, 650]), 1080);
    const stats = switchField.getStats();
    assert.equal(plan.stats.total, 212);
    assert.equal(stats.near + stats.impostor, 212);
    assert.ok(stats.impostor > 0, 'the town eye must see far trees on the atlas path');
    assert.equal(pine.count, plan.near.get('pine')?.length ?? 0);
    assert.ok(pine.count < pineBefore.length / 16);
    // Packed prefix must carry the original matrices of the near slots, in order.
    const nearSlots = plan.near.get('pine') ?? [];
    const array = pine.instanceMatrix.array as Float32Array;
    for (let target = 0; target < nearSlots.length; target++) {
      const from = nearSlots[target] * 16;
      for (const offset of [0, 12, 13, 14]) {
        assert.equal(array[target * 16 + offset], pineBefore[from + offset]);
      }
    }
    // Billboard instances are drawn per prototype and match the plan.
    const pineBillboards = scene.getObjectByName('vegetation-impostor:front-ridge-pine') as InstancedMesh;
    const flagBillboards = scene.getObjectByName('vegetation-impostor:front-ridge-flagpine') as InstancedMesh;
    const drawn = pineBillboards.count + flagBillboards.count;
    assert.equal(drawn, plan.instances.length);
    assert.equal(stats.impostorTriangles, plan.instances.length * 2);
    const nearPine = plan.near.get('pine')?.length ?? 0;
    const nearFlag = plan.near.get('flagpine')?.length ?? 0;
    assert.equal(stats.sourceTriangles, nearPine * 60 + nearFlag * 44);
    assert.equal(stats.baselineTriangles, 157 * 60 + 55 * 44);
    assert.equal(stats.triangles, stats.sourceTriangles + plan.instances.length * 2);
    assert.ok(stats.triangles < stats.baselineTriangles);
    // Fog uniforms follow the live scene fog, every frame.
    const material = pineBillboards.material as unknown as {uniforms: Record<string, {value: unknown}>};
    assert.equal(material.uniforms.fogFar.value, 1300);
    assert.equal(material.uniforms.fogNear.value, 360);
    (scene.fog as Fog).far = 900;
    switchField.update(cameraAt([320, 26, 200], [330, 80, 650]), 1080);
    assert.equal(material.uniforms.fogFar.value, 900);

    // Night tint multiplies the 3D material night factor (0x8b98ad linear).
    const dayTint = switchField.getStats().tint[0];
    switchField.setNight(true);
    const nightTint = switchField.getStats().tint[0];
    assert.ok(Math.abs(nightTint / dayTint - 0.2582) < 0.01);

    switchField.dispose();
    assert.equal(pine.count, 157);
    assert.equal(flagPine.count, 55);
    assert.deepEqual(Array.from(pine.instanceMatrix.array as Float32Array), Array.from(pineBefore));
    assert.equal(scene.getObjectByName('vegetation-impostor'), undefined);
    vegetation.dispose();
  });

  it('keeps 3D inside the baked band and restores it for overhead / cable views', async () => {
    const scene = sceneWithFog();
    const vegetation = createFrontRidgeVegetation();
    scene.add(vegetation.group);
    const pine = vegetation.group.getObjectByName('vegetation-pines') as InstancedMesh;
    const switchField = new VegetationImpostorSwitch({
      sources: [{kind: 'pine', mesh: pine, prototypeKey: 'front-ridge-pine'}],
      prototypes: [MANIFEST.prototypes.find((entry) => entry.key === 'front-ridge-pine')!],
      parent: scene,
      loadTexture: fakeLoader(),
    });
    await switchField.ready();
    const overhead = switchField.update(cameraAt([330, 520, 650], [330, 0, 650]), 1080);
    assert.equal(overhead.stats.impostor, 0);
    assert.ok(overhead.stats.elevationGated > 0);
    assert.equal(pine.count, 157);
    const cable = switchField.update(cameraAt([440, 300, 520], [350, 40, 620]), 1080);
    assert.equal(cable.stats.impostor, 0);
    assert.equal(pine.count, 157);
    switchField.dispose();
    vegetation.dispose();
  });

  it('leaves the 3D path untouched while the atlas is still loading', async () => {
    const scene = sceneWithFog();
    const vegetation = createFrontRidgeVegetation();
    const pine = vegetation.group.getObjectByName('vegetation-pines') as InstancedMesh;
    let resolve: ((texture: Texture) => void) | undefined;
    const switchField = new VegetationImpostorSwitch({
      sources: [{kind: 'pine', mesh: pine, prototypeKey: 'front-ridge-pine'}],
      prototypes: [MANIFEST.prototypes.find((entry) => entry.key === 'front-ridge-pine')!],
      parent: scene,
      loadTexture: () => new Promise<Texture>((done) => { resolve = done; }),
    });
    const plan = switchField.update(cameraAt([320, 26, 120], [330, 80, 650]), 1080);
    assert.equal(plan.stats.impostor, 0);
    assert.equal(plan.stats.missingPrototype, 157);
    assert.equal(pine.count, 157);
    resolve?.(fakeTexture());
    await switchField.ready();
    const after = switchField.update(cameraAt([320, 26, 120], [330, 80, 650]), 1080);
    assert.ok(after.stats.impostor > 0);
    switchField.dispose();
    assert.equal(pine.count, 157);
    vegetation.dispose();
  });

  it('honours the master switch and setLights / setTint', async () => {
    const scene = sceneWithFog();
    const vegetation = createFrontRidgeVegetation();
    const pine = vegetation.group.getObjectByName('vegetation-pines') as InstancedMesh;
    const switchField = new VegetationImpostorSwitch({
      sources: [{kind: 'pine', mesh: pine, prototypeKey: 'front-ridge-pine'}],
      prototypes: [MANIFEST.prototypes.find((entry) => entry.key === 'front-ridge-pine')!],
      parent: scene,
      loadTexture: fakeLoader(),
      enabled: false,
    });
    await switchField.ready();
    const disabled = switchField.update(cameraAt([320, 26, 120], [330, 80, 650]), 1080);
    assert.equal(disabled.stats.impostor, 0);
    assert.equal(pine.count, 157);
    assert.equal(switchField.getStats().mode, '3d');

    switchField.setEnabled(true);
    switchField.update(cameraAt([320, 26, 120], [330, 80, 650]), 1080);
    assert.ok(switchField.getStats().impostor > 0);

    switchField.setLights(
      {color: new Color(0xffffff), intensity: 0.9},
      {color: new Color(0xffffff), intensity: 1.35},
    );
    const tint = switchField.getStats().tint[0];
    // (0.9 + 1.35 * 0.35) / 2.25 = 0.61
    assert.ok(Math.abs(tint - 0.61) < 0.01);
    switchField.setTint(new Color(1, 1, 1));
    assert.equal(switchField.getStats().tint[0], 1);
    switchField.dispose();
    vegetation.dispose();
  });
});
