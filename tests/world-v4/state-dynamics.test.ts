/**
 * A-R07 tests: dynamic state binding + dual-client Presence projection +
 * activity trigger. All values come from authoritative snapshots; the client
 * never invents state. Uses real protocol encode/decode.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity } from 'playcanvas';
import { encodeSnapshot, decodeSnapshot, type Snapshot, type PropState } from '../../src/shared/protocol';
import { StateBindingRegistry } from '../../src/client/engine/interaction/state-binding';
import { ActivityRegistry, findInteractable, type AnchorPositions } from '../../src/client/engine/interaction/activities';
import { PresenceVisualBridge } from '../../src/client/engine/network/presence-bridge';

function prop(id: number, x: number, y: number, z: number): PropState {
  return { id, x, y, z, qx: 0, qy: 0, qz: 0, qw: 1, owner: 0 };
}
function player(id: number, x: number, z: number) {
  return { id, x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: 0, held: 0, stagger: 0, ack: 0 };
}

test('R07 stateBinding: authoritative prop drives visual transform (real snapshot)', () => {
  const snap: Snapshot = { tick: 12, baseline: 1, full: true, players: [], props: [prop(7, 1, 2, 3)] };
  const decoded = decodeSnapshot(encodeSnapshot(snap));
  const reg = new StateBindingRegistry();
  const door = new Entity('door');
  reg.bind('prop:7', door);
  const applied = reg.apply(decoded);
  assert.equal(applied, 1);
  const p = door.getPosition();
  assert.ok(Math.abs(p.x - 1) < 1e-6 && Math.abs(p.y - 2) < 1e-6 && Math.abs(p.z - 3) < 1e-6);
  assert.equal(reg.get('prop:7')!.lastApplied, 12);
});

test('R07 stateBinding: custom resolve key (manifest-style binding) + scalar activity', () => {
  const snap: Snapshot = { tick: 5, baseline: 1, full: true, players: [], props: [prop(9, 4, 5, 6)] };
  const reg = new StateBindingRegistry();
  const visual = new Entity('rotatingDisplay');
  reg.bind('presence:mirror-lake:rotatingDisplay', visual);
  const applied = reg.apply(snap, (p) => p.id === 9 ? 'presence:mirror-lake:rotatingDisplay' : undefined);
  assert.equal(applied, 1);
  assert.ok(Math.abs(visual.getPosition().x - 4) < 1e-6);
  assert.equal(reg.applyScalar('presence:mirror-lake:rotatingDisplay', 0.8), true);
  assert.equal(reg.get('presence:mirror-lake:rotatingDisplay')!.scalarValue, 0.8);
  assert.equal(reg.applyScalar('presence:mirror-lake:rotatingDisplay', 0.1), true);
  assert.equal(reg.get('presence:mirror-lake:rotatingDisplay')!.scalarValue, 0.1);
  assert.equal(reg.applyScalar('nonexistent', 1), false);
});

test('R07 dual-client Presence projection: 2 remote players, stale snapshot ignored', () => {
  const created: Entity[] = [];
  const bridge = new PresenceVisualBridge((p) => {
    const e = new Entity(`remote:${p.id}`);
    created.push(e);
    return e;
  });
  const s1: Snapshot = { tick: 10, baseline: 1, full: true, players: [player(1, 10, 20), player(2, -5, 8)], props: [] };
  bridge.apply(s1);
  assert.equal(bridge.remoteCount, 2);
  assert.equal(created.length, 2);
  assert.equal(bridge.tick, 10);
  const p0 = created[0].getPosition();
  assert.ok(Math.abs(p0.x - 10) < 1e-6 && Math.abs(p0.z - 20) < 1e-6);
  // Stale tick must not roll visuals back.
  bridge.apply({ ...s1, tick: 9, players: [player(1, 999, 999)] });
  assert.equal(bridge.tick, 10);
  assert.ok(Math.abs(created[0].getPosition().x - 10) < 1e-6);
  // Player 2 leaves snapshot -> its visual is destroyed.
  bridge.apply({ tick: 11, baseline: 1, full: true, players: [player(1, 12, 22)], props: [] });
  assert.equal(bridge.remoteCount, 1);
});

test('R07 activity trigger uses real anchors, nearest within radius', () => {
  const reg = new ActivityRegistry();
  reg.register({ semanticId: 'door.front', actionId: 'door', radius: 2 });
  reg.register({ semanticId: 'bell', actionId: 'bell', radius: 3 });
  const anchors: AnchorPositions = new Map([
    ['door.front', [10, 0, 0]],
    ['bell', [12, 0, 0]],
  ]);
  const ev = findInteractable(reg, anchors, 11.5, 0, 0);
  assert.ok(ev);
  assert.equal(ev!.semanticId, 'bell'); // |12-11.5|=0.5 < |10-11.5|=1.5
  const far = findInteractable(reg, anchors, 100, 0, 0);
  assert.equal(far, null);
});
