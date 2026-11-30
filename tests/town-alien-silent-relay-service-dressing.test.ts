import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Mesh, MeshStandardMaterial } from 'three';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { createGoalARegionScene, supportAtRegion } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import { blocked } from '../tools/voxel-tavern/town-blockout/alien-world/core/terrain-surfaces';
import { addSilentRelayServiceDressing } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/silent-relay-service-dressing';
import { createSilentRelayStation } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/silent-signal-pois';

test('CA03 relay service-floor visual is grounded, owned, flush and keeps host collision untouched', () => {
  const station = createSilentRelayStation();
  const before = station.collision.map((box) => JSON.stringify(box));
  const stationDescriptor = station.group.userData.assetDescriptor;
  assert.equal(stationDescriptor.assetId, 'goal-a/silent-relay-station');
  assert.equal(stationDescriptor.renderClass, 'S0-container');
  assert.ok(Math.abs(stationDescriptor.bounds.min[0] + 11.76) < .01 && stationDescriptor.bounds.min[2] <= -13.29);
  assert.ok(stationDescriptor.bounds.min[1] >= -.53 && stationDescriptor.bounds.max[0] < 12 && stationDescriptor.bounds.max[2] < 12);
  assert.ok(stationDescriptor.bounds.max[1] > 11 && stationDescriptor.bounds.max[1] < 12);
  assert.equal(stationDescriptor.collisionOwner, 'existing-signal-relay-station');
  const approachTreads = station.collision.filter((box) => box.role === 'support' && box.center[2] <= -12 && box.center[2] >= -14);
  assert.equal(approachTreads.length, 3, 'three measured north-entry treads connect the exterior terrain to the raised deck');
  assert.deepEqual(approachTreads.map((box) => box.center[1]), [-.4, -.16, .08]);
  const controls = station.group.getObjectByName('goal-a:silent-signal:relay-calibration-controls');
  assert.ok(controls);
  assert.equal(controls!.userData.renderClass, 'S2');
  assert.equal(controls!.userData.stateGroup, 'alien-signal-relay/ax07-frequency-state');
  assert.deepEqual(controls!.userData.states, ['idle', 'active', 'success']);
  assert.ok(controls!.userData.bounds.min[0] >= 3.9 && controls!.userData.bounds.max[0] <= 6.1);
  const dressing = addSilentRelayServiceDressing(station.group);
  assert.equal(dressing.parent, station.group);
  assert.equal(dressing.userData.owner, 'goal-a');
  assert.equal(dressing.userData.domainId, 'alien-signal-relay');
  assert.equal(dressing.userData.spaceId, 'relay-station/service-floor');
  assert.equal(dressing.userData.assetId, 'ga-ca03-silent-relay-service-dressing');
  assert.equal(dressing.userData.kind, 'static-visual');
  assert.equal(dressing.userData.collision, false);
  assert.equal(dressing.userData.interaction, false);
  const meshes: Mesh[] = [];
  dressing.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
  assert.equal(meshes.length, 21);
  assert.ok(meshes.every((mesh) => mesh.userData.collision === false && mesh.userData.interaction === false));
  const bounds = new Box3().setFromObject(dressing);
  assert.ok(bounds.min.x >= -2.6 && bounds.max.x <= 2.6);
  assert.ok(bounds.min.z >= -4.2 && bounds.max.z <= 2.6);
  assert.ok(bounds.min.y >= 0.35 && bounds.max.y < 0.39, 'inlays sit flush on the existing station deck');
  assert.deepEqual(station.collision.map((box) => JSON.stringify(box)), before,
    'render dressing does not append, move or replace station support/blocker records');

  const geometryDisposed = new Set<Mesh['geometry']>();
  const materialsDisposed = new Set<MeshStandardMaterial>();
  for (const mesh of meshes) {
    let geometryDisposedEvent = false;
    mesh.geometry.addEventListener('dispose', () => { geometryDisposedEvent = true; });
    geometryDisposed.add(mesh.geometry);
    const material = mesh.material as MeshStandardMaterial;
    materialsDisposed.add(material);
    assert.equal(material.isMeshStandardMaterial, true);
  }
  let disposedGeometries = 0;
  let disposedMaterials = 0;
  for (const geometry of geometryDisposed) geometry.addEventListener('dispose', () => disposedGeometries++);
  for (const material of materialsDisposed) material.addEventListener('dispose', () => disposedMaterials++);
  station.dispose();
  assert.equal(disposedGeometries, geometryDisposed.size, 'station owner releases shared inlay geometry once');
  assert.equal(disposedMaterials, materialsDisposed.size, 'station owner releases owned materials once');
});

test('CA03 service inlay is mounted only in the existing relay POI and scene disposal stays complete', () => {
  const domain = GOAL_A_DOMAINS.find(({ id }) => id === 'alien-signal-relay')!;
  const scene = createGoalARegionScene(domain, 8);
  const relay = scene.root.getObjectByName('goal-a:silent-signal:relay-station');
  assert.ok(relay);
  const dressing = relay!.getObjectByName('goal-a:silent-signal:relay-service-dressing');
  assert.ok(dressing);
  assert.equal(dressing!.userData.kind, 'static-visual');
  scene.dispose();
  assert.equal(scene.root.children.length, 0);
  assert.equal(scene.isDisposed(), true);
});

test('AX07 north entry is walkable through the actual raised deck and open relay door', () => {
  const domain = GOAL_A_DOMAINS.find(({ id }) => id === 'alien-signal-relay')!;
  const scene = createGoalARegionScene(domain, 8);
  try {
    let foot = { east: 376, north: 354, height: scene.sampler.sample(376, 354).height };
    let accepted = 0;
    for (let north = 353.92; north >= 342; north -= .08) {
      const support = supportAtRegion(scene, 376, north, { footHeight: foot.height, maxRise: .82, maxDrop: .82 });
      assert.ok(support, `no authored support at ${north.toFixed(2)}`);
      assert.equal(blocked(scene.colliders, { east: 376, north, height: support!.height }, .32, 1.7, true, .82), false,
        `player capsule must pass at ${north.toFixed(2)}`);
      foot = { east: 376, north, height: support!.height };
      accepted++;
    }
    assert.ok(accepted > 140);
    assert.ok(foot.height > scene.sampler.sample(376, 342).height + .3,
      'route ends on the station deck rather than tunneling under it');
  } finally { scene.dispose(); }
  assert.equal(scene.root.children.length, 0);
});
