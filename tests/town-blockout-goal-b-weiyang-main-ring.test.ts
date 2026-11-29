import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, BoxGeometry, DataTexture, Group, LoadingManager, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader as RuntimeGLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  createGoalBWeiyangMainRing,
  createGoalBWeiyangMainRingWithKenneyAssets,
} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring.ts';

test('Goal-B central Weiyang ring builds three walkable 80 m decks and preserves the 4 m corridor', () => {
  const hub = createGoalBWeiyangMainRing();
  const parent = new Group();
  // The monorepo and voxel probe pin distinct Three.js type trees; their runtime
  // Object3D instances are compatible, but TypeScript brands the declarations apart.
  parent.add(hub.group as unknown as Group);
  try {
    assert.equal(hub.group.name, 'goal-b-weiyang-main-ring');
    assert.equal(hub.outerRadius * 2, 80);
    assert.equal(hub.outerRadius - hub.innerRadius, 4);
    assert.deepEqual(Object.keys(hub.decks), ['lower', 'middle', 'upper']);
    assert.equal(hub.decks.lower.height, -6);
    assert.equal(hub.decks.middle.height, 0);
    assert.equal(hub.decks.upper.height, 6);

    for (const deck of ['lower', 'middle', 'upper'] as const) {
      for (let step = 0; step <= 128; step++) {
        const angle = Math.PI * 2 * step / 128;
        const east = 256 + 38 * Math.cos(angle);
        const north = 256 - 38 * Math.sin(angle);
        assert.equal(hub.floorHeightAt(east, north, deck), hub.decks[deck].height);
        assert.ok(hub.isWalkable(east, north, deck), `walkway gap at angle ${angle} on ${deck}`);
      }
      assert.equal(hub.floorHeightAt(256, 231, deck), hub.decks[deck].height, 'north spoke has support');
      assert.ok(hub.isWalkable(256, 231, deck), 'north spoke accepts a capsule');
      assert.equal(hub.floorHeightAt(256, 256, deck), hub.decks[deck].height, 'lift lobby landing has support');
      assert.equal(hub.floorHeightAt(256, 210, deck), undefined, 'space outside the ring is unsupported');
    }

    assert.deepEqual(hub.ports.map(port => port.id), ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    assert.ok(hub.ports.every(port => port.deck === 'middle' && port.clearWidth >= 1.8 && port.clearHeight >= 2.4));
    assert.ok(hub.ports.every(port => port.clearWidth === 2.28 && port.clearHeight === 2.53), 'door anchors report their real clear aperture');
    assert.deepEqual(hub.ports.find(port => port.id === 'captain') && {
      east: hub.ports.find(port => port.id === 'captain')!.east,
      north: hub.ports.find(port => port.id === 'captain')!.north,
    }, { east: 294, north: 256 });
    for (const name of ['weiyang-lower-annular-walkway', 'weiyang-middle-annular-walkway',
      'weiyang-upper-annular-walkway', 'weiyang-central-elevator-core', 'weiyang-middle-service-hatch']) {
      assert.ok(hub.group.getObjectByName(name), name);
    }

    // The captain's port is an actual unblocked bulkhead opening, not a portal marker on a solid wall.
    hub.group.updateMatrixWorld(true);
    const from = new Vector3(256 + 34.5, 1.3, -256);
    const ray = new Raycaster(from, new Vector3(1, 0, 0), 0, 7);
    const hit = ray.intersectObjects(hub.group.children as unknown as Group['children'], true)
      .find(({ object }) => object.name === 'weiyang-middle-outer-bulkhead');
    assert.equal(hit, undefined);
  } finally {
    hub.dispose();
  }
  assert.deepEqual(parent.children, []);
  assert.equal(hub.isWalkable(294, 256, 'middle'), true, 'disposing render resources does not mutate immutable support queries');
  hub.dispose();
});

test('Goal-B Weiyang ring validates its authored dimensions and deck ordering', () => {
  assert.throws(() => createGoalBWeiyangMainRing({ innerRadius: 36, outerRadius: 39 }), /at least 4 m/);
  assert.throws(() => createGoalBWeiyangMainRing({ innerRadius: 40, outerRadius: 36 }), /at least 4 m/);
  assert.throws(() => createGoalBWeiyangMainRing({ deckHeights: { lower: 0, middle: -6, upper: 6 } }), /ordered/);
  assert.throws(() => createGoalBWeiyangMainRing({ center: { east: Number.NaN, north: 256 } }), /finite/);
});

test('Kenney kit adapter recolors reusable source meshes and keeps all five ports open', () => {
  const hub = createGoalBWeiyangMainRing();
  const sourceGeometry = new BoxGeometry(1, 1, 1);
  const sourceMaterial = new MeshStandardMaterial({ color: 0xffffff });
  const fixture = () => new Group().add(new Mesh(sourceGeometry, sourceMaterial));
  const gateDoor = fixture();
  const leaf = new Mesh(sourceGeometry, sourceMaterial);
  leaf.name = 'door';
  gateDoor.add(leaf);
  const assets = { corridorWide: fixture(), cables: fixture(), gateDoor, floorDetailPanel: fixture() };
  const originalColor = sourceMaterial.color.getHex();
  try {
    assert.equal(hub.mountKitAssets(assets as unknown as Parameters<typeof hub.mountKitAssets>[0]), 147);
    assert.equal(hub.mountKitAssets(assets as unknown as Parameters<typeof hub.mountKitAssets>[0]), 0, 'mount is idempotent');
    assert.equal(sourceMaterial.color.getHex(), originalColor, 'source GLTF material remains reusable');
    assert.equal(hub.group.getObjectByName('weiyang-port-captain')?.visible, false, 'licensed doorway frame replaces prototype frame');
    const licensedPort = hub.group.getObjectByName('kenney-open-port-middle-captain');
    assert.ok(licensedPort);
    assert.equal(licensedPort.getObjectByName('door')?.visible, false, 'door leaf stays out of the 2.28 m clear width');
    assert.ok(hub.group.getObjectByName('kenney-corridor-upper-0-6'));
    assert.ok(hub.group.getObjectByName('kenney-ceiling-cable-lower-7'));
    assert.equal(hub.isWalkable(294, 256, 'middle'), true, 'render assets do not alter the ring support contract');
  } finally {
    hub.dispose();
    sourceGeometry.dispose();
    sourceMaterial.dispose();
  }
});

test('ready-to-mount builder requests each published Kenney GLB and attaches loader scenes', async () => {
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial();
  const make = () => new Group().add(new Mesh(geometry, material));
  const requested: string[] = [];
  const loader = {
    loadAsync: async (url: string) => {
      requested.push(url);
      return { scene: make() };
    },
  } as unknown as GLTFLoader;
  const ring = await createGoalBWeiyangMainRingWithKenneyAssets(
    {}, '/assets/weiyang/', loader as unknown as Parameters<typeof createGoalBWeiyangMainRingWithKenneyAssets>[2],
  );
  try {
    assert.deepEqual(requested, [
      '/assets/weiyang/modular-space-kit/corridor-wide.glb',
      '/assets/weiyang/modular-space-kit/cables.glb',
      '/assets/weiyang/modular-space-kit/gate-door.glb',
      '/assets/weiyang/modular-space-kit/template-floor-detail-a.glb',
    ]);
    assert.ok(ring.group.getObjectByName('kenney-corridor-middle-0-0'));
    assert.ok(ring.group.getObjectByName('kenney-open-port-upper-reactor'));
  } finally {
    ring.dispose();
    geometry.dispose();
    material.dispose();
  }
});

test('published Kenney GLBs parse through the real GLTFLoader and contain usable meshes', async () => {
  const imageTextures: DataTexture[] = [];
  const manager = new LoadingManager();
  manager.addHandler(/.+/, {
    load(_url: string, onLoad: (texture: DataTexture) => void) {
      // GLTFLoader geometry/material path is exercised; use a 1px in-memory texture in Node.
      const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      texture.needsUpdate = true;
      imageTextures.push(texture);
      onLoad(texture);
      return texture;
    },
  } as never);
  const loader = new RuntimeGLTFLoader(manager);
  const globals = globalThis as unknown as { self?: unknown };
  const previousSelf = globals.self;
  globals.self = globalThis;
  const root = 'public/models/goal-world/B/weiyang/modular-space-kit';
  try {
    for (const file of ['corridor-wide.glb', 'cables.glb', 'gate-door.glb', 'template-floor-detail-a.glb']) {
      const bytes = await readFile(`${root}/${file}`);
      const payload = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const gltf = await loader.parseAsync(payload, `${root}/`);
      gltf.scene.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(gltf.scene);
      assert.ok(bounds.getSize(new Vector3()).length() > 0, `${file} has non-empty, usable geometry`);
      let meshes = 0;
      gltf.scene.traverse(object => { if ((object as Mesh).isMesh) meshes++; });
      assert.ok(meshes > 0, `${file} contains renderable meshes`);
      const geometries = new Set<import('three').BufferGeometry>();
      const materials = new Set<import('three').Material>();
      gltf.scene.traverse(object => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        geometries.add(mesh.geometry);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }
  } finally {
    if (previousSelf === undefined) delete globals.self;
    else globals.self = previousSelf;
  }
  for (const texture of imageTextures) texture.dispose();
});
