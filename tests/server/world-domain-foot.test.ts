import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const result = read(); if (result !== undefined) return result; await delay(10); }
  throw new Error('Timed out waiting for the server accepted-foot frame.');
}

function pose(east: number, north: number, height: number, sequence: number, yaw = 0) {
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(east * 100), 2);
  bytes.writeUInt16LE(Math.round(north * 100), 4);
  bytes.writeUInt16LE(Math.round(height * 100), 6);
  bytes.writeUInt16LE(Math.round(yaw * 65_536 / (Math.PI * 2)), 8);
  bytes.writeUInt16LE(sequence, 10);
  return bytes;
}

test('unified presence echoes server-normalized feet after accepted transfers without changing the 12-byte pose frame', async t => {
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: [
      { id: 'weiyang-hub', width: 512, depth: 512, height: 512 },
      { id: 'alien-red-landing', width: 512, depth: 512, height: 512,
        origin: { east: 1024, north: -512, height: 256 } },
    ],
    defaultWorldDomain: 'weiyang-hub',
    worldDomainEndpoints: [{ path: '/presence-alien', domainId: 'alien-red-landing' }],
    resolveWorldDomainTransfer: async request => request.targetDomain === 'alien-red-landing'
      ? { kind: 'accepted', targetDomain: request.targetDomain,
        landing: { east: 1088, north: -400, height: 260, yaw: .25 } }
      : { kind: 'rejected', reason: 'locked' },
  });
  t.after(() => server.close());

  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => socket.terminate());
  const messages: any[] = [];
  socket.on('message', (data, binary) => { if (!binary) messages.push(JSON.parse(data.toString())); });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name: 'accepted-foot-test' }));
  await eventually(() => messages.find(message => message.type === 'join' && message.self));
  socket.send(pose(12, 13, 0, 1));
  socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: 'accepted-foot-0001', targetDomain: 'alien-red-landing' }));
  const transfer = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result'));
  assert.equal(transfer.kind, 'accepted');
  assert.equal(transfer.revision, 1);

  // Transfer advances the accepted sequence to 2; sequence 3 is the next
  // legal pose, keeping the old fixed 12-byte protocol unchanged.
  socket.send(pose(72, 83, 4, 3, .5));
  const foot = await eventually(() => messages.find(message => message.type === 'world-domain-foot'));
  assert.deepEqual(foot, { type: 'world-domain-foot', domain: 'alien-red-landing', revision: 1, version: 3,
    foot: { east: 1096, north: -429, height: 260, yaw: Math.round(.5 * 65_536 / (Math.PI * 2)) * Math.PI * 2 / 65_536 } });
  assert.equal(RECORD_BYTES, 12);
});
