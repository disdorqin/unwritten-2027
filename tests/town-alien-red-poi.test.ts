import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
  createRedGravelLandingStation,
  createRedGravelPowerStation,
  createRedGravelQuarryConveyor,
} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/red-gravel-pois';

test('GA23: landing station is a detailed 36×28m metre-scale model with an open 4m entry', () => {
  const model = createRedGravelLandingStation();
  assert.equal(model.id, 'landing-station');
  assert.deepEqual(model.footprint, { width: 36, depth: 28 });
  assert.equal(model.pivot, 'footprint-center-ground');
  assert.ok(model.group.children.length >= 60);
  assert.ok(model.colliders.length >= 25);
  const names = new Set<string>();
  model.group.traverse((node) => names.add(node.name));
  for (const needed of ['hall-west-wall', 'hall-door-lintel', 'telemetry-mast', 'landing-beacon', 'entry-step-4', 'west-workshop'])
    assert.ok(names.has(needed), `missing ${needed}`);
  assert.ok(new Set(model.group.children.flatMap((node) => {
    const mesh = node as THREE.Mesh;
    return mesh.material instanceof THREE.Material ? [mesh.material] : [];
  })).size >= 5);
  checkFiniteAndWithinFootprint(model);
  model.dispose();
  assert.equal(model.isDisposed(), true);
  model.dispose();
  assert.equal(model.group.children.length, 0);
});

test('GA23: 40×30m quarry power station has industrial silhouette and collision pieces', () => {
  const model = createRedGravelPowerStation();
  assert.equal(model.id, 'quarry-power-station');
  assert.deepEqual(model.footprint, { width: 40, depth: 30 });
  assert.ok(model.group.children.length >= 70);
  assert.ok(model.colliders.length >= 25);
  const names = new Set<string>();
  model.group.traverse((node) => names.add(node.name));
  for (const needed of ['exhaust-flue-west', 'generator-core-0', 'generator-core-1', 'generator-core-2', 'control-console', 'transformer-coil-2'])
    assert.ok(names.has(needed), `missing ${needed}`);
  checkFiniteAndWithinFootprint(model);
  model.dispose();
  model.dispose();
  assert.equal(model.isDisposed(), true);
});

test('GA23: conveyor is a deterministic, finite truss assembly with structural collision data', () => {
  const a = createRedGravelQuarryConveyor(), b = createRedGravelQuarryConveyor();
  assert.equal(a.id, 'quarry-conveyor');
  assert.deepEqual(a.footprint, { width: 24, depth: 8 });
  assert.ok(a.group.children.length >= 35);
  assert.ok(a.colliders.length >= 30);
  assert.deepEqual(a.group.children.map((child) => child.name), b.group.children.map((child) => child.name));
  checkFiniteAndWithinFootprint(a);
  a.dispose(); b.dispose();
});

function checkFiniteAndWithinFootprint(model: ReturnType<typeof createRedGravelLandingStation>): void;
function checkFiniteAndWithinFootprint(model: ReturnType<typeof createRedGravelPowerStation>): void;
function checkFiniteAndWithinFootprint(model: ReturnType<typeof createRedGravelQuarryConveyor>): void;
function checkFiniteAndWithinFootprint(model: {
  group: THREE.Group;
  footprint: { width: number; depth: number };
  nominalHeight: number;
  colliders: readonly { center: THREE.Vector3; halfExtents: THREE.Vector3 }[];
}): void {
  model.group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model.group);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(size.x <= model.footprint.width + 0.1, `x footprint ${size.x}`);
  assert.ok(size.z <= model.footprint.depth + 0.1, `z footprint ${size.z}`);
  assert.ok(size.y <= model.nominalHeight + 0.1, `height ${size.y}`);
  for (const collider of model.colliders) {
    for (const value of [...collider.center.toArray(), ...collider.halfExtents.toArray()])
      assert.ok(Number.isFinite(value));
    assert.ok(collider.halfExtents.x > 0 && collider.halfExtents.y > 0 && collider.halfExtents.z > 0);
    assert.ok(Math.abs(collider.center.x) + collider.halfExtents.x <= model.footprint.width / 2 + 0.2);
    assert.ok(Math.abs(collider.center.z) + collider.halfExtents.z <= model.footprint.depth / 2 + 0.2);
  }
  model.group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      assert.ok(Number.isFinite(positions.getX(i)));
      assert.ok(Number.isFinite(positions.getY(i)));
      assert.ok(Number.isFinite(positions.getZ(i)));
    }
  });
}
