import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains, presenceLocalFootToWorld, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';

const sixLandingDomains = [
  'alien-red-landing', 'alien-red-quarry',
  'alien-garden-dome', 'alien-garden-isles',
  'alien-signal-relay', 'alien-signal-observatory',
] as const;

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const value = read(); if (value !== undefined) return value; await delay(10); }
  throw new Error('Timed out waiting for the real Presence transfer result.');
}

function pose(east: number, north: number, height: number, sequence: number) {
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(east * 100), 2);
  bytes.writeUInt16LE(Math.round(north * 100), 4);
  bytes.writeUInt16LE(Math.round(height * 100), 6);
  bytes.writeUInt16LE(sequence, 10);
  return bytes;
}

test('one real Presence candidate commits and returns all six registered 512m domains in local coordinates', async t => {
  // Test-only server injection exercises the actual resolver/commit boundary.
  // Production startPresence still omits this resolver and remains fail-closed.
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: 'weiyang-hub',
    // A single restricted alias activates the unified-domain server contract;
    // the client joins on the canonical hub path and uses no alias capability.
    worldDomainEndpoints: [{ path: '/presence-test-alien', domainId: 'alien-red-landing' }],
    resolveWorldDomainTransfer: request => {
      const entering = request.sourceDomain === 'weiyang-hub' && sixLandingDomains.includes(request.targetDomain as typeof sixLandingDomains[number]);
      const returning = sixLandingDomains.includes(request.sourceDomain as typeof sixLandingDomains[number]) && request.targetDomain === 'weiyang-hub';
      if (!entering && !returning) return { kind: 'rejected', reason: 'locked' } as const;
      const index = entering ? sixLandingDomains.indexOf(request.targetDomain as typeof sixLandingDomains[number]) :
        sixLandingDomains.indexOf(request.sourceDomain as typeof sixLandingDomains[number]);
      const target = defaultPresenceWorldDomains.find(domain => domain.id === request.targetDomain)!;
      const local = entering
        ? { east: 64 + index * 48, north: 96 + index * 32, height: 8 + index }
        : { east: 96 + index * 20, north: 96 + index * 16, height: 3 };
      const world = presenceLocalFootToWorld(target, local);
      assert.ok(world, `test landing must translate from ${request.targetDomain}'s local frame`);
      return { kind: 'accepted', targetDomain: request.targetDomain,
        landing: { ...world, yaw: .25 * index } } as const;
    },
  });
  t.after(() => server.close());

  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => socket.terminate());
  const messages: any[] = [];
  socket.on('message', (data, binary) => { if (!binary) messages.push(JSON.parse(data.toString())); });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name: 'six-domain-test' }));
  await eventually(() => messages.find(message => message.type === 'join' && message.self));
  socket.send(pose(96, 96, 3, 1));

  let revision = 0;
  for (const [index, targetDomain] of sixLandingDomains.entries()) {
    const enterId = `six-domain-enter-${index.toString().padStart(2, '0')}`;
    socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: enterId, targetDomain }));
    const entered = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === enterId));
    assert.equal(entered.kind, 'accepted');
    assert.equal(entered.domain, targetDomain);
    assert.equal(entered.revision, ++revision);
    const landingRegistration = defaultPresenceWorldDomains.find(domain => domain.id === targetDomain)!;
    const localLanding = worldFootToPresenceLocal(landingRegistration, entered.landing);
    assert.ok(localLanding, `${targetDomain} world landing must map back into its 512m local frame`);
    assert.ok(localLanding.east >= 0 && localLanding.east <= 512);
    assert.ok(localLanding.north >= 0 && localLanding.north <= 512);
    assert.ok(localLanding.height >= 0 && localLanding.height <= 512);
    assert.equal(RECORD_BYTES, 12);

    const returnId = `six-domain-return-${index.toString().padStart(2, '0')}`;
    socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: returnId, targetDomain: 'weiyang-hub' }));
    const returned = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === returnId));
    assert.equal(returned.kind, 'accepted');
    assert.equal(returned.domain, 'weiyang-hub');
    assert.equal(returned.revision, ++revision);
    const hub = defaultPresenceWorldDomains.find(domain => domain.id === 'weiyang-hub')!;
    const hubLanding = worldFootToPresenceLocal(hub, returned.landing);
    assert.ok(hubLanding && hubLanding.east >= 0 && hubLanding.east <= 512 && hubLanding.north >= 0 && hubLanding.north <= 512);
  }
  assert.equal(revision, 12);
  assert.equal(server.stats().online, 1);
});

