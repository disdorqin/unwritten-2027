import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';

const worldDomains = [
  { id: 'town', width: 640, depth: 655.35, height: 655.35 },
  { id: 'sky', width: 640, depth: 540, height: 150,
    origin: { east: -320, north: -270, height: 750 } },
  { id: 'alien-red-landing', width: 512, depth: 512, height: 512 },
] as const;
const aliases = [
  { domainId: 'sky', path: '/presence-sky' },
  { domainId: 'alien-red-landing', path: '/presence-alien-red-landing' },
] as const;

async function eventually<T>(read: () => T | undefined, timeout = 2_000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = read();
    if (value !== undefined) return value;
    await delay(10);
  }
  throw new Error('Timed out waiting for endpoint route result.');
}

function makePose(east: number, north: number, height: number, seq: number) {
  const frame = Buffer.alloc(RECORD_BYTES);
  frame.writeUInt16LE(Math.round(east * 100), 2);
  frame.writeUInt16LE(Math.round(north * 100), 4);
  frame.writeUInt16LE(Math.round(height * 100), 6);
  frame.writeUInt16LE(seq, 10);
  return frame;
}

function containsId(frame: Buffer, id: number) {
  if (!frame.length || frame.length !== frame[0]! * RECORD_BYTES + 1) return false;
  for (let i = 0; i < frame[0]!; i++) if (frame.readUInt16LE(1 + i * RECORD_BYTES) === id) return true;
  return false;
}

async function wsJoin(port: number, path: string, name: string, t: TestContext) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  t.after(() => socket.terminate());
  const texts: any[] = [], frames: Buffer[] = [];
  socket.on('message', (data, binary) => {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (binary) frames.push(bytes); else texts.push(JSON.parse(bytes.toString()));
  });
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'join', name }));
  const self = await eventually(() => texts.find(message => message.type === 'join' && message.self));
  return { socket, texts, frames, id: self.id as number };
}

test('registered WS aliases start in their domain, transfer on one authority, and isolate snapshots', async t => {
  const seen: string[] = [];
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains,
    worldDomainEndpoints: aliases, connectionLog() {},
    authorizeInitialWorldDomain: domainId => domainId === 'sky' || domainId === 'alien-red-landing',
    resolveWorldDomainTransfer: request => {
      seen.push(request.sourceDomain);
      if (request.sourceDomain !== 'sky' || request.targetDomain !== 'alien-red-landing') {
        return { kind: 'rejected', reason: 'wrong-domain' } as const;
      }
      return { kind: 'accepted', targetDomain: request.targetDomain,
        landing: { east: 64, north: 64, height: 12, yaw: 0 } } as const;
    },
  });
  t.after(() => server.close());
  const port = server.address().port;
  const town = await wsJoin(port, '/presence', '镇民', t);
  const sky = await wsJoin(port, '/presence-sky?client=window', '云海玩家', t);
  const skyPeer = await wsJoin(port, '/presence-sky', '云海同伴', t);
  const alien = await wsJoin(port, '/presence-alien-red-landing', '落区玩家', t);
  const alienPeer = await wsJoin(port, '/presence-alien-red-landing', '落区同伴', t);
  const townPeer = await wsJoin(port, '/presence', '镇民同伴', t);
  town.socket.send(makePose(10, 10, 0, 1));
  sky.socket.send(makePose(10, 10, 2, 1));
  skyPeer.socket.send(makePose(11, 10, 2, 1));
  alien.socket.send(makePose(20, 20, 3, 1));
  alienPeer.socket.send(makePose(21, 20, 3, 1));
  townPeer.socket.send(makePose(11, 10, 0, 1));

  await eventually(() => sky.frames.some(frame => containsId(frame, skyPeer.id)) &&
    alien.frames.some(frame => containsId(frame, alienPeer.id)) &&
    town.frames.some(frame => containsId(frame, townPeer.id)) ? true : undefined);
  for (const frame of town.frames) assert.equal(containsId(frame, sky.id) || containsId(frame, alien.id), false);
  for (const frame of sky.frames) assert.equal(containsId(frame, town.id) || containsId(frame, alien.id), false);
  for (const frame of alien.frames) assert.equal(containsId(frame, town.id) || containsId(frame, sky.id), false);

  sky.socket.send(JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'sky-to-red-0001', targetDomain: 'alien-red-landing' }));
  const result = await eventually(() => sky.texts.find(message =>
    message.type === 'world-domain-transfer-result' && message.requestId === 'sky-to-red-0001'));
  assert.equal(result.kind, 'accepted');
  assert.equal(result.domain, 'alien-red-landing');
  await eventually(() => alienPeer.texts.some(message => message.type === 'join' && message.id === sky.id) || undefined);
  assert.deepEqual(seen, ['sky']);
  assert.equal(server.stats().online, 6);
});

