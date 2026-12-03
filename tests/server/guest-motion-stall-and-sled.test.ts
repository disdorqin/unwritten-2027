import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server';
import { createAnonymousGuestLedger } from '../../src/presence/anonymous-guest-ledger';
import { defaultPresenceWorldDomains } from '../../src/presence/world-domain-registry';
import { RECORD_BYTES } from '../../src/presence/protocol';
import { createTownPhysicsClock, townPhysicsDelta } from '../../tools/voxel-tavern/town-blockout/town-physics-clock';
import { createSledMotion } from '../../tools/voxel-tavern/town-blockout/sled-motion';

type Frame = { type?: string; self?: boolean; reason?: string; requestId?: string; restoredWorldFoot?: {east:number;north:number;height:number}; foot?: { east: number; north: number; height: number }; diagnostic?: { rejection: string; seq: number; elapsedRawMs: number } };
async function withGuest(run: (guest: {
  frames: Frame[];
  pose: (ms: number, north: number, height: number) => Promise<void>;
  setVisualPose: (pose: number) => Promise<void>;
  groundChecks: () => number;
  transfer: (id: string) => Promise<void>;
  reconnect: () => Promise<Frame>;
}) => Promise<void>, config: {clientLed?:boolean; floor?:(n:number)=>number} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'unwritten-motion-regression-'));
  let time = 1000, checks = 0;
  const server = await createPresenceServer({
    host: '127.0.0.1', port: 0, now: () => time,
    anonymousGuest: createAnonymousGuestLedger(dir, { secureCookie: false }),
    worldDomains: defaultPresenceWorldDomains, defaultWorldDomain: 'town',
    worldDomainEndpoints: [{ path: '/presence-mountain', domainId: 'mountain' }],
    clientLedGuestMotion:config.clientLed,
    resolveWorldDomainTransfer:()=>({kind:'rejected',reason:'fixture-locked'}),
    mountedGuestMotion: {
      initialFoot: { east: 223, north: 180, height: 12, yaw: 0 },
      supportsStep(_d, _a, b) { checks++; return Math.abs(b.height - (config.floor?.(b.north)??12)) <= .10; },
      supportsAirStep(_d, _a, b, ground) { return b.height > ground.height + .10 && b.height <= ground.height + 1.36; },
    },
  });
  let ws: WebSocket | undefined;
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const issue = await fetch(base + '/presence/guest', { method: 'POST', headers: { 'x-unwritten-guest': '1' } });
    const cookie = issue.headers.get('set-cookie')!.split(';')[0]!;
    const frames: Frame[] = [];
    ws = new WebSocket(base.replace('http:', 'ws:') + '/presence', { headers: { cookie } });
    ws.on('message', (data, binary) => { if (!binary) frames.push(JSON.parse(data.toString())); });
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'join', name: 'motion-regression' }));
    for (let i = 0; i < 200 && !frames.some(f => f.self); i++) await delay(10);
    assert.ok(frames.some(f => f.self), 'join succeeds');
    let seq = 1;
    await run({
      frames,
      async pose(ms, north, height) {
        time += ms;
        const b = Buffer.alloc(RECORD_BYTES);
        b.writeUInt16LE(22300, 2);
        b.writeUInt16LE(Math.round(north * 100), 4);
        b.writeUInt16LE(Math.round(height * 100), 6);
        b.writeUInt16LE(seq++, 10);
        ws!.send(b);
        await delay(60);
      },
      async setVisualPose(pose) { ws!.send(JSON.stringify({type:'pose', pose})); await delay(40); },
      groundChecks: () => checks,
      async transfer(id){ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:id,targetDomain:'mountain'}));await delay(80);},
      async reconnect(){
        const closed=once(ws!,'close');ws!.close();await closed;await delay(100);
        const start=frames.length;
        ws=new WebSocket(base.replace('http:', 'ws:') + '/presence', { headers: { cookie } });
        ws.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});
        await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'motion-regression'}));
        for(let i=0;i<200;i++){const f=frames.slice(start).find(f=>f.self);if(f)return f;await delay(10);}
        throw Error('reconnect failed');
      },
    });
  } finally {
    if (ws) { const closed = once(ws, 'close'); ws.terminate(); await closed; }
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test('actual WS: exact dropped vertical steps avoid consecutive 417/450ms jump timeout without horizontal catchup', { timeout: 15000 }, async () => {
  await withGuest(async guest => {
    const clock = createTownPhysicsClock();
    let north = 180, height = 12, v = Math.sqrt(2 * 22 * 1.255), air = true, dropped = 0;
    function vertical() {
      if (!air) return;
      height += v * townPhysicsDelta - .5 * 22 * townPhysicsDelta ** 2;
      v -= 22 * townPhysicsDelta;
      if (height <= 12) { height = 12; air = false; }
    }
    function normal() { north += 6 * townPhysicsDelta; vertical(); }
    const recover = (steps: number) => {
      if (!air || height <= 12.10) return;
      for (let i = 0; i < steps && air; i++) { vertical(); dropped++; }
    };
    await guest.pose(100, north, height);
    for (let i = 0; i < 6; i++) clock.advance(townPhysicsDelta, normal, recover);
    await guest.pose(100, north, height);
    for (const ms of [417, 450]) {
      const before = north;
      clock.advance(ms / 1000, normal, recover);
      assert.ok(north - before <= 2 * 6 * townPhysicsDelta + 1e-9, 'no horizontal debt');
      await guest.pose(ms, north, height);
    }
    for (let i = 0; i < 6; i++) clock.advance(townPhysicsDelta, normal, recover);
    await guest.pose(100, north, height);
    assert.ok(dropped > 0);
    assert.equal(height, 12);
    assert.equal(guest.frames.filter(f => f.type === 'world-domain-motion-correction').length, 0);
    assert.ok(guest.frames.some(f => f.type === 'world-domain-foot' && f.foot?.height === 12 && f.foot.north > 180.6));
  });
});

test('actual WS: two ordinary walking samples bunched by the network retain their earned movement budget', { timeout: 15000 }, async () => {
  await withGuest(async guest => {
    await guest.pose(100, 180, 12);
    // Two 100ms client samples at 7.5m/s. The first is delayed, then
    // the second arrives just 10ms later. No client clock is trusted.
    await guest.pose(190, 180.75, 12);
    await guest.pose(10, 181.50, 12);
    assert.equal(guest.frames.filter(f => f.type === 'world-domain-motion-correction').length, 0);
    assert.ok(guest.frames.some(f => f.type === 'world-domain-foot' && f.foot?.north === 181.50));
    // The remaining credit cannot authorize a second unearned burst.
    // Allow the independent packet-rate limiter to replenish one token.
    // 3m in 100ms still exceeds the elapsed plus remaining carry budget.
    const originalTrace = process.env.PRESENCE_MOTION_TRACE;
    try {
      process.env.PRESENCE_MOTION_TRACE = '1';
      await guest.pose(100, 184.5, 12);
      const correction = guest.frames.find(f => f.type === 'world-domain-motion-correction');
      assert.equal(correction?.foot?.north, 181.50);
      assert.equal(correction?.diagnostic?.rejection, 'distance-budget');
      assert.equal(correction?.diagnostic?.seq, 4);
      assert.equal(correction?.diagnostic?.elapsedRawMs, 100);
    } finally {
      if (originalTrace === undefined) delete process.env.PRESENCE_MOTION_TRACE;
      else process.env.PRESENCE_MOTION_TRACE = originalTrace;
    }
  });
});

test('client-led WS: natural descent resynchronizes on landing, saves the landed foot and blocks pending transfer', {timeout:15000},async()=>{
 await withGuest(async g=>{
   await g.pose(100,180,12);
   await g.pose(100,180.65,11.89);
   assert.ok(g.frames.some(f=>f.type==='world-domain-motion-status'&&f.reason==='awaiting-ground-support'));
   await g.transfer('pending-foot-01');
   assert.equal(g.frames.find(f=>f.requestId==='pending-foot-01')?.reason,'unconfirmed-foot');
   await g.pose(100,181.3,11.55);
   await g.pose(100,182,11.2);
   assert.ok(g.frames.some(f=>f.type==='world-domain-foot'&&f.foot?.north===182&&f.foot.height===11.2));
   await g.transfer('landed-foot-01');
   assert.equal(g.frames.find(f=>f.requestId==='landed-foot-01')?.reason,'fixture-locked');
   assert.equal(g.frames.filter(f=>f.type==='world-domain-motion-correction').length,0);
   const restored=await g.reconnect();
   assert.equal(restored.restoredWorldFoot?.north,182);
   assert.equal(restored.restoredWorldFoot?.height,11.2);
 },{clientLed:true,floor:n=>n<180.3?12:11.2});
});

test('client-led WS: shared fast movement syncs grounded foot, but arbitrary far packet cannot certify', {timeout:15000},async()=>{
 await withGuest(async g=>{
   await g.pose(100,180,12);
   await g.pose(100,182.26,12);
   await g.pose(100,186.78,12);
   await g.pose(1212,200.38,12);
   assert.ok(g.frames.some(f=>f.type==='world-domain-foot'&&f.foot?.north===200.38));
   await g.pose(100,400,12);
   assert.ok(g.frames.some(f=>f.type==='world-domain-motion-status'&&f.reason==='presentation-budget'));
   assert.ok(!g.frames.some(f=>f.type==='world-domain-foot'&&f.foot?.north===400));
   await g.transfer('far-foot-01');
   assert.equal(g.frames.find(f=>f.requestId==='far-foot-01')?.reason,'unconfirmed-foot');
   assert.equal(g.frames.filter(f=>f.type==='world-domain-motion-correction').length,0);
   const restored=await g.reconnect();
   assert.equal(restored.restoredWorldFoot?.north,200.38);
 },{clientLed:true});
});

test('actual WS: a visual sled pose alone does not authorize sled speed for an unmounted guest', { timeout: 15000 }, async () => {
  await withGuest(async guest => {
    await guest.pose(100, 180, 12);
    await guest.setVisualPose(7);
    const motion = createSledMotion();
    motion.reset(0, 22.6);
    let north = 180;
    for (let i = 0; i < 6; i++) north += motion.step(townPhysicsDelta, { forward: 1, turn: 0 }, { grade: 0, surface: 4, deepSnow: false }).north * townPhysicsDelta;
    assert.ok(north - 180 > 1.56 && north - 180 < 2.3);
    const before = guest.groundChecks();
    await guest.pose(100, north, 12);
    const correction = guest.frames.find(f => f.type === 'world-domain-motion-correction');
    assert.equal(correction?.foot?.north, 180);
    if (process.env.PRESENCE_MOTION_TRACE !== '1') assert.equal(correction?.diagnostic, undefined);
    assert.equal(guest.groundChecks(), before, 'pedestrian speed gate rejects before geometry sweep');
  });
});