test('two clients can occupy different accepted domains without cross-domain presence snapshots', async t => {
  let travelerId = '';
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, connectionLog() {},
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: 'weiyang-hub',
    worldDomainEndpoints: [{ path: '/presence-test-alien', domainId: 'alien-red-landing' }],
    resolveWorldDomainTransfer: request => {
      if (request.playerId !== travelerId) return { kind: 'rejected', reason: 'locked' } as const;
      if (request.sourceDomain === 'weiyang-hub' && request.targetDomain === 'alien-red-landing') {
        return { kind: 'accepted', targetDomain: request.targetDomain,
          landing: { east: 64, north: 64, height: 8, yaw: 0 } } as const;
      }
      if (request.sourceDomain === 'alien-red-landing' && request.targetDomain === 'weiyang-hub') {
        return { kind: 'accepted', targetDomain: request.targetDomain,
          landing: { east: 96, north: 96, height: 3, yaw: 0 } } as const;
      }
      return { kind: 'rejected', reason: 'locked' } as const;
    },
  });
  t.after(() => server.close());
  type Client = { socket: WebSocket; messages: any[]; snapshots: Buffer[]; id: number };
  const connect = async (name: string): Promise<Client> => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
    t.after(() => socket.terminate());
    const messages: any[] = [], snapshots: Buffer[] = [];
    socket.on('message', (data, binary) => {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      if (binary) snapshots.push(bytes); else messages.push(JSON.parse(bytes.toString()));
    });
    await once(socket, 'open');
    socket.send(JSON.stringify({ type: 'join', name }));
    const joined = await eventually(() => messages.find(message => message.type === 'join' && message.self));
    return { socket, messages, snapshots, id: joined.id };
  };
  const traveler = await connect('traveler-test');
  travelerId = String(traveler.id);
  const townPeer = await connect('town-peer-test');
  traveler.socket.send(pose(80, 80, 3, 1));
  townPeer.socket.send(pose(90, 90, 3, 1));
  const transferId = 'two-domain-transfer-0001';
  traveler.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: transferId,
    targetDomain: 'alien-red-landing' }));
  const accepted = await eventually(() => traveler.messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === transferId));
  assert.equal(accepted.kind, 'accepted');
  await eventually(() => townPeer.messages.find(message => message.type === 'leave' && message.id === traveler.id));

  townPeer.messages.length = 0;
  traveler.socket.send(pose(70, 70, 8, 3));
  const alienFoot = await eventually(() => traveler.messages.find(message => message.type === 'world-domain-foot'));
  assert.equal(alienFoot.domain, 'alien-red-landing');
  assert.equal(alienFoot.revision, 1);
  assert.equal(townPeer.messages.some(message => message.type === 'world-domain-foot'), false,
    'the peer remaining in Weiyang must not receive the other domain pose');

  const returnId = 'two-domain-return-0001';
  traveler.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: returnId, targetDomain: 'weiyang-hub' }));
  const returned = await eventually(() => traveler.messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === returnId));
  assert.equal(returned.kind, 'accepted');
  assert.equal(returned.domain, 'weiyang-hub');
  await eventually(() => townPeer.messages.find(message => message.type === 'join' && message.id === traveler.id));
  assert.equal(server.stats().online, 2);
});
