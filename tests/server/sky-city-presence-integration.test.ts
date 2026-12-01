import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { starportAssemblyParts, type StarportAssemblyState } from '../../src/shared/starport-assembly.js';
import { skyTransferEndpoints, type SkyTransferHost, type SkyTransferRecord } from '../../src/shared/sky-city-transfer.js';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { createSkyCityTransferWorldPolicyFromHostFactory } from '../../tools/voxel-tavern/town-blockout/sky-city-transfer-policy.js';
import { createWorldDomainTransferRouter } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const value = read(); if (value !== undefined) return value; await delay(10); }
  throw new Error('Timed out waiting for the sky transfer on the real Presence socket.');
}

function frame(world: { east: number; north: number; height: number }) {
  const summit = defaultPresenceWorldDomains.find(domain => domain.id === 'summit')!;
  const local = worldFootToPresenceLocal(summit, world);
  assert.ok(local, 'summit world foot must fit its registered legacy local frame');
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(local.east * 100), 2);
  bytes.writeUInt16LE(Math.round(local.north * 100), 4);
  bytes.writeUInt16LE(Math.round(local.height * 100), 6);
  bytes.writeUInt16LE(1, 10);
  return bytes;
}

test('the existing sky authority is bridged through the real single Presence server and returns atomically', async t => {
  let state: SkyTransferRecord = { revision: 0, domain: 'summit' };
  let foot = { ...skyTransferEndpoints.summit, north: skyTransferEndpoints.summit.north - 1 };
  let commits = 0;
  const assembly: StarportAssemblyState = { revision: 1, carried: [], installed: [...starportAssemblyParts], ignited: true };
  const host: SkyTransferHost = {
    read: () => state,
    pose: (_player, domain) => state.domain === domain ? { ...foot } : undefined,
    assembly: () => assembly,
    ignition: () => ({ keyOne: true, layersOverlap: true }),
    ready: () => true,
    landing: domain => domain === 'sky' ? { ...skyTransferEndpoints.sky } : { ...skyTransferEndpoints.summit },
    canStand: () => true,
    commit: (_player, revision, next, landing, guard) => {
      if (state.revision !== revision || !guard()) return false;
      commits++;
      state = { ...next };
      foot = { ...landing };
      return true;
    },
  };
  // This local fixture injects a server-side principal binding and real
  // sky-city authority. Production startPresence has no such binding and
  // continues to reject unauthenticated transfers by default.
  const resolve = createWorldDomainTransferRouter({
    domains: defaultPresenceWorldDomains,
    principalForPeer: peerId => peerId ? 'test-principal' : undefined,
    policies: [createSkyCityTransferWorldPolicyFromHostFactory(() => host)],
  });
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: 'summit',
    worldDomainEndpoints: [{ path: '/presence-test-sky', domainId: 'sky' }],
    resolveWorldDomainTransfer: resolve,
  });
  t.after(() => server.close());

  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => socket.terminate());
  const messages: any[] = [];
  socket.on('message', (data, binary) => { if (!binary) messages.push(JSON.parse(data.toString())); });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name: 'sky-server-integration' }));
  await eventually(() => messages.find(message => message.type === 'join' && message.self));
  socket.send(frame(foot));

  const enterId = 'sky-enter-server-0001';
  socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: enterId,
    targetDomain: 'sky', landing: { east: 1, north: 1, height: 1 } }));
  const entered = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === enterId));
  assert.equal(entered.kind, 'accepted');
  assert.equal(entered.domain, 'sky');
  assert.deepEqual(entered.landing, { ...skyTransferEndpoints.sky, yaw: 0 });
  assert.equal(entered.revision, 1);
  assert.equal(state.domain, 'sky');
  assert.equal(commits, 1);

  socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: enterId,
    targetDomain: 'sky', landing: { east: 5, north: 5, height: 5 } }));
  const replay = await eventually(() => messages.filter(message => message.type === 'world-domain-transfer-result' && message.requestId === enterId)[1]);
  assert.deepEqual(replay, entered);
  assert.equal(commits, 1, 'retry must not trigger a second sky ignition/commit');

  const returnId = 'sky-return-server-0001';
  socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: returnId, targetDomain: 'summit' }));
  const returned = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === returnId));
  assert.equal(returned.kind, 'accepted');
  assert.equal(returned.domain, 'summit');
  assert.equal(returned.revision, 2);
  assert.deepEqual(returned.landing, { ...skyTransferEndpoints.summit, yaw: 0 });
  assert.equal(state.domain, 'summit');
  assert.equal(commits, 2);
  assert.equal(RECORD_BYTES, 12);
});
