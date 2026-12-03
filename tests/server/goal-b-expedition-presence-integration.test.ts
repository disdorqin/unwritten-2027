import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { goalBExpeditionManifests, goalBAnchorSamplingPoint } from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest.js';
import { createGoalBExpeditionTransferWorldPolicy } from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-transfer-policy.js';
import { createWorldDomainTransferRouter } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const value = read(); if (value !== undefined) return value; await delay(10); }
  throw new Error('Timed out waiting for the Goal-B transfer result on Presence.');
}

function pose(east: number, north: number, height: number, sequence: number) {
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(east * 100), 2);
  bytes.writeUInt16LE(Math.round(north * 100), 4);
  bytes.writeUInt16LE(Math.round(height * 100), 6);
  bytes.writeUInt16LE(sequence, 10);
  return bytes;
}

test('Goal-B expedition adapter enters and returns from all six GA21 rooms through the single Presence commit', async t => {
  const resolve = createWorldDomainTransferRouter({
    domains: defaultPresenceWorldDomains,
    principalForPeer: peerId => peerId ? 'test-principal' : undefined,
    policies: [createGoalBExpeditionTransferWorldPolicy(() => ({
      ready: () => true,
      authorized: principalId => principalId === 'test-principal',
      hubGate: () => ({ east: 12, north: 5, height: 0 }),
      hubLanding: () => ({ east: 256, north: 256, height: 7 }),
      resolvePlanetAnchor: (domainId, anchor) => {const m=goalBExpeditionManifests.find(x=>x.domainId===domainId)!;return {east:anchor.east-m.origin.east,north:anchor.north-m.origin.north,height:20};},
      canStand: () => true,
      prepare: () => true,
    }))],
  });
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: 'weiyang-hub',
    worldDomainEndpoints: [{ path: '/presence-test-alien', domainId: 'alien-red-landing' }],
    resolveWorldDomainTransfer: resolve,
  });
  t.after(() => server.close());

  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => socket.terminate());
  const messages: any[] = [];
  socket.on('message', (data, binary) => { if (!binary) messages.push(JSON.parse(data.toString())); });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name: 'ga21-test' }));
  await eventually(() => messages.find(message => message.type === 'join' && message.self));

  const hubGate = { east: 12, north: 5, height: 0 };
  const hubRegistration=defaultPresenceWorldDomains.find(domain=>domain.id==='weiyang-hub')!;
  const hubLocal=worldFootToPresenceLocal(hubRegistration,hubGate);
  assert.ok(hubLocal,'the gate must fit the hub wire-coordinate frame');
  let revision = 0, acceptedSequence = 1;
  socket.send(pose(hubLocal.east,hubLocal.north,hubLocal.height,acceptedSequence));
  // The production ingress is token-bucket limited to 10 accepted poses/s.
  // Pace this server-level traversal like a real client instead of relying on
  // the two-packet burst and accidentally testing packet drops.
  await delay(120);
  for (const [index, manifest] of goalBExpeditionManifests.entries()) {
    const enterId = `ga21-enter-presence-${index.toString().padStart(2, '0')}`;
    socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: enterId,
      targetDomain: manifest.domainId, landing: { east: 1, north: 1, height: 1 } }));
    const entered = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === enterId));
    assert.equal(entered.kind, 'accepted', `${manifest.domainId}: ${JSON.stringify(entered)}`);
    assert.equal(entered.domain, manifest.domainId);
    assert.equal(entered.revision, ++revision);
    const registration = defaultPresenceWorldDomains.find(domain => domain.id === manifest.domainId)!;
    const localEntry = worldFootToPresenceLocal(registration, entered.landing);
    assert.ok(localEntry);
    assert.deepEqual({ east: localEntry.east, north: localEntry.north }, { east: manifest.entry.east, north: manifest.entry.north });
    assert.ok(localEntry.east >= 0 && localEntry.east <= 512 && localEntry.north >= 0 && localEntry.north <= 512);
    acceptedSequence = (acceptedSequence + 1) & 0xffff; // server assigns transfer landing seq = previous + 1

    const returnId = `ga21-return-presence-${index.toString().padStart(2, '0')}`;
    const registeredReturn = goalBAnchorSamplingPoint(manifest, manifest.return);
    const localReturn = worldFootToPresenceLocal(registration,
      { east: registeredReturn.east, north: registeredReturn.north, height: 20 });
    assert.ok(localReturn, `${manifest.domainId} return anchor must fit its independent 512m frame`);
    socket.send(pose(localReturn.east, localReturn.north, localReturn.height, (acceptedSequence + 1) & 0xffff));
    await delay(120);
    await eventually(() => messages.find(message => message.type === 'world-domain-foot' &&
      message.domain === manifest.domainId && Math.hypot(message.foot.east - registeredReturn.east,
        message.foot.north - registeredReturn.north, message.foot.height - 20) < .02));
    socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: returnId, targetDomain: 'weiyang-hub' }));
    const returned = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === returnId));
    assert.equal(returned.kind, 'accepted', manifest.domainId);
    assert.equal(returned.domain, 'weiyang-hub');
    assert.equal(returned.revision, ++revision);
    assert.deepEqual({ east: returned.landing.east, north: returned.landing.north, height: returned.landing.height },
      { east: 256, north: 256, height: 7 });
    acceptedSequence = (acceptedSequence + 2) & 0xffff; // return pose plus server landing each advance one sequence

    socket.send(pose(hubLocal.east,hubLocal.north,hubLocal.height,(acceptedSequence+1)&0xffff));
    await delay(120);
    await eventually(() => messages.find(message => message.type === 'world-domain-foot' && message.domain === 'weiyang-hub' &&
      Math.hypot(message.foot.east - hubGate.east, message.foot.north - hubGate.north, message.foot.height - hubGate.height) < .02));
    acceptedSequence = (acceptedSequence + 1) & 0xffff;
  }
  assert.equal(revision, 12);
  assert.equal(RECORD_BYTES, 12);
  assert.equal(server.stats().online, 1);
});
