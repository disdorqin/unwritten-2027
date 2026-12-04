/**
 * J-A01/J-A04 tests: dynamic state binding + REAL dual-client projection +
 * activity trigger, driven by the FORMAL Presence protocol.
 *
 * R07's demo-Snapshot projection is retired: remote visuals now come from
 * the 12-byte snapshot frames through two FormalPresenceClients wired the
 * way the real server wires them (A's pose -> relay -> B's remote actor).
 * StateBinding values come from server-authored event frames (snowfight
 * phase / bell state); the client never invents state.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity } from 'playcanvas';
import { StateBindingRegistry } from '../../src/client/engine/interaction/state-binding';
import { ActivityRegistry, findInteractable, type AnchorPositions } from '../../src/client/engine/interaction/activities';
import { FormalPresenceClient, type WebSocketLike } from '../../src/client/engine/network/formal-presence';
import { presenceRecordBytes } from '../../tools/voxel-tavern/town-blockout/town-presence-motion';

// --------------------------------------------------------------- fake relay

class FakeSocket implements WebSocketLike {
  readyState = 0;
  bufferedAmount = 0;
  binaryType = 'binary';
  sent: (ArrayBuffer | string)[] = [];
  onmessage: ((event: { data: ArrayBuffer | string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((err?: unknown) => void) | null = null;
  onopen: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: ArrayBuffer | string): void { this.sent.push(data); }
  close(): void { this.readyState = 3; }
  open(): void { this.readyState = 1; this.onopen?.(); }
  deliver(data: ArrayBuffer | string): void { this.onmessage?.({ data }); }
}

const selfJoin = (id: number, name: string): string => JSON.stringify({
  type: 'join', id, name, self: true, epochMs: 1, persistentGuest: true,
  worldDomain: 'town', worldRevision: 0, clientLedGuestMotion: true,
});

/** Two formal clients + the relay the real server performs between them. */
class Relay {
  readonly sockets: FakeSocket[] = [];
  readonly clients: FormalPresenceClient[] = [];
  private nextId = 1;
  private readonly names: string[] = [];
  /** Keep manually-joined peers' ids out of the spawn sequence. */
  reserve(nextId: number): void { this.nextId = Math.max(this.nextId, nextId); }
  spawn(name: string): FormalPresenceClient {
    this.names.push(name);
    const client = new FormalPresenceClient({
      name,
      origin: 'http://127.0.0.1:8090',
      socketFactory: url => {
        const socket = new FakeSocket(url);
        this.sockets.push(socket);
        queueMicrotask(() => {
          socket.open();
          const id = this.nextId++;
          socket.deliver(selfJoin(id, name));
          // Server roster sync: the new peer learns every existing member...
          for (let other = 1; other < id; other++) {
            socket.deliver(JSON.stringify({ type: 'join', id: other, name: this.names[other - 1]! }));
          }
          // ...and every existing member learns the new peer.
          for (const other of this.sockets) {
            if (other !== socket && other.readyState === 1) {
              other.deliver(JSON.stringify({ type: 'join', id, name }));
            }
          }
        });
        return socket;
      },
      fetchImpl: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
      now: () => 1000,
      visibility: () => 'visible',
    });
    this.clients.push(client);
    client.connect();
    return client;
  }
  /** Server snapshot fan-out: everyone receives the roster's latest poses. */
  broadcastPoses(): void {
    const records: [number, number, number, number, number, number][] = [];
    this.clients.forEach((client, i) => {
      const id = i + 1;
      void client;
      // Pull the latest published pose from this client's socket.
      const socket = this.sockets[i]!;
      const lastPose = socket.sent.filter(d => typeof d !== 'string').at(-1) as ArrayBuffer | undefined;
      if (lastPose) {
        const v = new DataView(lastPose);
        records.push([id, v.getUint16(2, true), v.getUint16(4, true), v.getUint16(6, true), v.getUint16(8, true), v.getUint16(10, true)]);
      } else {
        records.push([id, 0, 0, 0, 0, 0]);
      }
    });
    const frame = new ArrayBuffer(1 + records.length * presenceRecordBytes);
    const view = new DataView(frame);
    view.setUint8(0, records.length);
    records.forEach(([id, e, n, h, yaw, seq], r) => {
      const o = 1 + r * presenceRecordBytes;
      view.setUint16(o, id, true); view.setUint16(o + 2, e, true); view.setUint16(o + 4, n, true);
      view.setUint16(o + 6, h, true); view.setUint16(o + 8, yaw, true); view.setUint16(o + 10, seq, true);
    });
    for (const socket of this.sockets) if (socket.readyState === 1) socket.deliver(frame);
  }
  /** Server event fan-out (chat/announce/state frames). */
  fanout(text: string): void {
    for (const socket of this.sockets) if (socket.readyState === 1) socket.deliver(text);
  }
}

