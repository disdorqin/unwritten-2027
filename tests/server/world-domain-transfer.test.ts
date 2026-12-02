import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { readRecord, RECORD_BYTES } from '../../src/presence/protocol.js';
import { defaultPresenceWorldDomains, presenceLocalFootToWorld, validatePresenceWorldDomains,
  worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';

type WireClient = { socket: WebSocket; texts: any[]; snapshots: Buffer[]; id: number };
type WorldTransferResolver = NonNullable<NonNullable<Parameters<typeof createPresenceServer>[0]>['resolveWorldDomainTransfer']>;
const worldDomains = [
  { id: 'town', width: 640, depth: 655.35, height: 655.35 },
  { id: 'alien-red-landing', width: 512, depth: 512, height: 512,
    origin: { east: 1024, north: -512, height: 256 } },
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

async function join(port: number, name: string, cleanup: (socket: WebSocket) => void,
  resumeToken?: string, path = '/presence'): Promise<WireClient> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  cleanup(socket);
  const texts: any[] = [], snapshots: Buffer[] = [];
  socket.on('message', (data, binary) => {
    const frame = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (binary) snapshots.push(frame);
    else texts.push(JSON.parse(frame.toString()));
  });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name, ...(resumeToken ? { resumeToken } : {}) }));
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
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains,
    worldDomainEndpoints: [{ domainId: 'alien-red-landing', path: '/presence/alien-red-landing' }], connectionLog() {} });
  t.after(() => server.close());
  const client = await join(server.address().port, '未授权请求', socket => t.after(() => socket.terminate()));
  const self = client.texts.find(message => message.type === 'join' && message.self);
  assert.match(self.worldResumeToken, /^[A-Za-z0-9_-]{43}$/);
  const alias = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence/alien-red-landing`);
  const aliasResult = await new Promise<string | number>(resolve => {
    alias.once('open', () => resolve('open'));
    alias.once('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
    alias.once('error', () => resolve('error'));
  });
  assert.notEqual(aliasResult, 'open', 'a resume bearer cannot bypass initial-domain authorization at the alias endpoint');
  alias.terminate();
  client.socket.send(pose(12, 12, 0, 1));
  client.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'locked-transfer-0001', targetDomain: 'alien-red-landing',
    landing: { east: 64, north: 64, height: 3 } }));
  const result = await eventually(() => client.texts.find(message => message.type === 'world-domain-transfer-result'));
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'locked');
  assert.equal(server.stats().online, 1);
});

test('legacy single-domain service does not issue cross-domain resume tickets', async t => {
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains, connectionLog() {} });
  t.after(() => server.close());
  const client = await join(server.address().port, '单域旧服务', socket => t.after(() => socket.terminate()));
  const self = client.texts.find(message => message.type === 'join' && message.self);
  assert.equal(self.worldResumeToken, undefined);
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
        landing: { east: 1088, north: -448, height: 259, yaw: Math.PI / 4 } } as const;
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
  assert.deepEqual(accepted.landing, { east: 1088, north: -448, height: 259, yaw: Math.PI / 4 });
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

test('accepted domain and idempotency survive a disconnected unified-domain peer resume exactly once', { timeout: 8_000 }, async t => {
  let calls = 0;
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains,
    worldDomainEndpoints: [{ domainId: 'alien-red-landing', path: '/presence/alien-red-landing' }],
    connectionLog() {}, resolveWorldDomainTransfer: () => {
      calls++;
      return { kind: 'accepted', targetDomain: 'alien-red-landing',
        landing: { east: 1088, north: -448, height: 259, yaw: Math.PI / 4 } } as const;
    },
  });
  t.after(() => server.close());
  const cleanup = (socket: WebSocket) => t.after(() => socket.terminate());
  const first = await join(server.address().port, '断线远征者', cleanup);
  const initial = first.texts.find(message => message.type === 'join' && message.self);
  assert.match(initial.worldResumeToken, /^[A-Za-z0-9_-]{43}$/);
  first.socket.send(pose(12, 12, 0, 1));
  first.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'resume-transfer-0001', targetDomain: 'alien-red-landing' }));
  const accepted = await eventually(() => first.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'resume-transfer-0001'));
  assert.equal(accepted.kind, 'accepted');
  first.socket.terminate();
  await eventually(() => server.stats().online === 0 ? true : undefined);

  const resumed = await join(server.address().port, '断线远征者', cleanup, initial.worldResumeToken);
  const resumedJoin = resumed.texts.find(message => message.type === 'join' && message.self);
  assert.equal(resumed.id, first.id);
  assert.equal(resumedJoin.worldDomain, 'alien-red-landing');
  assert.equal(resumedJoin.worldRevision, 1);
  assert.notEqual(resumedJoin.worldResumeToken, initial.worldResumeToken, 'resume tokens rotate on use');
  resumed.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'resume-transfer-0001', targetDomain: 'alien-red-landing' }));
  const replayed = await eventually(() => resumed.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'resume-transfer-0001'));
  assert.deepEqual(replayed, accepted);
  assert.equal(calls, 1, 'the accepted host transition must not execute twice');
});

test('polling reconnect restores the accepted domain through the same one-time ticket contract', { timeout: 8_000 }, async t => {
  let clock = Date.now(), calls = 0;
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, now: () => clock, worldDomains,
    worldDomainEndpoints: [{ domainId: 'alien-red-landing', path: '/presence/alien-red-landing' }],
    connectionLog() {}, resolveWorldDomainTransfer: () => {
      calls++;
      return { kind: 'accepted', targetDomain: 'alien-red-landing',
        landing: { east: 1088, north: -448, height: 259, yaw: Math.PI / 4 } } as const;
    },
  });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path: string, body: unknown, session?: string) => {
    const response = await fetch(`${base}${path}`, { method: 'POST', headers: {
      'content-type': 'application/json', ...(session ? { 'x-presence-session': session } : {}),
    }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  };
  const first = await post('/presence/poll/join', { name: '轮询断线远征者' });
  assert.equal(first.status, 200);
  const initialJoin = first.body.messages.map((item: any) => JSON.parse(item.d)).find((item: any) => item.type === 'join' && item.self);
  assert.match(initialJoin.worldResumeToken, /^[A-Za-z0-9_-]{43}$/);
  const session = first.body.session as string;
  await post('/presence/poll', { state: pose(12, 12, 0, 1).toString('base64') }, session);
  await post('/presence/poll', { events: [{ t: 'text', d: JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'poll-resume-transfer-01', targetDomain: 'alien-red-landing' }) }] }, session);
  await delay(30);
  const transfer = await post('/presence/poll', {}, session);
  const accepted = transfer.body.messages.map((item: any) => JSON.parse(item.d)).find((item: any) =>
    item.type === 'world-domain-transfer-result' && item.requestId === 'poll-resume-transfer-01');
  assert.ok(accepted, JSON.stringify(transfer.body));
  assert.equal(accepted.kind, 'accepted');
  clock += 10_001;
  await eventually(() => server.stats().online === 0 ? true : undefined);

  const resumed = await post('/presence/poll/join', { name: '轮询断线远征者', resumeToken: initialJoin.worldResumeToken });
  assert.equal(resumed.status, 200);
  const resumedJoin = resumed.body.messages.map((item: any) => JSON.parse(item.d)).find((item: any) => item.type === 'join' && item.self);
  assert.equal(resumed.body.id, first.body.id);
  assert.equal(resumedJoin.worldDomain, 'alien-red-landing');
  assert.equal(resumedJoin.worldRevision, 1);
  assert.notEqual(resumedJoin.worldResumeToken, initialJoin.worldResumeToken);
  await post('/presence/poll', { events: [{ t: 'text', d: JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'poll-resume-transfer-01', targetDomain: 'alien-red-landing' }) }] }, resumed.body.session);
  await delay(20);
  const replay = await post('/presence/poll', {}, resumed.body.session);
  const replayed = replay.body.messages.map((item: any) => JSON.parse(item.d)).find((item: any) =>
    item.type === 'world-domain-transfer-result' && item.requestId === 'poll-resume-transfer-01');
  assert.deepEqual(replayed, accepted);
  assert.equal(calls, 1);
});

test('registry rejects domains that cannot fit the existing unsigned-centimetre frame', async () => {
  await assert.rejects(createPresenceServer({ worldDomains: [
    { id: 'town', width: 640, depth: 800, height: 900 },
  ] }), /Invalid or duplicate v1 presence domain/);
});

test('registered domain transforms keep world offsets and summit compression out of the uint16-centimetre frame', () => {
  const domains = validatePresenceWorldDomains(defaultPresenceWorldDomains);
  for (const id of ['underground/mine', 'underground/mine-2', 'underground/warrior-city',
    'underground/palace', 'underground/link/minus140-to-minus165',
    'underground/link/minus165-to-minus190']) assert.ok(domains.has(id), `missing ${id}`);
  const mine = domains.get('underground/mine-2')!;
  const mineWorld = presenceLocalFootToWorld(mine, { east: 25, north: 119, height: 14 });
  assert.deepEqual(mineWorld, { east: 5, north: 149, height: -141 });
  assert.deepEqual(worldFootToPresenceLocal(mine, mineWorld!), { east: 25, north: 119, height: 14 });
  const summit = domains.get('summit')!;
  const compressed = worldFootToPresenceLocal(summit, { east: 324, north: 1_670, height: 800 });
  assert.deepEqual(compressed, { east: 281, north: 260, height: 340 });
  assert.deepEqual(presenceLocalFootToWorld(summit, compressed!), { east: 324, north: 1_670, height: 800 });
  assert.equal(worldFootToPresenceLocal(mine, { east: 5, north: 149, height: -200 }), undefined);
});

test('all six Goal-B landing rooms remain independently bounded to 512m wire-local frames', () => {
  const domains = validatePresenceWorldDomains(defaultPresenceWorldDomains);
  const landingIds = [
    'alien-red-landing', 'alien-red-quarry',
    'alien-garden-dome', 'alien-garden-isles',
    'alien-signal-relay', 'alien-signal-observatory',
  ];
  for (const id of landingIds) {
    const domain = domains.get(id);
    assert.ok(domain, `missing registered room ${id}`);
    assert.deepEqual({ width: domain.width, depth: domain.depth, height: domain.height },
      { width: 512, depth: 512, height: 512 }, `${id} must not inherit a global coordinate frame`);
    const edge = { east: 512, north: 512, height: 512 };
    const world = presenceLocalFootToWorld(domain, edge);
    assert.ok(world, `${id} local edge should decode to canonical terrain coordinates`);
    assert.deepEqual(worldFootToPresenceLocal(domain, world), edge, `${id} local frame round trips without changing v1 centimetres`);
    assert.notEqual(world.east, 2_048, 'sample origins stay outside the wire record; no global 2km point is encoded directly');
  }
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

test('a source pose revision conflict releases only the prepared target and leaves the live peer in source', async t => {
  let release!: (value: { kind: 'accepted'; targetDomain: string; landing: { east: number; north: number; height: number; yaw: number }; rollback: () => void }) => void;
  let rolledBack = 0;
  const prepared = new Promise<Awaited<ReturnType<WorldTransferResolver>>>(resolve => {
    release = value => resolve(value);
  });
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains, connectionLog() {},
    resolveWorldDomainTransfer: () => prepared,
  });
  t.after(() => server.close());
  const client = await join(server.address().port, '并发冲突', socket => t.after(() => socket.terminate()));
  client.socket.send(pose(12, 12, 0, 1));
  client.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'transfer-conflict-0001', targetDomain: 'alien-red-landing' }));
  await delay(30);
  client.socket.send(pose(14, 12, 0, 2));
  await delay(30);
  release({ kind: 'accepted', targetDomain: 'alien-red-landing',
    landing: { east: 1088, north: -448, height: 259, yaw: 0 }, rollback: () => { rolledBack++; } });
  const result = await eventually(() => client.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'transfer-conflict-0001'));
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'conflict');
  assert.equal(rolledBack, 1);
  assert.equal(server.stats().online, 1);
});
