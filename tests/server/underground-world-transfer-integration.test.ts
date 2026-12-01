import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';
import { createUndergroundWorldTransferPolicy, undergroundTransferConnections } from '../../tools/voxel-tavern/town-blockout/underground-world-transfer-policy.js';
import { createWorldDomainTransferRouter } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const value = read(); if (value !== undefined) return value; await delay(10); }
  throw new Error('Timed out waiting for underground transfer on the real Presence socket.');
}

function pose(domainId: string, world: { east: number; north: number; height: number }) {
  const domain = defaultPresenceWorldDomains.find(entry => entry.id === domainId)!;
  const local = worldFootToPresenceLocal(domain, world);
  assert.ok(local, `${domainId} source foot must fit its registered local frame`);
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(local.east * 100), 2);
  bytes.writeUInt16LE(Math.round(local.north * 100), 4);
  bytes.writeUInt16LE(Math.round(local.height * 100), 6);
  bytes.writeUInt16LE(1, 10);
  return bytes;
}

test('A underground adapter commits only through the real Presence server callback and remains test-identity scoped', async t => {
  const lift = undergroundTransferConnections.find(link => link.id === 'mine1-to-mine2-lift')!;
  let authorizationChecks = 0;
  const policy = createUndergroundWorldTransferPolicy({
    authorize: (principal, link, request) => {
      authorizationChecks++;
      assert.equal(principal, 'fixture-account');
      assert.equal(link.id, lift.id);
      assert.equal(request.targetDomain, lift.toDomain);
      return { accepted: true };
    },
    supports: (domainId, foot) => {
      const domain = defaultPresenceWorldDomains.find(entry => entry.id === domainId);
      return !!domain && !!worldFootToPresenceLocal(domain, foot);
    },
  });
  const resolve = createWorldDomainTransferRouter({
    domains: defaultPresenceWorldDomains,
    // Deliberately injected for this isolated real-server contract test only.
    principalForPeer: peerId => peerId ? 'fixture-account' : undefined,
    policies: [policy],
  });
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: lift.fromDomain,
    resolveWorldDomainTransfer: resolve,
  });
  t.after(() => server.close());

  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => socket.terminate());
  const messages: any[] = [];
  socket.on('message', (data, binary) => { if (!binary) messages.push(JSON.parse(data.toString())); });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name: 'underground-policy-test' }));
  await eventually(() => messages.find(message => message.type === 'join' && message.self));
  socket.send(pose(lift.fromDomain, lift.departure));

  const requestId = 'underground-real-server-0001';
  const request = { type: 'event', kind: 'world-domain-transfer', requestId, targetDomain: lift.toDomain };
  socket.send(JSON.stringify(request));
  const accepted = await eventually(() => messages.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === requestId));
  assert.equal(accepted.kind, 'accepted');
  assert.equal(accepted.domain, lift.toDomain);
  assert.equal(accepted.revision, 1);
  assert.deepEqual(accepted.landing, { ...lift.landing, yaw: lift.yaw });
  assert.equal(authorizationChecks, 1);

  socket.send(JSON.stringify(request));
  const replay = await eventually(() => messages.filter(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === requestId)[1]);
  assert.deepEqual(replay, accepted);
  assert.equal(authorizationChecks, 1, 'replaying the same requestId cannot consume the gameplay receipt twice');
  assert.equal(RECORD_BYTES, 12, 'the legacy pose protocol remains unchanged');
});