async function settle(): Promise<void> { await new Promise(r => setTimeout(r, 10)); }

// -------------------------------------------------------------------- tests

test('J-A02 REAL dual-client: A walks, B observes through the 12B frame', async () => {
  const relay = new Relay();
  const a = relay.spawn('甲');
  const b = relay.spawn('乙');
  await settle();
  assert.equal(a.id, 1);
  assert.equal(b.id, 2);
  // A publishes a moving client-led pose at 10 Hz.
  a.sample(true, 42, 10, 5, 0.5);
  a.update(0.11);
  relay.broadcastPoses();
  // B sees A as a remote actor (never as its own local player).
  const seen = b.remoteActors().find(actor => actor.id === 1);
  assert.ok(seen, 'B must see A');
  assert.equal(seen!.name, '甲');
  assert.equal(seen!.east, 42);
  assert.equal(seen!.north, 10);
  assert.equal(seen!.height, 5);
  // B's own local state is untouched by A's movement (no local re-projection).
  assert.equal(b.remoteActors().find(actor => actor.id === 2), undefined);
  for (const client of relay.clients) client.close();
});

test('J-A02 dynamic event fan-out: chat + roster announce reach roster peers', async () => {
  const chats: string[] = [];
  const announces: string[] = [];
  const relay = new Relay();
  const a = relay.spawn('甲');
  // A second formal client wired like the server does: self join + roster sync.
  const b = new FormalPresenceClient({
    name: '乙',
    origin: 'http://127.0.0.1:8090',
    socketFactory: url => {
      const socket = new FakeSocket(url);
      relay.sockets.push(socket);
      queueMicrotask(() => {
        socket.open();
        socket.deliver(selfJoin(2, '乙'));
        socket.deliver(JSON.stringify({ type: 'join', id: 1, name: '甲' }));
      });
      return socket;
    },
    fetchImpl: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
    now: () => 1000,
    visibility: () => 'visible',
    onAnnounce: t => announces.push(t),
    onChat: c => chats.push(`${c.name}:${c.text}`),
  });
  relay.clients.push(b);
  a.connect();
  b.connect();
  await settle();
  // A third visitor joins: the server announcement reaches B.
  relay.reserve(3);
  const c = relay.spawn('丙');
  void c;
  await settle();
  assert.ok(announces.some(t => t.includes('丙 进镇了')), JSON.stringify(announces));
  // Server-relayed chat from roster peer 甲 reaches B.
  relay.fanout(JSON.stringify({ type: 'chat', id: 1, scope: 'town', text: '你好' }));
  assert.deepEqual(chats, ['甲:你好']);
  for (const client of relay.clients) client.close();
});

test('J-A04 stateBinding: server event scalar drives the bound visual', () => {
  const reg = new StateBindingRegistry();
  const bellGlass = new Entity('bell-glass');
  reg.bind('town:bell-glow', bellGlass);
  // Server-authored event frames (snowfight phase / bell state) are the only
  // state source; the client maps them to scalars, never inventing values.
  const snowfightPhase = { type: 'snowfight', phase: 'battle', scores: [1, 2] };
  const phaseScalar = snowfightPhase.phase === 'battle' ? 1 : 0;
  assert.equal(reg.applyScalar('town:bell-glow', phaseScalar), true);
  assert.equal(reg.get('town:bell-glow')!.scalarValue, 1);
  assert.equal(reg.applyScalar('town:bell-glow', 0), true);
  assert.equal(reg.get('town:bell-glow')!.scalarValue, 0);
  assert.equal(reg.applyScalar('nonexistent', 1), false);
  // Unbinding releases the entity without touching it.
  assert.equal(reg.unbind('town:bell-glow'), true);
});

test('R07 (kept) activity trigger uses real anchors, nearest within radius', () => {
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
