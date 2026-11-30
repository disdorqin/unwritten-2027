import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type BufferGeometry, type Mesh } from 'three';
import { mountSkyCity } from '../tools/voxel-tavern/town-blockout/sky-city';

test('tree court has two continuous supported entries, local collisions and idempotent release', () => {
  const layer = new Group();
  const city = mountSkyCity(layer as never);
  city.show('full');
  const model = city.footModel()!;
  const gates = [Math.PI * 5 / 8, Math.PI * 13 / 8];

  // Both thresholds are presentation paving only; the island remains the
  // owner of support and its central root-well stays open.
  assert.equal(model.floorAt(0, 0), undefined);
  assert.equal(model.step({ x: 0, y: 0, z: 0 }, 0, 0), undefined);
  const entryGroup = model.group.getObjectByName('sky-city-tree-court-entry-thresholds')!;
  const pavers: Mesh[] = [];
  entryGroup.traverse(object => { if ((object as Mesh).isMesh) pavers.push(object as Mesh); });
  assert.equal(pavers.length, 8);

  for (const angle of gates) {
    let foot = { x: Math.cos(angle) * 8, y: 0, z: Math.sin(angle) * 8 };
    assert.equal(model.floorAt(foot.x, foot.z), 0);
    for (let radius = 7.8; radius >= 5.45; radius -= .12) {
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      const next = model.step(foot, x, z);
      assert.ok(next, `entry at ${(angle * 180 / Math.PI).toFixed(1)}° blocked at radius ${radius.toFixed(2)}`);
      foot = next!;
    }
    for (let radius = 5.45; radius <= 7.8; radius += .12) {
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      const next = model.step(foot, x, z);
      assert.ok(next, `exit at ${(angle * 180 / Math.PI).toFixed(1)}° blocked at radius ${radius.toFixed(2)}`);
      foot = next!;
    }
  }

  // The ring, maintenance rail, buttress roots and trunk remain real localized
  // blockers; opening the court did not disable its collision model wholesale.
  assert.equal(model.obstructs(5.75, 0, 0, .28), true);
  const rootAngle = .18;
  const rootRadius = 7.4;
  assert.equal(model.obstructs(Math.cos(rootAngle) * rootRadius, Math.sin(rootAngle) * rootRadius, 0, .28), true);
  assert.equal(model.obstructs(0, 0, 0, .28), true);
  assert.equal(model.obstructs(Math.cos(gates[0]!) * 6.7, Math.sin(gates[0]!) * 6.7, 0, .28), false);

  const rail = model.group.getObjectByName('sky-city-root-vault-rail') as Mesh;
  assert.ok(rail?.isMesh);
  const railGeometry = rail.geometry as BufferGeometry;
  let geometryDisposals = 0;
  railGeometry.addEventListener('dispose', () => { geometryDisposals++; });
  city.dispose();
  city.dispose();
  assert.equal(geometryDisposals, 1);
  assert.equal(layer.children.length, 0);
});

test('GB11 mounts the flower-offering guardian and three fixed sentinel stations as collidable statues', () => {
  const layer = new Group();
  const city = mountSkyCity(layer as never);
  city.show('full');
  const model = city.footModel()!;
  const stations = [
    { id: 'sky-city-guardian-with-nest', point: [10, 8] as const, offersFlower: true },
    { id: 'sky-city-star-terrace-guard-0', point: [-4.5, -24.2] as const, offersFlower: false },
    { id: 'sky-city-star-terrace-guard-1', point: [4.5, -24.2] as const, offersFlower: false },
    { id: 'sky-city-arrival-sentinel', point: [-8, 43.5] as const, offersFlower: false },
  ];
  const before = stations.map(({ id }) => layer.getObjectByName(id)!.position.toArray());
  try {
    for (const station of stations) {
      const statue = layer.getObjectByName(station.id);
      assert.ok(statue, `${station.id} has a mounted model`);
      assert.equal(statue!.visible, true);
      assert.ok(statue!.getObjectByName('sky-city-guardian-stonework'), `${station.id} has the shared stone figure`);
      assert.equal(!!statue!.getObjectByName('sky-city-guardian-flower-hand'), station.offersFlower,
        `${station.id} flower presentation matches the canon station`);
      assert.equal(model.obstructs(station.point[0], station.point[1], 0, .28), true,
        `${station.id} has a matching player collision envelope`);
    }
    assert.equal(stations.filter(({ offersFlower }) => offersFlower).length, 1,
      'only the courtyard-entry main guardian carries the flower');
    city.update(100);
    assert.deepEqual(stations.map(({ id }) => layer.getObjectByName(id)!.position.toArray()), before,
      'empty-city guard statues remain fixed; dream animation belongs to the later authorized presentation');
  } finally {
    city.dispose();
  }
  assert.equal(layer.children.length, 0);
});
