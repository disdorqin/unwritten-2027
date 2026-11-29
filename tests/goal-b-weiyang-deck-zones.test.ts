import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { createGoalBWeiyangDeckZones } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-deck-zones.ts';

function objectNamed(root: Object3D, name: string) {
  let result: Object3D | undefined;
  root.traverse(object => { if (object.name === name) result = object; });
  return result;
}

function mapLocal(anchor: { east: number; north: number; height: number; yaw: number }, x: number, z: number) {
  return {
    east: anchor.east + x * Math.cos(anchor.yaw) + z * Math.sin(anchor.yaw),
    north: anchor.north + x * Math.sin(anchor.yaw) - z * Math.cos(anchor.yaw),
    height: anchor.height,
  };
}

test('GB21 upper-west observatory and lower west/east rooms use fixed radial ring anchors', () => {
  const zones = createGoalBWeiyangDeckZones();
  try {
    assert.deepEqual(zones.anchors.map(({ id, deck }) => ({ id, deck })), [
      { id: 'upper-west-observatory', deck: 'upper' },
      { id: 'lower-west-cargo', deck: 'lower' },
      { id: 'lower-east-maintenance', deck: 'lower' },
    ]);
    const [observation, cargo, maintenance] = zones.anchors;
    assert.ok(Math.abs(observation!.east - 216) < 1e-9);
    assert.equal(observation!.north, 256);
    assert.equal(observation!.height, 6);
    assert.equal(observation!.yaw, -Math.PI / 2, 'west connector faces outward along west radial passage');
    assert.ok(Math.abs(cargo!.east - 216) < 1e-9);
    assert.equal(cargo!.height, -6);
    assert.equal(cargo!.yaw, -Math.PI / 2);
    assert.ok(Math.abs(maintenance!.east - 296) < 1e-9);
    assert.equal(maintenance!.north, 256);
    assert.equal(maintenance!.height, -6);
    assert.equal(maintenance!.yaw, Math.PI / 2, 'east connector faces outward along east radial passage');
  } finally {
    zones.dispose();
  }
});

test('each radial connector overlaps the annular floor and reaches its room through a 2.2 m door', () => {
  const zones = createGoalBWeiyangDeckZones();
  try {
    assert.deepEqual(zones.dimensions, {
      connectorWidth: 4, connectorLength: 8.8, roomWidth: 8, roomDepth: 8,
      roomHeight: 3.6, doorWidth: 2.2, doorHeight: 2.4, ringOverlap: 2.8,
    });
    assert.equal(zones.anchors.length, 3);
    for (const anchor of zones.anchors) {
      const root = `weiyang-zone-${anchor.id}`;
      assert.ok(objectNamed(zones.group, root));
      assert.ok(objectNamed(zones.group, `${root}-radial-connector-floor`));
      assert.ok(objectNamed(zones.group, `${root}-radial-connector-ceiling`));
      assert.ok(objectNamed(zones.group, `${root}-room-floor`));
      assert.ok(objectNamed(zones.group, `${root}-room-ceiling`));
      assert.ok(objectNamed(zones.group, `${root}-room-door-header`));
      assert.ok(objectNamed(zones.group, fixtureName(anchor.id)));

      // Start 0.2 m inside the ring overlap and walk outward through the radial
      // corridor, through its true door opening, and into the interior.
      for (let step = 0; step <= 64; step++) {
        const localZ = -2.5 + step * .25;
        const point = mapLocal(anchor, 0, localZ);
        assert.equal(zones.floorHeightAt(point.east, point.north, anchor.deck), anchor.height,
          `${anchor.id} support at local z=${localZ}`);
        assert.equal(zones.isWalkable(point.east, point.north, anchor.deck), true,
          `${anchor.id} clear path at local z=${localZ}`);
        assert.equal(zones.blockedAt(point.east, point.north, point.height, anchor.deck), false,
          `${anchor.id} 1.8 m capsule clearance at local z=${localZ}`);
      }
      const side = mapLocal(anchor, 1.65, 2);
      assert.equal(zones.isWalkable(side.east, side.north, anchor.deck), true, `${anchor.id} 4 m corridor clear width`);
      const blockedSide = mapLocal(anchor, 1.9, 2);
      assert.equal(zones.blockedAt(blockedSide.east, blockedSide.north, blockedSide.height, anchor.deck), true,
        `${anchor.id} corridor bulkhead blocks capsule overlap`);
    }
  } finally {
    zones.dispose();
  }
});

test('observatory telescope mount details remain attached to the actual tube in room-local coordinates', () => {
  const zones = createGoalBWeiyangDeckZones();
  try {
    const prefix = 'weiyang-zone-upper-west-observatory-fixture-';
    const tube = objectNamed(zones.group, prefix + 'telescope-tube')!;
    const mount = objectNamed(zones.group, prefix + 'telescope-mount-details')!;
    assert.ok(tube && mount);
    assert.equal(mount.parent, tube.parent);
    assert.deepEqual(mount.position.toArray(), tube.position.toArray());
    assert.equal(mount.userData.collisionAuthority, false);
    for (const name of ['observatory-telescope-altitude-bearing-port',
      'observatory-telescope-altitude-bearing-starboard', 'observatory-telescope-tube-collar-objective',
      'observatory-telescope-tube-collar-eyepiece', 'observatory-telescope-finder-scope',
      'observatory-telescope-focus-wheel']) {
      assert.ok(mount.getObjectByName(name), name);
    }
  } finally { zones.dispose(); }
});

test('fixed coordinates adapt only through supplied ring center, radius and deck heights; disposal is idempotent', () => {
  const zones = createGoalBWeiyangDeckZones({
    center: { east: 700, north: 900 }, outerRadius: 43,
    deckHeights: { lower: -7, middle: 0, upper: 7 },
  });
  const observation = zones.anchors[0]!;
  const cargo = zones.anchors[1]!;
  const maintenance = zones.anchors[2]!;
  assert.deepEqual({ east: observation.east, north: observation.north, height: observation.height },
    { east: 657, north: 900, height: 7 });
  assert.deepEqual({ east: cargo.east, north: cargo.north, height: cargo.height },
    { east: 657, north: 900, height: -7 });
  assert.deepEqual({ east: maintenance.east, north: maintenance.north, height: maintenance.height },
    { east: 743, north: 900, height: -7 });
  const sceneParent = zones.group.parent;
  assert.equal(sceneParent, null);
  zones.dispose();
  zones.dispose();
  assert.equal(zones.group.parent, null);
  assert.equal(zones.group.children.length, 0);
  assert.equal(zones.isWalkable(observation.east, observation.north, observation.deck), false);
});

function fixtureName(id: string) {
  const byId: Record<string, string> = {
    'upper-west-observatory': 'weiyang-zone-upper-west-observatory-fixture-star-chart-table',
    'lower-west-cargo': 'weiyang-zone-lower-west-cargo-fixture-stacked-cargo-crate',
    'lower-east-maintenance': 'weiyang-zone-lower-east-maintenance-fixture-maintenance-service-bench',
  };
  return byId[id]!;
}
