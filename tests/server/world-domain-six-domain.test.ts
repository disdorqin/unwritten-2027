import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains } from '../../src/presence/world-domain-registry.js';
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
      return { kind: 'accepted', targetDomain: request.targetDomain, landing: entering
        ? { east: 64 + index * 48, north: 96 + index * 32, height: 8 + index, yaw: .25 * index }
        : { east: 96 + index * 20, north: 96 + index * 16, height: 3, yaw: 0 } } as const;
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
    assert.ok(entered.landing.east >= 0 && entered.landing.east <= 512);
    assert.ok(entered.landing.north >= 0 && entered.landing.north <= 512);
    assert.ok(entered.landing.height >= 0 && entered.landing.height <= 512);
    assert.equal(RECORD_BYTES, 12);

    const returnId = `six-domain-return-${index.toString().padStart(2, '0')}`;
    socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId: returnId, targetDomain: 'weiyang-hub' }));
    const returned = await eventually(() => messages.find(message => message.type === 'world-domain-transfer-result' && message.requestId === returnId));
    assert.equal(returned.kind, 'accepted');
    assert.equal(returned.domain, 'weiyang-hub');
    assert.equal(returned.revision, ++revision);
    assert.ok(returned.landing.east >= 0 && returned.landing.east <= 512);
    assert.ok(returned.landing.north >= 0 && returned.landing.north <= 512);
  }
  assert.equal(revision, 12);
  assert.equal(server.stats().online, 1);
});