test('POLL aliases create peers in the registered initial domain and retain it for transfer', async t => {
  let acceptedSource = '';
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains,
    worldDomainEndpoints: aliases, connectionLog() {},
    authorizeInitialWorldDomain: domainId => domainId === 'sky' || domainId === 'alien-red-landing',
    resolveWorldDomainTransfer: request => {
      acceptedSource = request.sourceDomain;
      return request.sourceDomain === 'alien-red-landing'
        ? { kind: 'accepted', targetDomain: 'sky', landing: { east: -310, north: -260, height: 752, yaw: 0 } }
        : { kind: 'rejected', reason: 'wrong-domain' };
    },
  });
  t.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}`;
  const joined = await fetch(`${root}/presence-alien-red-landing/poll/join`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '轮询落区' }),
  });
  assert.equal(joined.status, 200);
  const session = await joined.json() as { session: string; messages: { t: string; d: string }[] };
  const transferRequest = JSON.stringify({ type: 'event', kind: 'world-domain-transfer',
    requestId: 'poll-to-sky-0001', targetDomain: 'sky' });
  const poll = await fetch(`${root}/presence-alien-red-landing/poll`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-presence-session': session.session },
    body: JSON.stringify({ state: makePose(20, 20, 3, 1).toString('base64'),
      events: [{ t: 'text', d: transferRequest }] }),
  });
  assert.equal(poll.status, 200);
  let result: any;
  const first = await poll.json() as { messages: { t: string; d: string }[] };
  result = first.messages.filter(message => message.t === 'text').map(message => JSON.parse(message.d))
    .find(message => message.type === 'world-domain-transfer-result');
  for (let attempt = 0; !result && attempt < 20; attempt++) {
    await delay(10);
    const next = await fetch(`${root}/presence-alien-red-landing/poll`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-presence-session': session.session },
      body: JSON.stringify({}),
    });
    const payload = await next.json() as { messages?: { t: string; d: string }[] };
    result = payload.messages?.filter(message => message.t === 'text').map(message => JSON.parse(message.d))
      .find(message => message.type === 'world-domain-transfer-result');
  }
  assert.equal(result?.kind, 'accepted');
  assert.equal(acceptedSource, 'alien-red-landing');
});

test('endpoint registry rejects duplicate paths, domains, unregistered domains and ambiguous prefixes', async () => {
  const invalid = [
    [{ domainId: 'sky', path: '/presence-sky' }, { domainId: 'alien-red-landing', path: '/presence-sky' }],
    [{ domainId: 'sky', path: '/presence-sky' }, { domainId: 'sky', path: '/presence-sky2' }],
    [{ domainId: 'not-registered', path: '/presence-missing' }],
    [{ domainId: 'sky', path: '/presence-route' }, { domainId: 'alien-red-landing', path: '/presence-route/nested' }],
  ];
  for (const worldDomainEndpoints of invalid) {
    await assert.rejects(createPresenceServer({ worldDomains, worldDomainEndpoints: worldDomainEndpoints as any }),
      /Invalid, duplicate, or ambiguous presence domain endpoint/);
  }
});

test('restricted domain aliases cannot be claimed by direct WS or POLL path without server authorization', async t => {
  const server = await createPresenceServer({ host: '127.0.0.1', port: 0, worldDomains,
    worldDomainEndpoints: aliases, connectionLog() {} });
  t.after(() => server.close());
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence-sky`);
  t.after(() => socket.terminate());
  const status = await new Promise<number>(resolve => {
    socket.once('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
    socket.once('error', () => resolve(0));
  });
  assert.equal(status, 403);
  const pollJoin = await fetch(`http://127.0.0.1:${server.address().port}/presence-sky/poll/join`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '直连域名' }),
  });
  assert.equal(pollJoin.status, 403);
  assert.equal(server.stats().online, 0);
});


