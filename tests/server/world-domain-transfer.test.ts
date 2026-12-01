import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { readRecord, RECORD_BYTES } from '../../src/presence/protocol.js';

type WireClient = { socket: WebSocket; texts: any[]; snapshots: Buffer[]; id: number };
const worldDomains = [
  { id: 'town', width: 640, depth: 655.35, height: 655.35 },
  { id: 'alien-red-landing', width: 512, depth: 512, height: 512 },
] as const;

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const found = read();
    if (found !== undefined) return found;
    await delay(10);
  }
  throw new Error('Timed out waiting for presence transfer response.');
}

async function join(port: number, name: string, cleanup: (socket: WebSocket) => void): Promise<WireClient> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/presence`);
  cleanup(socket);
  const texts: any[] = [], snapshots: Buffer[] = [];
  socket.on('message', (data, binary) => {
    const frame = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (binary) snapshots.push(frame);
    else texts.push(JSON.parse(frame.toString()));
  });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name }));
  const id = await eventually(() => texts.find(message => message.type === 'join' && message.self)?.id);
  return { socket, texts, snapshots, id };
}

function pose(east: number, north: number, height: number, seq: number) {
  const frame = Buffer.alloc(RECORD_BYTES);
  frame.writeUInt16LE(Math.round(east * 100), 2);
  frame.writeUInt16LE(Math.round(north * 100), 4);
  frame.writeUInt16LE(Math.round(height * 100), 6);
  frame.writeUInt16LE(seq, 10);
  return frame;
}

function snapshotHas(client: WireClient, id: number) {
  return client.snapshots.some(snapshot => {
    if (snapshot.length !== snapshot[0]! * RECORD_BYTES + 1) return false;
    for (let i = 0; i < snapshot[0]!; i++) {
      if (readRecord(snapshot.subarray(1 + i * RECORD_BYTES, 1 + (i + 1) * RECORD_BYTES))?.id === id) return true;
    }
    return false;
  });
}

test('world transfer stays locked without a server authority even when the client proposes a landing', async t => {
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains, connectionLog() {} });
  t.after(() => server.close());
  const client = await join(server.address().port, '未授权请求', socket => t.after(() => socket.terminate()));
  client.socket.send(pose(12, 12, 0, 1));
  client.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'locked-transfer-0001', targetDomain: 'alien-red-landing',
    landing: { east: 64, north: 64, height: 3 } }));
  const result = await eventually(() => client.texts.find(message => message.type === 'world-domain-transfer-result'));
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'locked');
  assert.equal(server.stats().online, 1);
});

test('registered host acceptance commits once on the real server and isolates old-domain snapshots', { timeout: 8_000 }, async t => {
  let calls = 0;
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains, connectionLog() {},
    resolveWorldDomainTransfer: request => {
      calls++;
      if (request.sourceDomain !== 'town' || request.targetDomain !== 'alien-red-landing' ||
          Math.hypot(request.acceptedPose.east - 12, request.acceptedPose.north - 12) > 0.1) {
        return { kind: 'rejected', reason: 'out-of-reach' } as const;
      }
      return { kind: 'accepted', targetDomain: 'alien-red-landing',
        landing: { east: 64, north: 64, height: 3, yaw: Math.PI / 4 } } as const;
    },
  });
  t.after(() => server.close());
  const cleanup = (socket: WebSocket) => t.after(() => socket.terminate());
  const traveler = await join(server.address().port, '远征者', cleanup);
  const townPeer = await join(server.address().port, '镇民', cleanup);
  traveler.socket.send(pose(12, 12, 0, 1));
  traveler.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'transfer-atomic-0001', targetDomain: 'alien-red-landing',
    // These untrusted fields must be ignored; the server host chooses the landing.
    landing: { east: 1, north: 1, height: 0 } }));
  const accepted = await eventually(() => traveler.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'transfer-atomic-0001'));
  assert.equal(accepted.kind, 'accepted');
  assert.deepEqual(accepted.landing, { east: 64, north: 64, height: 3, yaw: Math.PI / 4 });
  assert.equal(accepted.revision, 1);
  await eventually(() => townPeer.texts.some(message => message.type === 'leave' && message.id === traveler.id) || undefined);
  assert.equal(snapshotHas(townPeer, traveler.id), false);

  traveler.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'transfer-atomic-0001', targetDomain: 'alien-red-landing' }));
  const replayed = await eventually(() => traveler.texts.filter(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'transfer-atomic-0001')[1]);
  assert.deepEqual(replayed, accepted);
  assert.equal(calls, 1);
  assert.equal(server.stats().online, 2);
});

test('registry rejects domains that cannot fit the existing unsigned-centimetre frame', async () => {
  await assert.rejects(createPresenceServer({ worldDomains: [
    { id: 'town', width: 640, depth: 800, height: 900 },
  ] }), /Invalid or duplicate v1 presence domain/);
});

test('failed server-side landing validation rolls back prepared destination without moving the peer', async t => {
  let rolledBack = 0;
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains, connectionLog() {},
    resolveWorldDomainTransfer: () => ({ kind: 'accepted', targetDomain: 'alien-red-landing',
      landing: { east: 900, north: 64, height: 3, yaw: 0 }, rollback: () => { rolledBack++; } }),
  });
  t.after(() => server.close());
  const client = await join(server.address().port, '回滚验证', socket => t.after(() => socket.terminate()));
  client.socket.send(pose(12, 12, 0, 1));
  client.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'transfer-rollback-0001', targetDomain: 'alien-red-landing' }));
  const result = await eventually(() => client.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'transfer-rollback-0001'));
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'unsafe-landing');
  assert.equal(rolledBack, 1);
  assert.equal(server.stats().online, 1);
});
