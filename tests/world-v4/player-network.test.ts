/**
 * A-R04 tests: input->authority port, camera projection, ack reconciliation,
 * Presence WS lifecycle (join/reconnect/error/leave). Uses the REAL protocol
 * encoder/decoder and fake sockets — no second server, no desktop takeover.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity } from 'playcanvas';
import {
  BUTTON, encodeInputs, decodeInputs, encodeSnapshot, type Input, type Snapshot,
} from '../../src/shared/protocol';
import {
  MotionAuthorityPort, applyLook, DEFAULT_MOTION_CONFIG, type MotionTransport,
} from '../../src/client/engine/player/motion-authority';
import {
  PresenceClient, type WebSocketLike,
} from '../../src/client/engine/network/presence-client';
import type { PlayerInputState } from '../../src/client/engine/player/input';

const inputState = (over: Partial<PlayerInputState> = {}): PlayerInputState => ({
  mouse: [0, 0], leftStick: [0, 0], rightStick: [0, 0], jump: 0, active: true, ...over,
});

class RecordingTransport implements MotionTransport {
  readonly batches: Array<{ inputs: Input[]; baseline: number }> = [];
  readonly actions: Array<Record<string, unknown>> = [];
  sendInputs(inputs: Input[], baseline: number): void { this.batches.push({ inputs: [...inputs], baseline }); }
  sendAction(message: Record<string, unknown>): void { this.actions.push(message); }
}

function snapshotWith(players: Snapshot['players'], ack = 0, baseline = 7): Snapshot {
  return { tick: 1, baseline, full: true, players, props: [] };
}
function player(id: number, ack = 0): Snapshot['players'][number] {
  return { id, x: 10, y: 0, z: -20, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: 0, held: 0, stagger: 0, ack };
}

test('R04 protocol round-trip: encoded inputs decode identically (real encoder)', () => {
  const inputs: Input[] = [
    { seq: 1, x: 0.5, z: -0.25, yaw: 1.2, pitch: -0.3, buttons: BUTTON.JUMP | BUTTON.SPRINT },
  ];
  const encoded = encodeInputs(inputs, 7);
  const decoded = decodeInputs(encoded);
  assert.equal(decoded.baseline, 7);
  assert.equal(decoded.inputs.length, 1);
  assert.equal(decoded.inputs[0].buttons, BUTTON.JUMP | BUTTON.SPRINT);
  assert.ok(Math.abs(decoded.inputs[0].x - 0.5) < 1e-4);
});

test('R04 look uses 3.x sensitivity/sign and clamps pitch', () => {
  const r = applyLook(0, 0, 100, 100, DEFAULT_MOTION_CONFIG);
  assert.ok(r.yaw < 0, 'rightward mouse turns yaw negative (3.x)');
  assert.ok(r.pitch > 0, 'downward mouse raises pitch (3.x: pitch += movementY*sens)');
  const clamped = applyLook(0, 0, 0, 10000, DEFAULT_MOTION_CONFIG);
  assert.equal(clamped.pitch, DEFAULT_MOTION_CONFIG.pitchLimit);
  assert.equal(applyLook(0, 0, 0, -10000, DEFAULT_MOTION_CONFIG).pitch, -DEFAULT_MOTION_CONFIG.pitchLimit);
});

test('R04 sample -> Input buttons/seq and flush at flushEvery', () => {
  const t = new RecordingTransport();
  const p = new MotionAuthorityPort(t);
  p.sample(inputState({ jump: 1 }), 0.5, -0.5, false, true, false);
  assert.equal(t.batches.length, 0, 'not flushed until flushEvery');
  const second = p.sample(inputState(), 0, 0, false, false, true);
  assert.equal(second.seq, 2);
  assert.equal(second.buttons, BUTTON.CROUCH);
  assert.equal(t.batches.length, 1, 'second sample hits flushEvery and flushes automatically');
  assert.equal(t.batches[0].inputs.length, 2);
  assert.equal(p.flush(), 0, 'no queued inputs remain after auto-flush');
});

test('R04 ack reconciliation drops acked pending inputs', () => {
  const t = new RecordingTransport();
  const p = new MotionAuthorityPort(t);
  for (let i = 0; i < 4; i++) p.sample(inputState(), 0, 0);
  p.onSnapshot(snapshotWith([player(1, 2)], 2), 1);
  assert.equal(p.state.pending, 2);
  assert.equal(p.state.hasLocal, true);
});

test('R04 camera projects authoritative state (first/third person), no client physics', () => {
  const t = new RecordingTransport();
  const p = new MotionAuthorityPort(t);
  p.onSnapshot(snapshotWith([player(1)]), 1);
  const camera = new Entity('camera');
  p.projectCamera(camera, 'first');
  const pos = { x: camera.getPosition().x, y: camera.getPosition().y, z: camera.getPosition().z };
  assert.ok(Math.abs(pos.x - 10) < 1e-6);
  assert.ok(Math.abs(pos.y - (0 + DEFAULT_MOTION_CONFIG.eyeHeight)) < 1e-6);
  assert.ok(Math.abs(pos.z - -20) < 1e-6);
  p.projectCamera(camera, 'third');
  assert.ok(camera.getPosition().y > pos.y, 'third person is higher');
});

test('R04 action forwarded verbatim (request id added by PresenceClient)', () => {
  const t = new RecordingTransport();
  const p = new MotionAuthorityPort(t);
  p.action({ action: 'door', object: 'gate' });
  assert.equal(t.actions.length, 1);
  assert.equal(t.actions[0].action, 'door');
  assert.equal(t.actions[0].object, 'gate');
});

// ---- Fake WebSocket ----
class FakeSocket implements WebSocketLike {
  readyState = 0;
  binaryType = 'arraybuffer';
  readonly sent: Array<string | ArrayBuffer> = [];
  onmessage: ((data: ArrayBuffer | string) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((err?: unknown) => void) | null = null;
  onopen: (() => void) | null = null;
  open(): void { this.readyState = 1; this.onopen?.(); }
  send(data: ArrayBuffer | string): void { this.sent.push(data); }
  close(): void { this.readyState = 3; this.onclose?.(); }
}

test('R04 PresenceClient joins with visitor identity, decodes real Snapshot, leaves', async () => {
  const sockets: FakeSocket[] = [];
  const seen: Snapshot[] = [];
  const statuses: string[] = [];
  const client = new PresenceClient({
    path: '/ws',
    identity: { code: 'ABCD', name: '访客' },
    onSnapshot: (s) => seen.push(s),
    onStatus: (s) => statuses.push(s),
    socketFactory: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    reconnect: { enabled: false, minMs: 1, maxMs: 2, attempts: 0 },
  });
  client.connect();
  assert.equal(statuses[0], 'connecting');
  sockets[0].open();
  assert.equal(statuses[1], 'connected');
  const join = JSON.parse(sockets[0].sent[0] as string) as Record<string, unknown>;
  assert.equal(join.type, 'join');
  assert.equal(join.code, 'ABCD');
  assert.equal(join.name, '访客');

  const snap = snapshotWith([player(1)]);
  const encoded = encodeSnapshot(snap);
  sockets[0].onmessage?.(encoded);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].players[0].id, 1);

  client.close();
  assert.equal(client.currentStatus, 'closed');
  assert.ok(sockets[0].sent.some((s) => typeof s === 'string' && JSON.parse(s).type === 'leave'));
});

test('R04 PresenceClient reconnect after unexpected close (bounded backoff)', async () => {
  const sockets: FakeSocket[] = [];
  const statuses: string[] = [];
  const client = new PresenceClient({
    path: '/ws', identity: { code: 'X', name: 'v' }, onSnapshot: () => {},
    onStatus: (s) => statuses.push(s),
    socketFactory: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    reconnect: { enabled: true, minMs: 5, maxMs: 10, attempts: 3 },
  });
  client.connect();
  sockets[0].open();
  sockets[0].close(); // unexpected -> reconnect
  assert.equal(statuses.includes('closed'), true);
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(sockets.length >= 2, 'reconnect created a new socket');
  client.close();
});

// Guard: encodeSnapshot must exist with the expected signature (compile-time check).
void encodeSnapshot;
