import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh } from 'three';
import {
  createGoalBWeiyangExpeditionPort,
  goalBExpeditionGateIds,
} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-expedition-port.ts';

test('GB22 mounts three independent south-end expedition gates with a continuous 4 m return throat', () => {
  const port = createGoalBWeiyangExpeditionPort();
  try {
    assert.deepEqual(port.anchor, { east: 256, north: 218, height: 0, yaw: 0 });
    assert.deepEqual(port.gates, ['red-gravel', 'floating-garden', 'silent-signal']);
    assert.deepEqual(port.directory.map(gate => ({ id: gate.id, targets: gate.targets.map(target => target.domainId) })), [
      { id: 'red-gravel', targets: ['alien-red-landing', 'alien-red-quarry'] },
      { id: 'floating-garden', targets: ['alien-garden-dome', 'alien-garden-isles'] },
      { id: 'silent-signal', targets: ['alien-signal-relay', 'alien-signal-observatory'] },
    ]);
    assert.deepEqual(port.directory[0]!.targets[0]!.entry,
      { east: 64, north: 64, yaw: Math.PI / 4, heightSource: 'canonical-support' });
    assert.deepEqual(port.directory[0]!.targets[0]!.return,
      { east: 80, north: 64, yaw: Math.PI / 4, heightSource: 'canonical-support' });
    assert.deepEqual(port.directory[0]!.approach, { east: 251.5, north: 205, height: 0 });
    const selectedControl = port.group.getObjectByName('expedition-target-control-alien-garden-isles')! as Mesh;
    const otherControl = port.group.getObjectByName('expedition-target-control-alien-garden-dome')! as Mesh;
    assert.equal(selectedControl.userData.targetDomainId, 'alien-garden-isles');
    for (const [index, target] of port.directory.flatMap(gate => gate.targets).entries()) {
      const glyph = port.group.getObjectByName(`expedition-target-glyph-${target.domainId}`)! as {
        userData: Record<string, unknown>; children: readonly { name: string }[];
        getObjectByName(name: string): unknown;
      };
      assert.deepEqual(glyph.userData, {
        visualOnly: true, text: false, authority: false, targetDomainId: target.domainId,
      });
      assert.equal(glyph.children.filter(child => child.name.startsWith('route-glyph-bar-')).length, index + 1,
        `${target.domainId} has a distinct nonverbal local star-chart mark`);
      assert.ok(glyph.getObjectByName('route-glyph-recessed-plate'));
    }
    assert.equal(port.selectTargetAt({east:256,north:256,height:0},'alien-garden-isles'),false,'remote selection rejected');
    assert.equal(port.selectTargetAt({east:254,north:210.4,height:6},'alien-garden-isles'),false,'wrong deck rejected');
    assert.equal(port.selectTargetAt({east:254,north:210.4,height:0},'alien-garden-isles'),true);
    assert.ok(port.gates.every(id=>port.getGatePresentation(id)==='locked'),'selection never grants transfer authority');
    assert.equal(port.getSelectedTargetDomain(), 'alien-garden-isles');
    assert.equal((selectedControl.material as import('three').MeshStandardMaterial).color.getHex(), 0x9bcdd9);
    assert.equal((otherControl.material as import('three').MeshStandardMaterial).color.getHex(), 0x202a31);
    assert.equal(port.selectTargetDomain('unknown-domain'), false);
    assert.equal(port.getSelectedTargetDomain(), 'alien-garden-isles', 'unknown IDs cannot overwrite a valid selection');
    port.clearTargetSelection();
    assert.equal(port.getSelectedTargetDomain(), undefined);
    assert.equal((selectedControl.material as import('three').MeshStandardMaterial).color.getHex(), 0x202a31);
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
