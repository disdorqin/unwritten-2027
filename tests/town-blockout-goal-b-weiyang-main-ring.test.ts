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
      assert.equal(hub.floorHeightAt(256, 256, deck), deck === 'middle' ? hub.decks[deck].height : undefined,
        'only the currently docked car provides support across the open shaft');
      assert.equal(hub.floorHeightAt(256, 210, deck), undefined, 'space outside the ring is unsupported');
    }

    assert.ok(hub.group.getObjectByName('weiyang-lower-sealed-outer-bulkhead'));
    assert.ok(hub.group.getObjectByName('weiyang-upper-sealed-outer-bulkhead'));
    assert.equal(hub.blockedAt(258.6,260.9,0),true,'the maintenance console owns actual collision');
    assert.equal(hub.blockedAt(256,260.9,0),false,'north approach no longer walks through the console');
    assert.deepEqual(hub.ports.map(port => port.id), ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    const expectedDecks = { docking: 'middle', bridge: 'upper', broadcast: 'middle', captain: 'upper', reactor: 'lower' } as const;
    assert.ok(hub.ports.every(port => port.deck === expectedDecks[port.id] && port.clearWidth >= 1.8 && port.clearHeight >= 2.4));
    assert.ok(hub.ports.every(port => port.clearWidth === 2.28 && port.clearHeight === 2.53), 'door anchors report their real clear aperture');
    for (const [index, port] of hub.ports.entries()) {
      const glyph = hub.group.getObjectByName(`port-${port.id}-visual-wayfinding-glyph`) as Group & {
        userData: Record<string, unknown>;
      } | undefined;
      assert.ok(glyph, `${port.id} portal has a nonverbal wayfinding glyph`);
      assert.deepEqual(glyph.userData, { visualOnly: true, text: false, authority: false, code: index + 1 });
      assert.equal(glyph.children.filter(child => child.name.startsWith('glyph-bar-')).length, index + 1,
        `${port.id} glyph is distinguishable without introducing text`);
      assert.ok(glyph.getObjectByName('glyph-recessed-backplate'));
    }
    assert.deepEqual(hub.ports.find(port => port.id === 'captain') && {
      east: hub.ports.find(port => port.id === 'captain')!.east,
      north: hub.ports.find(port => port.id === 'captain')!.north,
    }, { east: 294, north: 256 });
    assert.deepEqual(hub.ports.map(({ id, east, north }) => ({ id, east, north })), [
      { id: 'docking', east: 256, north: 294 },
      { id: 'bridge', east: 256, north: 294 },
      { id: 'broadcast', east: 218, north: 256 },
      { id: 'captain', east: 294, north: 256 },
      { id: 'reactor', east: 256, north: 218 },
    ]);
    for (const name of ['weiyang-lower-annular-walkway', 'weiyang-middle-annular-walkway',
      'weiyang-upper-annular-walkway', 'weiyang-central-elevator-core', 'weiyang-middle-service-hatch']) {
      assert.ok(hub.group.getObjectByName(name), name);
    }

    // Cardinal openings must be clear of actual instance geometry as well as support queries.
    const ribs: any[]=[];
    hub.group.traverse(object=>{if(object.name==='weiyang-ring-radial-ribs')ribs.push(object);});
    assert.equal(ribs.length,6);
    for(const rib of ribs) assert.equal(rib.count,44,'four cardinal ribs omitted from each bulkhead');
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

test('Weiyang elevator carries a boarded passenger continuously with visible fail-safe doors', () => {
  const hub = createGoalBWeiyangMainRing();
  try {
    assert.deepEqual(hub.elevatorSnapshot(), { deck: 'middle', target: undefined, phase: 'open', carHeight: 0, doorsOpen: true, passengerBoarded: false });
    assert.equal(hub.floorHeightAt(256, 256, 'middle'), 0);
    assert.equal(hub.floorHeightAt(257.2, 257.2, 'middle'), 0, 'square car platform supports its walkable corner');
    assert.equal(hub.isWalkable(257.2, 257.2, 'middle'), true, 'capsule can stand near the square platform corner');
    assert.equal(hub.floorHeightAt(256, 256, 'lower'), undefined);
    assert.equal(hub.floorHeightAt(256, 256, 'upper'), undefined);
    assert.equal(hub.floorHeightAt(259, 256, 'lower'), -6, 'lobby apron remains supported outside the shaft');
    for (let d = 38; d >= 0; d -= .05) {
      assert.equal(hub.isWalkable(256, 256-d, 'middle'), true, `real annulus/spoke/lobby/car joint at ${d}`);
      assert.equal(hub.blockedAt(256, 256-d, 0), false);
    }
    assert.equal(hub.group.getObjectByName('weiyang-middle-elevator-threshold')!.visible, true);
    assert.equal(hub.group.getObjectByName('weiyang-lower-elevator-threshold')!.visible, false);
    const left = hub.group.getObjectByName('weiyang-middle-elevator-door-left')!;
    assert.ok(left.position.x < -1.7, 'docked doors render physically open');
    const carWall = hub.group.getObjectByName('weiyang-elevator-car-back-wall')!;
    assert.equal(new Box3().setFromObject(carWall).getSize(new Vector3()).y, 2.3, 'open car gives at least 1.8 m standing headroom');
    assert.equal(hub.boardPassenger({ east: 256, north: 256, height: 0 }), true);
    assert.equal(hub.requestElevatorDeck('lower'), true);
    assert.equal(hub.exitPassenger({ east: 256, north: 256, height: 0 }), false, 'cannot exit through closing doors');
    assert.equal(hub.blockedAt(256, 254.38, 0, .28, 1.8), true, 'closed landing plane blocks a 1.8 m capsule');
    let total = 0;
    let maxStep = 0;
    for (let i = 0; i < 300; i++) {
      const result = hub.advanceElevator(.1);
      if (i === 0) {
        assert.equal(result.snapshot.phase, 'closing');
        assert.ok(left.position.x > -1.8 && left.position.x < -.6, 'door leaf animates smoothly during close');
      }
      const dy = result.passengerDelta.height;
      assert.equal(result.passengerFoot?.east, 256);
      assert.equal(result.passengerFoot?.north, 256);
      assert.equal(result.passengerFoot?.height, result.snapshot.carHeight, 'host receives the passenger platform position each tick');
      total += dy;
      maxStep = Math.max(maxStep, Math.abs(dy));
      if (result.snapshot.phase === 'open' && result.snapshot.deck === 'lower') break;
    }
    assert.equal(hub.elevatorSnapshot().deck, 'lower');
    assert.equal(hub.group.getObjectByName('weiyang-middle-elevator-threshold')!.visible, false);
    assert.equal(hub.group.getObjectByName('weiyang-lower-elevator-threshold')!.visible, true);
    for (let d = 0; d <= 38; d += .05) assert.ok(hub.isWalkable(256, 256-d, 'lower'), `lower landing exit at ${d}`);
    assert.ok(hub.group.getObjectByName('weiyang-lower-elevator-door-left')!.position.x < -1.7, 'destination doors open after docking');
    assert.equal(hub.blockedAt(256, 254.38, -6, .28, 1.8), false, 'fully open docked landing admits the capsule');
    assert.equal(total, -6);
    assert.ok(maxStep <= .375 + 1e-9, 'host-facing delta is bounded despite a long tick');
    assert.ok(Math.abs(left.position.x + .6) < 1e-9, 'old landing door is physically closed while elsewhere');
    assert.equal(hub.floorHeightAt(256, 256, 'lower'), -6, 'platform docks flush at target deck');
    assert.equal(hub.exitPassenger({ east: 256, north: 256, height: -6 }), true);
    assert.equal(hub.boardPassenger({ east: 256, north: 256, height: -6 }), true);
    assert.equal(hub.requestElevatorDeck('upper'), true);
    total = 0;
    for (let i = 0; i < 400; i++) {
      const result = hub.advanceElevator(.1);
      total += result.passengerDelta.height;
      if (result.snapshot.phase === 'open' && result.snapshot.deck === 'upper') break;
    }
    assert.equal(total, 12, 'lower-to-upper ride follows the continuous platform path');
    assert.equal(hub.floorHeightAt(256, 256, 'upper'), 6);
    assert.equal(hub.blockedAt(256, 254.38, -6, .28, 1.8), true, 'closed lower landing remains blocked while car is upstairs');
    assert.equal(hub.blockedAt(256, 256, -6, .28, 1.8), true, 'open shaft center fails closed at the unoccupied lower floor');
    assert.equal(hub.blockedAt(256, 256, 6, .28, 1.8), false, 'boarded passenger remains carried through the shaft');
    assert.equal(hub.blockedAt(256, 254.38, 6, .28, 1.8), false, 'open upper landing admits the capsule');
    assert.equal(hub.exitPassenger({ east: 256, north: 256, height: 6 }), true);
    hub.dispose();
    assert.throws(() => hub.advanceElevator(.1), /disposed/);
    assert.equal(hub.boardPassenger({ east: 256, north: 256, height: -6 }), false);
  } finally {
    hub.dispose();
  }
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
    assert.equal(hub.mountKitAssets(assets as unknown as Parameters<typeof hub.mountKitAssets>[0]), 137);
    assert.equal(hub.mountKitAssets(assets as unknown as Parameters<typeof hub.mountKitAssets>[0]), 0, 'mount is idempotent');
    assert.equal(sourceMaterial.color.getHex(), originalColor, 'source GLTF material remains reusable');
    assert.equal(hub.group.getObjectByName('weiyang-port-captain')?.visible, false, 'licensed doorway frame replaces prototype frame');
    const licensedPort = hub.group.getObjectByName('kenney-open-port-upper-captain');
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
    assert.ok(ring.group.getObjectByName('kenney-open-port-lower-reactor'));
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
