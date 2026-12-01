import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains } from '../../src/presence/world-domain-registry.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';

type Frame = Record<string, any>;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function pose(east: number, north: number, height: number, seq: number) {
  const bytes = Buffer.alloc(RECORD_BYTES);
  bytes.writeUInt16LE(Math.round(east * 100), 2);
  bytes.writeUInt16LE(Math.round(north * 100), 4);
  bytes.writeUInt16LE(Math.round(height * 100), 6);
  bytes.writeUInt16LE(seq, 10);
  return bytes;
}
async function connect(t: { after(fn: () => unknown): void }, port: number, name: string, resumeToken?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/presence`);
  const frames: Frame[] = [];
  const waiters = new Set<() => void>();
  socket.on('message', (data, binary) => {
    if (binary) return;
    try { frames.push(JSON.parse(data.toString())); } catch { return; }
    for (const wake of waiters) wake();
  });
  t.after(() => socket.terminate());
  await once(socket, 'open');
  const next = async (predicate: (frame: Frame) => boolean, timeoutMs = 2_000): Promise<Frame> => {
    const until = Date.now() + timeoutMs;
    for (;;) {
      const index = frames.findIndex(predicate);
      if (index >= 0) return frames.splice(0, index + 1)[index]!;
      const left = until - Date.now();
      if (left <= 0) throw Error(`Presence frame timeout: ${JSON.stringify(frames)}`);
      await new Promise<void>((resolve, reject) => {
        let timer: ReturnType<typeof setTimeout>;
        const wake = () => { clearTimeout(timer); waiters.delete(wake); resolve(); };
        waiters.add(wake);
        timer = setTimeout(() => { waiters.delete(wake); reject(Error('Presence frame timeout')); }, left);
      });
    }
  };
  socket.send(JSON.stringify({ type: 'join', name, ...(resumeToken ? { resumeToken } : {}) }));
  const joined = await next(frame => frame.type === 'join' && frame.self === true);
  return { socket, next, joined, frames };
}

const cableOptions = {
  worldDomains: defaultPresenceWorldDomains,
  defaultWorldDomain: 'weiyang-hub',
  worldDomainEndpoints: [{ path: '/presence-test-alias', domainId: 'alien-red-landing' }],
};

test('ride authority consumes accepted server pose, returns explicit results, and survives same-peer resume', { timeout: 12_000 }, async t => {
  const seen: any[] = [];
  const server = await createPresenceServer({ ...cableOptions, host: '127.0.0.1', port: 0, connectionLog() {},
    resolveCableRideRequest: request => {
      seen.push(request);
      if (request.action === 'board') return { kind: 'accepted', rideEpochMs: 1_800_000_000_000 } as const;
      return { kind: 'accepted', landing: { east: 40, north: 50, height: 3, yaw: .5 } } as const;
    },
  });
  t.after(() => server.close());
  const a = await connect(t, server.address().port, 'ride-peer');
  assert.equal(a.joined.cableRideSupported, true);
  assert.equal(a.joined.cableRide, null);
  assert.equal(typeof a.joined.worldResumeToken, 'string');
  a.socket.send(pose(12.34, 23.45, 4.56, 1));
  // Deliberate forged fields are ignored: only the fixed 12-byte accepted pose reaches the resolver.
  const board = { type: 'event', kind: 'cable-ride-request', requestId: 'board-ride-0001', action: 'board', line: 2, cabin: 1,
    acceptedFoot: { east: 999, north: 999, height: 999 }, landing: { east: 1, north: 1, height: 1, yaw: 0 }, rideEpochMs: 1 };
  a.socket.send(JSON.stringify(board));
  const boarded = await a.next(frame => frame.type === 'cable-ride-result' && frame.requestId === board.requestId);
  assert.equal(boarded.kind, 'accepted');
  assert.equal(boarded.action, 'board');
  assert.equal(boarded.line, 2);
  assert.equal(boarded.cabin, 1);
  assert.equal(boarded.ride.line, 2);
  assert.equal(boarded.ride.cabin, 1);
  assert.equal(boarded.ride.domain, 'weiyang-hub');
  assert.equal(boarded.ride.rideEpochMs, 1_800_000_000_000);
  assert.deepEqual(seen[0].acceptedFoot, { east: 12.34, north: 23.45, height: 4.56, yaw: 0 });
  assert.equal(seen[0].playerId, String(a.joined.id));
  assert.equal(seen[0].ride, undefined);

  a.socket.terminate();
  await once(a.socket, 'close');
  const resumed = await connect(t, server.address().port, 'ride-peer', a.joined.worldResumeToken);
  assert.equal(resumed.joined.id, a.joined.id);
  assert.deepEqual(resumed.joined.cableRide, boarded.ride);

  resumed.socket.send(pose(13, 24, 5, 2));
  resumed.socket.send(JSON.stringify({ type: 'event', kind: 'cable-ride-request', requestId: 'exit-ride-0001',
    action: 'exit', line: 2, cabin: 1 }));
  const exited = await resumed.next(frame => frame.type === 'cable-ride-result' && frame.requestId === 'exit-ride-0001');
  assert.equal(exited.kind, 'accepted');
  assert.equal(exited.ride, null);
  assert.deepEqual(exited.landing, { east: 40, north: 50, height: 3, yaw: Math.round(.5 / (Math.PI * 2) * 65_536) * Math.PI * 2 / 65_536 });
  assert.deepEqual(seen[1].ride, boarded.ride);
  assert.deepEqual(seen[1].acceptedFoot, { east: 13, north: 24, height: 5, yaw: 0 });
  resumed.socket.send(JSON.stringify(board));
  const staleBoardReplay = await resumed.next(frame => frame.type === 'cable-ride-result' && frame.requestId === board.requestId);
  assert.equal(staleBoardReplay.kind, 'rejected');
  assert.equal(staleBoardReplay.reason, 'stale-replay');
  resumed.socket.send(pose(41, 50, 3, 4));
  await sleep(120); // Let the server accept the new 10 Hz pose before replaying the old exit id.
  resumed.socket.send(JSON.stringify({type:'event',kind:'cable-ride-request',requestId:'exit-ride-0001',action:'exit',line:2,cabin:1}));
  const staleExitReplay = await resumed.next(frame => frame.type === 'cable-ride-result' && frame.requestId === 'exit-ride-0001');
  assert.equal(staleExitReplay.kind, 'rejected');
  assert.equal(staleExitReplay.reason, 'stale-replay');
});

test('missing ride resolver explicitly advertises locked support and cannot accept client authorization', { timeout: 8_000 }, async t => {
  const server = await createPresenceServer({ ...cableOptions, host: '127.0.0.1', port: 0, connectionLog() {} });
  t.after(() => server.close());
  const peer = await connect(t, server.address().port, 'locked-peer');
  assert.equal(peer.joined.cableRideSupported, false);
  assert.equal(peer.joined.cableRide, null);
  peer.socket.send(pose(10, 10, 2, 1));
  peer.socket.send(JSON.stringify({ type: 'event', kind: 'cable-ride-request', requestId: 'locked-ride-0001',
    action: 'board', line: 1, cabin: 0, ride: { rideId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } }));
  const result = await peer.next(frame => frame.type === 'cable-ride-result' && frame.requestId === 'locked-ride-0001');
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'locked');
  assert.equal(result.ride, null);
});

test('explicit leave and expired resume ticket both discard the server ride snapshot', { timeout: 12_000 }, async t => {
  let monotonic = 10_000;
  const server = await createPresenceServer({ ...cableOptions, host: '127.0.0.1', port: 0, now: () => monotonic,
    wallNow: () => 1_800_000_000_000, connectionLog() {},
    resolveCableRideRequest: request => request.action === 'board'
      ? { kind: 'accepted', rideEpochMs: 1_800_000_000_000 } as const
      : { kind: 'accepted', landing: { east: 1, north: 1, height: 1, yaw: 0 } } as const,
  });
  t.after(() => server.close());
  const board = async (peer: Awaited<ReturnType<typeof connect>>, requestId: string) => {
    peer.socket.send(pose(10, 10, 2, 1));
    peer.socket.send(JSON.stringify({ type: 'event', kind: 'cable-ride-request', requestId, action: 'board', line: 1, cabin: 0 }));
    return peer.next(frame => frame.type === 'cable-ride-result' && frame.requestId === requestId);
  };

  const leaving = await connect(t, server.address().port, 'leave-peer');
  const leftRide = await board(leaving, 'leave-ride-0001');
  assert.equal(leftRide.kind, 'accepted');
  const leftClose = once(leaving.socket, 'close');
  leaving.socket.send(JSON.stringify({ type: 'leave' }));
  await leftClose;
  const freshAfterLeave = await connect(t, server.address().port, 'leave-peer');
  assert.equal(freshAfterLeave.joined.cableRide, null);

  const expiring = await connect(t, server.address().port, 'expire-peer');
  const oldToken = expiring.joined.worldResumeToken;
  const oldRide = await board(expiring, 'expire-ride-0001');
  assert.equal(oldRide.kind, 'accepted');
  const expiredClose = once(expiring.socket, 'close');
  expiring.socket.terminate();
  await expiredClose;
  await sleep(50); // Let the server's close handler mark the ticket suspended before advancing its test clock.
  monotonic += 6 * 60_000;
  const rejectedResume = new WebSocket(`ws://127.0.0.1:${server.address().port}/presence`);
  t.after(() => rejectedResume.terminate());
  await once(rejectedResume, 'open');
  const denied = new Promise<Frame>(resolve => rejectedResume.on('message', data => {
    try { const frame = JSON.parse(data.toString()); if (frame.type === 'world-domain-resume-result') resolve(frame); } catch { /* ignore */ }
  }));
  const deniedClose = once(rejectedResume, 'close');
  rejectedResume.send(JSON.stringify({ type: 'join', name: 'expire-peer', resumeToken: oldToken }));
  const [, resumeResult] = await Promise.all([deniedClose, denied]);
  assert.equal((resumeResult as Frame).accepted, false);
  const freshAfterExpiry = await connect(t, server.address().port, 'expire-peer');
  assert.equal(freshAfterExpiry.joined.cableRide, null);
});

test('an asynchronous resolver cannot commit a ride after the accepted server foot changed', { timeout: 8_000 }, async t => {
  let release!: (value: { kind: 'accepted'; rideEpochMs: number }) => void;
  const pending = new Promise<{ kind: 'accepted'; rideEpochMs: number }>(resolve => { release = resolve; });
  const server = await createPresenceServer({ ...cableOptions, host: '127.0.0.1', port: 0, connectionLog() {},
    resolveCableRideRequest: () => pending,
  });
  t.after(() => server.close());
  const peer = await connect(t, server.address().port, 'race-peer');
  peer.socket.send(pose(10, 10, 2, 1));
  peer.socket.send(JSON.stringify({ type: 'event', kind: 'cable-ride-request', requestId: 'race-ride-0001', action: 'board', line: 1, cabin: 0 }));
  await sleep(30);
  peer.socket.send(pose(20, 20, 2, 2));
  await sleep(20);
  release({ kind: 'accepted', rideEpochMs: 1_800_000_000_000 });
  const result = await peer.next(frame => frame.type === 'cable-ride-result' && frame.requestId === 'race-ride-0001');
  assert.equal(result.kind, 'rejected');
  assert.equal(result.reason, 'state-changed');
  assert.equal(result.ride, null);
});
