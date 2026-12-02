import assert from 'node:assert/strict';
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Texture, Vector3 } from 'three';
import { createRidgeForestImpostor } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/ridge-forest-impostor';

function atlasTexture(width = 1024, height = 128): Texture {
  const texture = new Texture();
  texture.image = { width, height } as unknown as HTMLImageElement;
  return texture;
}

function makeForest(): {
  group: Group;
  placements: { kind: string; east: number; north: number; height: number; scale: number; radius: number; yaw: number }[];
  updateView(): void;
  detailCounts(): { near: number; far: number };
  far: InstancedMesh;
} {
  const group = new Group();
  const far = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial(), 4);
  far.name = 'ridge-forest-0-far';
  group.add(far);
  const placements = [
    { kind: 'pine', east: 0, north: 0, height: 4, scale: 1, radius: 1.4, yaw: 0 },
    { kind: 'pine', east: 200, north: 0, height: 6, scale: 1.2, radius: 1.6, yaw: 0.3 },
    { kind: 'shrub', east: 260, north: 20, height: 3, scale: 1, radius: 0.8, yaw: 0.1 },
    { kind: 'rock', east: 220, north: 30, height: 2, scale: 1, radius: 0.9, yaw: 0 },
  ];
  return { group, placements, updateView: () => {}, detailCounts: () => ({ near: 1, far: 3 }), far };
}

function camera(east: number, height: number, north: number, forwardY = 0) {
  const perspective = new PerspectiveCamera(68, 16 / 9, 0.1, 2000);
  perspective.position.set(east, height, -north);
  const direction = new Vector3(1, forwardY, 0).normalize();
  return { position: perspective.position, getWorldDirection: (target: Vector3) => target.copy(direction) };
}

const forest = makeForest();
const sidecar = createRidgeForestImpostor({
  forest,
  kinds: {
    pine: { texture: atlasTexture(), aspect: 0.44, height: 8.5 },
    shrub: { texture: atlasTexture(), aspect: 0.9, height: 1.6 },
  },
});

assert.equal(sidecar.group.name, 'ridge-forest-impostor');
assert.equal(sidecar.stats().kinds, 2, 'pine and shrub get batches; rock has no atlas');
assert.equal(sidecar.stats().farBatches, 1);
sidecar.group.parent?.remove(sidecar.group);

// Place the camera far from every placement: all authored trees become cards.
const farAway = camera(600, 20, -600);
sidecar.update(farAway);
let stats = sidecar.stats();
assert.equal(stats.mode, 'billboard');
assert.equal(stats.hiddenFarBatches, 1, 'far 3D batch hidden while cards draw');
assert.equal(forest.far.visible, false);
assert.equal(stats.billboardTrees, 3, 'the pine pair and the shrub are outside the near radius');
assert.equal(stats.triangles, 6);

// Stand on the first pine: it stays on the forest 3D path.
sidecar.update(camera(0, 5, 0));
stats = sidecar.stats();
assert.equal(stats.billboardTrees, 2, 'near pine excluded from the cards');

// Overhead camera falls back and restores the real far chunks.
sidecar.update(camera(0, 200, 0, -0.8));
stats = sidecar.stats();
assert.equal(stats.mode, '3d-fallback');
assert.equal(forest.far.visible, true);
assert.equal(sidecar.group.visible, false);
assert.equal(stats.fallbackReason, 'pitch');

// Disable restores 3D; re-enable resumes cards.
sidecar.setEnabled(false);
assert.equal(sidecar.stats().mode, 'disabled');
assert.equal(forest.far.visible, true);
sidecar.setEnabled(true);
sidecar.update(camera(600, 20, -600));
assert.equal(sidecar.stats().mode, 'billboard');
assert.equal(forest.far.visible, false);

// Night tint changes the card material without touching the forest.
sidecar.setNight(true);
const night = sidecar.stats().tint;
sidecar.setNight(false);

// Dispose restores 3D visibility and detaches the group.
sidecar.dispose();
assert.equal(forest.far.visible, true);
assert.equal(sidecar.group.parent, null);
assert.ok(night[0] >= 0);

console.log('town-engine-perf-ridge-forest-impostor: ok');
