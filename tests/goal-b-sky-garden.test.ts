import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type BufferGeometry, type Mesh } from 'three';
import { mountSkyCity } from '../tools/voxel-tavern/town-blockout/sky-city';

test('tree court has two continuous supported entries, local collisions and idempotent release', () => {
  const layer = new Group();
  const city = mountSkyCity(layer);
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
