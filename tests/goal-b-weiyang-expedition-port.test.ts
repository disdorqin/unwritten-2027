import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createGoalBWeiyangExpeditionPort,
  goalBExpeditionGateIds,
} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-expedition-port.ts';

test('GB22 mounts three independent south-end expedition gates with a continuous 4 m return throat', () => {
  const port = createGoalBWeiyangExpeditionPort();
  try {
    assert.deepEqual(port.anchor, { east: 256, north: 218, height: 0, yaw: 0 });
    assert.deepEqual(port.gates, ['red-gravel', 'floating-garden', 'silent-signal']);
    assert.ok(port.group.getObjectByName('expedition-return-throat-deck'));
    assert.ok(port.group.getObjectByName('expedition-navigation-console-base'));
    assert.ok(port.group.getObjectByName('expedition-red-gravel-gate-leaf'));
    assert.ok(port.group.getObjectByName('expedition-floating-garden-gate-leaf'));
    assert.ok(port.group.getObjectByName('expedition-silent-signal-gate-leaf'));

    for (let south = 0; south <= 14; south += .25) {
      const point = { east: 256, north: 218 - south };
      assert.equal(port.floorHeightAt(point.east, point.north), 0, `return/boarding floor ${south.toFixed(2)}m`);
      if (south <= 7.75 || (south >= 10 && south <= 13.5)) {
        assert.equal(port.isWalkable(point.east, point.north), true);
      }
    }
    assert.equal(port.isWalkable(256, 218 - 8.9), false, 'navigation console leaves real clearance checks');
    assert.equal(port.blockedAt(256, 218 - 8.9, 0), true, 'console occupies its real capsule volume');
    assert.equal(port.isWalkable(254, 218 - 8.9), true, 'boarding hall allows a real walk-around beside the console');
    assert.equal(port.isWalkable(258, 218 - 8.9), true, 'both sides of the console retain continuous support');
    assert.equal(port.blockedAt(256, 218 - 14.08, 0), true, 'closed gate leaf blocks entry by default');

    for (const [index, id] of goalBExpeditionGateIds.entries()) {
      const gateEast = 256 + (index - 1) * 4.5;
      const gateNorth = 218 - 14.08;
      assert.equal(port.floorHeightAt(gateEast, gateNorth), 0, `${id} has threshold support`);
      assert.equal(port.isWalkable(gateEast, gateNorth), false, `${id} begins closed`);
      port.setGatePresentation(id, 'open');
      assert.equal(port.group.getObjectByName(`expedition-${id}-gate-leaf`)?.visible, false);
      assert.equal(port.blockedAt(gateEast, gateNorth, 0), false, `${id} gate plane opens independently`);
      assert.equal(port.isWalkable(gateEast, gateNorth), true, `${id} approach becomes walkable`);
    }
  } finally {
    port.dispose();
    port.dispose();
  }
  assert.equal(port.group.parent, null);
  assert.equal(port.floorHeightAt(256, 218), undefined);
  assert.throws(() => port.setGatePresentation('red-gravel', 'open'), /disposed/);
});

test('GB22 rejects a non-finite anchor rather than publishing a misplaced gate port', () => {
  assert.throws(() => createGoalBWeiyangExpeditionPort({ east: Number.NaN }), /finite/);
});
