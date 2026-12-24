/**
 * J-A01/J-A02 unit tests: FORMAL town Presence protocol for the 4.0 host.
 *
 * Covers the real wire contract (src/presence/server.ts + town-presence.ts):
 *   - 12-byte PresenceRecord codec (cm quantization, yaw wrap, seq) and the
 *     1+12N snapshot frame with oversize rejection,
 *   - persistent guest handshake (same-origin cookie) + WS join message,
 *   - self-join validation (persistentGuest/worldDomain/revision/token),
 *   - client-led policy: world-domain-motion-correction is IGNORED (Muse's
 *     no-snapback rule) — the local pose keeps publishing,
 *   - 10 Hz pose publish with stationary dedupe and moving edge,
 *   - snapshot -> roster-filtered remote actors (unknown peers not painted),
 *   - out-of-order sequence rejection (stale frames never move a remote),
 *   - WS loss -> POLL fallback with the real poll body format,
 *   - server-owned domain transfer: rejected result only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity } from 'playcanvas';
import {
  FormalPresenceClient, type WebSocketLike, type SelfJoinInfo, type FormalPresenceOptions,
} from '../../src/client/engine/network/formal-presence';
import {
  presenceRecordBytes, writePresencePose, visitPresenceSnapshot, pushPresenceSample,
  type PresenceSample,
} from '../../tools/voxel-tavern/town-blockout/town-presence-motion';
import { pollIntervalMs } from '../../tools/voxel-tavern/town-blockout/town-presence-poll';
import {candidateMotionCapability,writeCandidateFoot,writeCandidateNear} from '../../src/presence/candidate-motion-wire';

// ------------------------------------------------------------------ fixtures

class FakeSocket implements WebSocketLike {
  readyState = 0;
  bufferedAmount = 0;
  binaryType = 'binary';
  sent: (ArrayBuffer | string)[] = [];
  onmessage: ((event: { data: ArrayBuffer | string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((err?: unknown) => void) | null = null;
  onopen: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: ArrayBuffer | string): void { this.sent.push(data); }
  close(): void { this.readyState = 3; this.onclose?.(); }
  /** Test driver: complete the opening handshake. */
  open(): void { this.readyState = 1; this.onopen?.(); }
  /** Test driver: deliver a server frame. */
  deliver(data: ArrayBuffer | string): void { this.onmessage?.({ data }); }
  /** Test driver: force a transport failure. */
  fail(): void { this.readyState = 3; this.onclose?.(); }
}

const selfJoin = (overrides: Record<string, unknown> = {}): string => JSON.stringify({
  type: 'join', id: 7, name: '甲', self: true, epochMs: 1795850000000,
  persistentGuest: true, worldDomain: 'town', worldRevision: 0,
  clientLedGuestMotion: true, worldResumeToken: 'A'.repeat(43),
  fireworks: true, bell: true, snowfight: true, plazaPhoto: true,
  ...overrides,
});

function snapshotFrame(records: [number, number, number, number, number, number][]): ArrayBuffer {
  const buffer = new ArrayBuffer(1 + records.length * presenceRecordBytes);
  const view = new DataView(buffer);
  view.setUint8(0, records.length);
  records.forEach(([id, e, n, h, yaw, seq], i) => {
    const o = 1 + i * presenceRecordBytes;
    view.setUint16(o, id, true); view.setUint16(o + 2, e, true); view.setUint16(o + 4, n, true);
    view.setUint16(o + 6, h, true); view.setUint16(o + 8, yaw, true); view.setUint16(o + 10, seq, true);
  });
  return buffer;
}

interface Harness {
  client: FormalPresenceClient;
  socket: FakeSocket;
  sockets: FakeSocket[];
  guestCalls: number;
  info: SelfJoinInfo | null;
  corrections: number[];
  rejections: { kind: string; reason: string }[];
  chats: { id: number; name: string; scope: string; text: string }[];
  events: Record<string, unknown>[];
  tick(ms?:number): void;
}

function harness(options: { wsFail?: boolean; knownDomains?: ReadonlySet<string>;candidateMotion?:boolean;certifyOutgoingFoot?:FormalPresenceOptions['certifyOutgoingFoot'] } = {}): Harness {
  const sockets: FakeSocket[] = [];
  let guestCalls = 0;
  let info: SelfJoinInfo | null = null;
  const corrections: number[] = [];
  const rejections: { kind: string; reason: string }[] = [];
  const chats: { id: number; name: string; scope: string; text: string }[] = [];
  const events: Record<string, unknown>[] = [];
  let time = 1000;
  const client = new FormalPresenceClient({
    name: '甲',
    origin: 'http://127.0.0.1:8090',
    socketFactory: url => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      if (options.wsFail) queueMicrotask(() => socket.fail());
      else queueMicrotask(() => socket.open());
      return socket;
    },
    fetchImpl: (async (input: string | URL | Request) => {
      const path = String(input).replace(/^https?:\/\/[^/]+/, '');
      if (path === '/presence/guest') { guestCalls++; return new Response(null, { status: 204 }); }
      return new Response(JSON.stringify({ error: 'no route' }), { status: 404 });
    }) as unknown as typeof fetch,
    now: () => time,
    visibility: () => 'visible',
    knownDomains: options.knownDomains ?? new Set(['town', 'mountain']),
    candidateMotion:options.candidateMotion,
    certifyOutgoingFoot:options.certifyOutgoingFoot,
    onSelfJoin: i => { info = i; },
    onMotionCorrection: foot => { corrections.push(foot.east); },
    onRejection: r => { rejections.push(r); },
    onChat: c => { chats.push(c); },
    onEvent: m => { events.push(m); },
  });
  return {
    client,
    get socket() { return sockets[0]!; },
    get guestCalls() { return guestCalls; },
    get info() { return info; },
    corrections, rejections, chats, events,
    get sockets() { return sockets; },
    tick(ms=100) { time += ms; },
  };
}

async function joinedHarness(): Promise<Harness> {
  const h = harness();
  h.client.connect();
  await new Promise(r => setTimeout(r, 0));
  h.socket.deliver(selfJoin());
  return h;
}

// --------------------------------------------------------------------- tests

test('J-A01 12-byte codec: cm quantization, yaw wrap, seq roundtrip', () => {
  const view = new DataView(new ArrayBuffer(presenceRecordBytes));
  writePresencePose({ east: 12.34, north: -0.01, height: 5.678, yaw: Math.PI * 1.75 }, 513, view);
  assert.equal(view.getUint16(2, true), 1234);
  assert.equal(view.getUint16(4, true), 0); // negative clamps to 0 (legacy uint16 rule)
  assert.equal(view.getUint16(6, true), 568);
  assert.equal(view.getUint16(10, true), 513);
  const decoded: number[] = [];
  visitPresenceSnapshot(snapshotFrame([[3, view.getUint16(2, true), view.getUint16(4, true), view.getUint16(6, true), view.getUint16(8, true), view.getUint16(10, true)]]),
    (id, e, n, hh, yaw, seq) => { decoded.push(id, e, n, hh, yaw, seq); });
  assert.deepEqual(decoded, [3, 12.34, 0, 5.68, (view.getUint16(8, true) * 2 * Math.PI) / 65536, 513]);
});

test('J-A01 snapshot frame: oversize count rejected (MAX_VISIBLE guard)', () => {
  const buffer = new ArrayBuffer(1);
  new DataView(buffer).setUint8(0, 49); // > presenceMaxVisible
  assert.equal(visitPresenceSnapshot(buffer, () => {}), false);
});

test('J-A01 join: persistent guest handshake + WS join message + self validation', async () => {
  const h = harness();
  h.client.connect();
  await new Promise(r => setTimeout(r, 0));
  assert.ok(h.guestCalls >= 1); // same-origin guest cookie handshake first
  assert.equal(h.socket.readyState, 1);
  const join = JSON.parse(h.socket.sent[0] as string);
  assert.equal(join.type, 'join');
  assert.equal(join.name, '甲');
  assert.equal(join.x, undefined); // old demo protocol fields must be absent
  h.socket.deliver(selfJoin());
  assert.equal(h.client.id, 7);
  assert.equal(h.client.clientLedGuestMotion, true);
  assert.equal(h.client.currentDomain, 'town');
  assert.equal(h.client.resumeToken, 'A'.repeat(43));
  assert.equal(h.client.currentStatus, 'connected');
  assert.equal(h.info?.persistentGuest, true);
  // Bad self join (non-persistent server while handshake is persistent) drops.
  const h2 = harness();
  h2.client.connect();
  await new Promise(r => setTimeout(r, 0));
  h2.socket.deliver(selfJoin({ persistentGuest: false }));
  assert.equal(h2.client.id, null);
  h.client.close();
  h2.client.close();
});

test('X01 seat offer accepts current monotonic private authority only, never an implicit console launch',async()=>{
 const h=harness({knownDomains:new Set(['weiyang-hub'])});h.client.connect();
 await new Promise(r=>setTimeout(r,0));
 h.socket.deliver(selfJoin({worldDomain:'weiyang-hub',worldRevision:3,spaceMissionSupported:true}));
 const frame=(version:number,state:Record<string,unknown>)=>h.socket.deliver(JSON.stringify({type:'event',kind:'x01-seat-runtime',version,state}));
 const base={domain:'weiyang-hub',domainRevision:3,seatable:true,seated:false,departureReady:false};
 assert.equal(h.client.spaceMissionDepartable,false);
 frame(1,{...base,domainRevision:2});assert.equal(h.client.spaceMissionSeatable,false);
 frame(2,{...base,departureReady:true});assert.equal(h.client.spaceMissionDepartable,false);
 frame(3,base);assert.equal(h.client.spaceMissionSeatable,true);assert.equal(h.client.spaceMissionDepartable,false);
 frame(4,{...base,seated:true});assert.equal(h.client.spaceMissionSeated,true);assert.equal(h.client.spaceMissionDepartable,false);
 frame(5,{...base,seated:true,departureReady:true});assert.equal(h.client.spaceMissionDepartable,true);
 frame(4,base);assert.equal(h.client.spaceMissionDepartable,true);
 frame(6,{...base,seatable:false});assert.equal(h.client.spaceMissionDepartable,false);
 h.client.close();assert.equal(h.client.spaceMissionDepartable,false);
});
test('X01 departure rejection is surfaced only for the current Weiyang revision',async()=>{
 const h=harness({knownDomains:new Set(['weiyang-hub'])});h.client.connect();
 await new Promise(r=>setTimeout(r,0));
 h.socket.deliver(selfJoin({worldDomain:'weiyang-hub',worldRevision:3,spaceMissionSupported:true}));
 h.socket.deliver(JSON.stringify({type:'space-mission-departure-result',domain:'weiyang-hub',revision:2,accepted:false,reason:'mission-active'}));
 assert.deepEqual(h.rejections,[],'a delayed refusal from an old domain generation must not confuse the player');
 h.socket.deliver(JSON.stringify({type:'space-mission-departure-result',domain:'weiyang-hub',revision:3,accepted:false,reason:'console-or-orbital-prerequisite'}));
 assert.deepEqual(h.rejections,[{kind:'space-mission-departure',reason:'console-or-orbital-prerequisite'}]);
 h.client.close();
});

test('J-A01 restored durable checkpoint repositions the local foot (no ghost)', async () => {
  const h = harness();
  h.client.connect();
  await new Promise(r => setTimeout(r, 0));
  h.client.sample(true, 0, 0, 0, 0);
  h.socket.deliver(selfJoin({ restoredWorldFoot: { east: 10, north: 20, height: 5.5, yaw: 0.1 } }));
  assert.deepEqual(h.info?.restoredWorldFoot, { east: 10, north: 20, height: 5.5, yaw: 0.1 });
  h.client.close();
});

test('J-A01 client-led policy: server correction IGNORED (no snapback), local pose keeps publishing', async () => {
  const h = await joinedHarness();
  h.client.sample(true, 42, 10, 5, 0.5);
  h.client.update(0.05); h.tick();
  h.client.update(0.05); h.tick();
  const sentBefore = h.socket.sent.length;
  h.socket.deliver(JSON.stringify({
    type: 'world-domain-motion-correction', domain: 'town', revision: 0,
    foot: { east: 0, north: 0, height: 0, yaw: 0 },
  }));
  assert.equal(h.corrections.length, 0);
  h.socket.deliver(JSON.stringify({type:'world-domain-motion-correction',reason:'mine-authority-anchor-recovery',domain:'town',revision:0,foot:{east:0,north:0,height:0,yaw:0}}));
  assert.equal(h.corrections.length,0,'special recovery cannot snap an open domain');
  // Local walk keeps publishing from the client-led foot (42, 10).
  h.client.sample(true, 42.5, 10, 5, 0.5);
  h.client.update(0.11);
  assert.ok(h.socket.sent.length > sentBefore);
  const last = h.socket.sent.at(-1) as ArrayBuffer;
  const view = new DataView(last);
  assert.equal(view.getUint16(2, true), 4250);
  h.client.close();
});

test('client-led protected mines only apply authenticated, current, registered anchor recovery',async()=>{
 for(const domain of ['underground/mine','underground/mine-2']){
  const h=harness({knownDomains:new Set(['town',domain])});
  h.client.connect();await new Promise(r=>setTimeout(r,0));
  const foot={east:7.49,north:149.07,height:domain==='underground/mine'?-91:-140,yaw:.3};
  h.socket.deliver(selfJoin({worldDomain:domain,worldRevision:2,restoredWorldFoot:foot}));
  assert.equal(h.client.currentDomain,domain);
  h.client.sample(true,foot.east+.1,foot.north+.5,foot.height,.7);
  const msg={type:'world-domain-motion-correction',reason:'mine-authority-anchor-recovery',domain,revision:2,foot};
  for(const changes of [{reason:undefined},{revision:1},{domain:'town'},{foot:{...foot,height:100}}, {foot:{...foot,north:'bad'}}]){
   h.socket.deliver(JSON.stringify({...msg,...changes}));
  }
  assert.deepEqual(h.corrections,[]);
  h.socket.deliver(JSON.stringify(msg));assert.deepEqual(h.corrections,[foot.east]);
  const stale=h.socket.onmessage;h.socket.fail();stale?.({data:JSON.stringify(msg)});
  assert.deepEqual(h.corrections,[foot.east],'old transport frame cannot reposition the local foot');
  h.client.close();
 }
});
test('J-A01 pose publish: 10 Hz cadence, stationary dedupe, moving edge', async () => {
  const h = await joinedHarness();
  const poses = () => h.socket.sent.filter(d => typeof d !== 'string').length;
  h.client.sample(true, 0, 0, 0, 0);
  // Stationary: first frame publishes once, then dedupes.
  h.client.update(0.05); h.tick();
  h.client.update(0.05); h.tick();
  h.client.update(0.05); h.tick();
  assert.equal(poses(), 1);
  // Moving: every 100 ms frame publishes.
  const before = poses();
  for (let i = 0; i < 10; i++) {
    h.client.sample(true, (i + 1) * 0.75, 0, 0, 0);
    h.client.update(0.1); h.tick();
  }
  assert.equal(poses(), before + 10);
  // Stop: exactly one terminal pose at the moving -> stationary edge.
  const edge = poses();
  h.client.update(0.1); h.tick();
  h.client.update(0.1); h.tick();
  assert.equal(poses(), edge + 1);
  h.client.close();
});

test('stationary cable repair refreshes certified foot before event; unsupported source sends nothing',async()=>{
 let permitted=true;
 const h=harness({certifyOutgoingFoot:(_d,p)=>permitted?p:undefined});
 h.client.connect();await new Promise(r=>setTimeout(r,0));h.socket.deliver(selfJoin());
 try{
  h.client.sample(true,524.6,326.6,26.14,0);
  h.client.update(.11);
  for(let i=0;i<30;i++){h.tick();h.client.update(.1);}
  const before=h.socket.sent.length;
  assert(h.client.sendCableRepair(1,{kind:'strike-rust'}));
  assert.equal(h.socket.sent.length,before+2);
  const [foot,event]=h.socket.sent.slice(-2);
  assert(foot instanceof ArrayBuffer);assert.equal(new DataView(foot).getUint16(6,true),2614);
  assert.deepEqual(JSON.parse(event as string),{type:'event',kind:'cable-repair',line:1,event:{kind:'strike-rust'}});
  permitted=false;const count=h.socket.sent.length;
  assert.equal(h.client.sendCableRepair(1,{kind:'strike-rust'}),false);
  assert.equal(h.socket.sent.length,count);
 }finally{h.client.close();}
});

test('wire-boundary certification follows 10Hz instead of render cadence and forced actions recheck live S',async()=>{
 let checked=0,blocked=false;
 const h=harness({certifyOutgoingFoot:(d,p)=>{assert.equal(d,'town');checked++;return blocked?undefined:{...p,east:p.east+.01}}});
 h.client.connect();await new Promise(r=>setTimeout(r,0));h.socket.deliver(selfJoin());
 const poses=()=>h.socket.sent.filter((d):d is ArrayBuffer=>typeof d!=='string');
 try{
  for(let i=0;i<600;i++){h.client.sample(true,100+i*.001,180,12,0);h.client.update(1/60);}
  assert(checked>=99&&checked<=101, String(checked));
  const before=poses().length,n=checked;
  blocked=true;h.client.sample(true,101,180,12,0);
  h.client.update(.1);assert.equal(poses().length,before);assert.equal(checked,n+1);
  const reject=await h.client.requestWorldDomainTransfer('mountain');
  assert.equal(reject.kind,'rejected');assert.equal(reject.reason,'source-pose-not-ready');
  assert.equal(checked,n+2);assert.equal(poses().length,before);
  blocked=false;h.client.update(.2);
  const last=new DataView(poses().at(-1)!);assert.equal(last.getUint16(2,true),10101);
  h.client.sample(true,101,180,12,0,false);const held=checked;h.client.update(.1);assert.equal(checked,held);
  console.log('D_WIRE_BOUNDARY '+JSON.stringify({renderFrames:600,certifiedSendWindows:n,blockedForcedAction:true,unchanged10Hz:true}));
 }finally{h.client.close()}
});
test('DF4 stationary overnight and orbit refresh only a live private preparation lease', async () => {
  for (const kind of ['overnight','orbit'] as const) {
    const h = await joinedHarness();
    try {
      const poses = () => h.socket.sent.filter(d => typeof d !== 'string') as ArrayBuffer[];
      const point={layer:'town',east:100,north:100,height:12};
      const id=kind==='overnight'?'pig':'tiger';
      const site={id,stand:point,origin:point,verb:'test',steps:1,prepared:0,available:true,preparationKind:kind,resting:true,...(kind==='overnight'?{prepareStand:point}:{})};
      const receive=(resting:boolean,domainRevision=0)=>h.socket.deliver(JSON.stringify({type:'event',kind:'zodiac-star-runtime',state:{domainId:'town',domainRevision,ringCount:0,ring:point,stones:[],sites:[{...site,resting}],carried:[]}}));
      const advance=(n:number)=>{for(let i=0;i<n;i++){h.tick();h.client.update(.101);}};
      h.client.sample(true,100,100,12,0);
      advance(1);
      assert.equal(poses().length,1);
      receive(true,1);advance(12);
      assert.equal(poses().length,1,'wrong revision cannot enable heartbeat');
      receive(true);advance(30);
      assert.equal(poses().length,4,'one immediate overdue refresh and two one-second refreshes');
      assert.ok(poses().every(p=>p.byteLength===presenceRecordBytes));
      const seqs=poses().map(p=>new DataView(p).getUint16(10,true));
      assert.equal(new Set(seqs).size,4);
      advance(6); // the final heartbeat still falls inside the 3500ms lease
      assert.equal(poses().length,5);
      advance(50);
      assert.equal(poses().length,5,'expired activity cannot keep refreshing');
      receive(true);advance(12);assert.ok(poses().length>5);
      receive(false);const stopped=poses().length;advance(30);
      assert.equal(poses().length,stopped,'finished preparation restores stationary dedupe');
      receive(true);h.client.sample(true,100,100,12,0,false);
      advance(30);assert.equal(poses().length,stopped,'unready host cannot refresh');
    } finally {h.client.close();}
  }
});

test('J-A01 remote actors: roster-filtered snapshots + leave removal', async () => {
  const h = await joinedHarness();
  h.socket.deliver(JSON.stringify({ type: 'join', id: 9, name: '乙' }));
  h.socket.deliver(snapshotFrame([[9, 1000, 2000, 300, 0, 1]]));
  const actors = h.client.remoteActors();
  assert.equal(actors.length, 1);
  assert.equal(actors[0]!.name, '乙');
  assert.equal(actors[0]!.east, 10);
  assert.equal(actors[0]!.north, 20);
  // Unknown peer (not in roster) is never painted.
  h.socket.deliver(snapshotFrame([[9, 1000, 2000, 300, 0, 2], [55, 1000, 2000, 300, 0, 1]]));
  assert.equal(h.client.remoteActors().length, 1);
  // Leave removes the actor.
  h.socket.deliver(JSON.stringify({ type: 'leave', id: 9 }));
  assert.equal(h.client.remoteActors().length, 0);
  h.client.close();
});

test('DF4 unchanged remote view is never dirty; AOI, leave and reconnect invalidate the host revision',async()=>{
 const h=await joinedHarness(),rev=()=>h.client.remoteActorsRevision;
 try{
  const empty=rev();
  h.socket.deliver(JSON.stringify({type:'join',id:9,name:'乙'}));
  assert.equal(rev(),empty);
  h.socket.deliver(snapshotFrame([[9,1000,2000,300,0,1]]));
  const first=rev();assert.ok(first>empty);
  for(let i=2;i<1002;i++){h.tick();h.socket.deliver(snapshotFrame([[9,1000,2000,300,0,i]]));}
  assert.equal(rev(),first,'1000 unchanged snapshots must not dirty the host');
  h.tick();h.socket.deliver(snapshotFrame([[9,3000,2000,300,0,1002]]));
  const moved=rev();assert.ok(moved>first);assert.equal(h.client.remoteActors()[0]!.east,30);
  h.socket.deliver(snapshotFrame([]));const outside=rev();
  assert.ok(outside>moved);assert.equal(h.client.remoteActors().length,0);
  h.tick();h.socket.deliver(snapshotFrame([[9,3100,2000,300,0,1003]]));const returned=rev();
  assert.ok(returned>outside);
  h.socket.deliver(JSON.stringify({type:'leave',id:9}));const left=rev();
  assert.ok(left>returned);assert.equal(h.client.remoteActors().length,0);
  h.socket.deliver(JSON.stringify({type:'join',id:10,name:'丙'}));h.socket.deliver(snapshotFrame([[10,3100,2000,300,0,1]]));const beforeClose=rev();
  h.client.close();assert.ok(rev()>beforeClose);assert.equal(h.client.remoteActors().length,0);
 }finally{h.client.close()}
});
test('DF4 negotiated WS delta preserves full AOI membership and compact echo scope',async()=>{
  const h=harness({candidateMotion:true});h.client.connect();await new Promise(r=>setTimeout(r,0));
  assert.ok(h.socket.sent.some(v=>typeof v==='string'&&JSON.parse(v).candidateMotion===candidateMotionCapability));
  h.socket.deliver(selfJoin({candidateMotion:candidateMotionCapability}));
  for(const id of [9,10,11])h.socket.deliver(JSON.stringify({type:'join',id,name:String(id)}));
  h.socket.deliver(snapshotFrame([[9,1000,2000,300,0,1],[10,1100,2000,300,0,1]]));
  h.tick();h.tick();
  const delta=writeCandidateNear([{id:9,east:1500,north:2000,height:300,yaw:0,seq:2},{id:11,east:3000,north:2000,height:300,yaw:0,seq:1}]);
  h.socket.deliver(Uint8Array.from(delta).buffer);
  assert.deepEqual(h.client.remoteActors().map(a=>a.id).sort((a,b)=>a-b),[9,10]);
  const foot={id:7,east:22300,north:18000,height:1200,yaw:0,seq:3};
  h.socket.deliver(writeCandidateFoot(foot,1,5)!.buffer as ArrayBuffer);
  h.socket.deliver(writeCandidateFoot({...foot,id:9},0,5)!.buffer as ArrayBuffer);
  assert.equal(h.events.filter(e=>e.type==='world-domain-foot').length,0);
  h.socket.deliver(writeCandidateFoot(foot,0,6)!.buffer as ArrayBuffer);
  assert.deepEqual(h.events.find(e=>e.type==='world-domain-foot'),{type:'world-domain-foot',domain:'town',revision:0,version:6,foot:{east:223,north:180,height:12,yaw:0}});
  h.socket.deliver(snapshotFrame([[10,1100,2000,300,0,2]]));
  assert.deepEqual(h.client.remoteActors().map(a=>a.id),[10]);h.client.close();
  const old=await joinedHarness();old.socket.deliver(JSON.stringify({type:'join',id:9,name:'乙'}));old.socket.deliver(Uint8Array.from(delta).buffer);
  assert.equal(old.client.remoteActors().length,0);old.socket.deliver(writeCandidateFoot(foot,0,6)!.buffer as ArrayBuffer);
  assert.equal(old.events.filter(e=>e.type==='world-domain-foot').length,0);old.client.close();
});

test('J-A02 stale/out-of-order sequences never move a remote actor', async () => {
  const h = await joinedHarness();
  h.socket.deliver(JSON.stringify({ type: 'join', id: 9, name: '乙' }));
  h.socket.deliver(snapshotFrame([[9, 1000, 2000, 300, 0, 10]]));
  // Replayed OLD frames must be dropped by pushPresenceSample (server seq rule).
  const history: PresenceSample[] = [];
  assert.equal(pushPresenceSample(history, { east: 0, north: 0, height: 0, yaw: 0, seq: 10, time: 1 }), true);
  assert.equal(pushPresenceSample(history, { east: 1, north: 0, height: 0, yaw: 0, seq: 10, time: 2 }), false);
  assert.equal(pushPresenceSample(history, { east: 1, north: 0, height: 0, yaw: 0, seq: 7, time: 3 }), false);
  assert.equal(pushPresenceSample(history, { east: 2, north: 0, height: 0, yaw: 0, seq: 11, time: 4 }), true);
  // The client-level frame with an old seq is likewise ignored.
  h.socket.deliver(snapshotFrame([[9, 3000, 4000, 300, 0, 9]]));
  assert.equal(h.client.remoteActors()[0]!.east, 10);
  h.client.close();
});

test('J-A01 POLL fallback: WS loss -> real poll join/flush body format', async () => {
  const polls: string[] = [];
  let time = 1000;
  const client = new FormalPresenceClient({
    name: '丙',
    origin: 'http://127.0.0.1:8090',
    socketFactory: url => {
      const socket = new FakeSocket(url);
      queueMicrotask(() => socket.fail()); // WS never works -> poll fallback
      return socket;
    },
    fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
      const path = String(input).replace(/^https?:\/\/[^/]+/, '');
      if (path === '/presence/guest') return new Response(null, { status: 204 });
      if (path === '/presence/poll/join') {
        return new Response(JSON.stringify({ session: 'sess-1', messages: [{ t: 'text', d: selfJoin() }] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (path === '/presence/poll') {
        time += 7; // deterministic successful transport RTT fixture
        polls.push(String(init?.body ?? ''));
        return new Response(JSON.stringify({ messages: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'no route' }), { status: 404 });
    }) as unknown as typeof fetch,
    now: () => time,
    visibility: () => 'visible',
  });
  client.connect();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(client.transportKind, 'poll');
  assert.equal(client.id, 7);
  // Pose published through the poll channel: base64 12B state in the body.
  client.sample(true, 3, 4, 1, 0);
  client.update(0.5); // 2 Hz poll cadence -> pendingState armed
  await new Promise(r => setTimeout(r, pollIntervalMs + 120)); // real 2 Hz interval flush
  assert.ok(client.networkDiagnostics.pollRttMs.samples >= 1);
  assert.equal(client.networkDiagnostics.pollRttMs.p50, 7);
  assert.equal(client.networkDiagnostics.transport, 'poll');
  client.close();
  assert.ok(polls.length >= 1, `polls=${polls.length}`);
  const body = JSON.parse(polls.at(-1)!) as { state?: string };
  assert.ok(typeof body.state === 'string');
  const bytes = Buffer.from(body.state!, 'base64');
  assert.equal(bytes.byteLength, presenceRecordBytes);
  assert.equal(bytes.readUInt16LE(2), 300);
});

test('J-A01 POLL recovers a hung response without replaying a cable repair', {timeout:7000}, async () => {
  const polls: Array<{events?: Array<{d: string}>}> = [];
  let aborted = false;
  const client = new FormalPresenceClient({
    name:'轮询回归', origin:'http://127.0.0.1:8090', visibility:()=> 'visible',
    socketFactory:url=>{
      const socket = new FakeSocket(url);
      queueMicrotask(()=>socket.fail());
      return socket;
    },
    fetchImpl:(async(input:string|URL|Request,init?:RequestInit)=>{
      const path=String(input).replace(/^https?:\/\/[^/]+/,'');
      if(path==='/presence/guest')return new Response(null,{status:204});
      if(path==='/presence/poll/join')return Response.json({session:'sess',messages:[{t:'text',d:selfJoin()}]});
      if(path==='/presence/poll'){
        polls.push(JSON.parse(String(init?.body)));
        if(polls.length===1)return new Promise<Response>((_resolve,reject)=>{
          init?.signal?.addEventListener('abort',()=>{aborted=true;reject(init.signal?.reason);},{once:true});
        });
        return Response.json({messages:[]});
      }
      return new Response(null,{status:204});
    }) as typeof fetch,
  });
  try {
    client.connect();
    for(let i=0;i<30&&client.id!==7;i++)await new Promise(r=>setTimeout(r,10));
    assert.equal(client.id,7);
    const repair=JSON.stringify({type:'event',kind:'cable-repair'});
    assert.equal(client.sendEvent(repair),true);
    const limit=performance.now()+5800;
    while(polls.length<2&&performance.now()<limit)await new Promise(r=>setTimeout(r,20));
    assert.equal(polls[0]?.events?.[0]?.d,repair,'repair must actually enter the stalled poll');
    assert.equal(aborted,true,'browser fetch must be aborted after a bounded wait');
    assert.equal(polls.length,2,'the same POLL session must resume sending');
    assert.equal(polls[1]?.events?.some(e=>e.d===repair)??false,false,'no unsafe repair replay');
    assert.equal(client.id,7);
  } finally { client.close(); }
});

test('J-A01 domain transfer: rejected result only; never a local move', async () => {
  const h = await joinedHarness();
  const reply = h.client.requestWorldDomainTransfer('mountain');
  const request = JSON.parse(h.socket.sent.at(-1) as string) as { requestId: string };
  h.socket.deliver(JSON.stringify({
    type: 'world-domain-transfer-result', kind: 'rejected', requestId: request.requestId, reason: 'fixture-locked',
  }));
  assert.deepEqual(await reply, { kind: 'rejected', requestId: request.requestId, reason: 'fixture-locked' });
  assert.equal(h.client.currentDomain, 'town');
  h.client.close();
});

test('A21 server-accepted transfer updates the active domain, revision, and server landing only', async () => {
  const h = await joinedHarness();
  const replyPromise = h.client.requestWorldDomainTransfer('mountain');
  const request = JSON.parse(h.socket.sent.at(-1) as string) as { requestId: string };
  h.socket.deliver(JSON.stringify({
    type: 'world-domain-transfer-result', kind: 'accepted', requestId: request.requestId,
    domain: 'mountain', revision: 1, landing: { east: 12, north: 574, height: 5, yaw: 1.25 },
  }));
  assert.deepEqual(await replyPromise, {
    kind: 'accepted', requestId: request.requestId, domain: 'mountain', revision: 1,
    landing: { east: 12, north: 574, height: 5, yaw: 1.25 },
  });
  assert.equal(h.client.currentDomain, 'mountain');
  assert.equal(h.client.domainRevisionValue, 1);

  const backPromise = h.client.requestWorldDomainTransfer('town');
  const backRequest = JSON.parse(h.socket.sent.at(-1) as string) as { requestId: string };
  h.socket.deliver(JSON.stringify({
    type: 'world-domain-transfer-result', kind: 'accepted', requestId: backRequest.requestId,
    domain: 'town', revision: 2, landing: { east: 4, north: 5, height: 6, yaw: 0 },
  }));
  assert.equal((await backPromise).kind, 'accepted');
  assert.equal(h.client.currentDomain, 'town');
  assert.equal(h.client.domainRevisionValue, 2);
  h.client.close();
});

test('A21 stale accepted revision resolves as rejection without mutating domain state', async () => {
  const h = await joinedHarness();
  const first = h.client.requestWorldDomainTransfer('mountain');
  const firstRequest = JSON.parse(h.socket.sent.at(-1) as string) as { requestId: string };
  h.socket.deliver(JSON.stringify({ type: 'world-domain-transfer-result', kind: 'accepted', requestId: firstRequest.requestId,
    domain: 'mountain', revision: 1, landing: { east: 12, north: 574, height: 5, yaw: 1.25 } }));
  assert.equal((await first).kind, 'accepted');

  const second = h.client.requestWorldDomainTransfer('town');
  const secondRequest = JSON.parse(h.socket.sent.at(-1) as string) as { requestId: string };
  h.socket.deliver(JSON.stringify({ type: 'world-domain-transfer-result', kind: 'accepted', requestId: secondRequest.requestId,
    domain: 'town', revision: 1, landing: { east: 90, north: 90, height: 2, yaw: 0 } }));
  assert.deepEqual(await second, { kind: 'rejected', requestId: secondRequest.requestId, reason: 'invalid-accepted-result' });
  assert.equal(h.client.currentDomain, 'mountain');
  assert.equal(h.client.domainRevisionValue, 1);
  assert.deepEqual(h.rejections.at(-1), { kind: 'world-domain-transfer-result', reason: 'invalid-accepted-result' });
  h.client.close();
});

test('A21 domain registry rejects unknown targets and unknown self-join domains', async () => {
  const h = harness({ knownDomains: new Set(['town']) });
  h.client.connect();
  await new Promise(r => setTimeout(r, 0));
  const sentBefore = h.socket.sent.length;
  assert.deepEqual(await h.client.requestWorldDomainTransfer('mountain'), {
    kind: 'rejected', requestId: '', reason: 'unknown-domain',
  });
  assert.equal(h.socket.sent.length, sentBefore, 'unknown target never reaches server');
  h.socket.deliver(selfJoin({ worldDomain: 'mountain', worldRevision: 3 }));
  assert.equal(h.info, null, 'unknown persisted domain is not accepted as an identity join');
  assert.notEqual(h.client.currentStatus, 'connected');
  h.client.close();
});

test('J-A01 dynamic events: chat relayed from roster peers; rejections surfaced', async () => {
  const h = await joinedHarness();
  h.socket.deliver(JSON.stringify({ type: 'join', id: 9, name: '乙' }));
  h.socket.deliver(JSON.stringify({ type: 'chat', id: 9, scope: 'town', text: '你好' }));
  assert.deepEqual(h.chats, [{ id: 9, name: '乙', scope: 'town', text: '你好' }]);
  h.socket.deliver(JSON.stringify({ type: 'fireworks-rejected', reason: 'position' }));
  assert.deepEqual(h.rejections, [{ kind: 'fireworks-rejected', reason: 'position' }]);
  h.client.close();
});

test('J-A01 graceful close: leave frame sent, no reconnect after explicit close', async () => {
  const h = await joinedHarness();
  h.client.close();
  const last = h.socket.sent.at(-1) as string;
  assert.equal(JSON.parse(last).type, 'leave');
  assert.equal(h.client.currentStatus, 'closed');
});

test('J-A01 render mapping: remote entity frame is X=E, Y=H, Z=-N', async () => {
  const h = await joinedHarness();
  h.socket.deliver(JSON.stringify({ type: 'join', id: 9, name: '乙' }));
  h.socket.deliver(snapshotFrame([[9, 2400, 4700, 560, 0, 1]]));
  const actor = h.client.remoteActors()[0]!;
  // Same mapping the candidate host applies (RemoteAvatarHost).
  const entity = new Entity('remote-check');
  entity.setPosition(actor.east, actor.height + 0.85, -actor.north);
  const p = entity.getPosition();
  assert.ok(Math.abs(p.x - 24) < 1e-6 && Math.abs(p.y - 6.45) < 1e-6 && Math.abs(p.z + 47) < 1e-6);
  h.client.close();
});


test('cable repair refreshes a stationary persistent guest foot before the action', async () => {
  const h = await joinedHarness();
  try {
    h.client.sample(true, 524.6, 326.6, 26.14, 0);
    h.client.update(.12);
    for (let i = 0; i < 25; i++) h.tick();
    const before = h.socket.sent.length;
    assert.equal(h.client.sendCableRepair(1, {kind:'strike-rust'}), true);
    const [foot, action] = h.socket.sent.slice(before);
    assert(foot instanceof ArrayBuffer);
    assert.equal(foot.byteLength, presenceRecordBytes);
    assert.ok(typeof action === 'string');
    assert.equal(JSON.parse(action).kind, 'cable-repair');
    // Do not enqueue a second position-dependent action while not ready.
    h.client.sample(true, 524.6, 326.6, 26.14, 0, false);
    const notReady = h.socket.sent.length;
    assert.equal(h.client.sendCableRepair(1, {kind:'strike-rust'}), false);
    assert.equal(h.socket.sent.length, notReady);
  } finally { h.client.close(); }
});

test('only a summit positional release uses the summit wire event; repairs cannot wake line 2',async()=>{
 const h=harness({knownDomains:new Set(["town","summit"])});h.client.connect();await new Promise(r=>setTimeout(r,0));
 try{
  assert.equal(h.client.sendSummitCableRelease(),false);
  h.socket.deliver(selfJoin({worldDomain:'summit'}));
  assert.equal(h.client.currentDomain,'summit');
  h.client.sample(true,326.77,1669.45,800,0);
  const before=h.socket.sent.length;
  assert.equal(h.client.sendCableRepair(2,{kind:'wake',impact:'night-window'}),false);
  assert.equal(h.client.sendSummitCableRelease(),true);
  assert.equal(h.socket.sent.length,before+2);
  assert.ok(h.socket.sent[before] instanceof ArrayBuffer);
  assert.deepEqual(JSON.parse(h.socket.sent[before+1] as string),{type:'event',kind:'cable-release-summit'});
  h.client.sample(true,276.72,696.75,347.065,0);
  assert.equal(h.client.sendCableRepair(2,{kind:'strike-rust'}),true);
  assert.deepEqual(JSON.parse(h.socket.sent.at(-1) as string),{type:'event',kind:'cable-repair',line:2,event:{kind:'strike-rust'}});
  h.client.sample(true,276.72,696.75,347.065,0,false);
  assert.equal(h.client.sendSummitCableRelease(),false);
 }finally{h.client.close()}
});

test('workshop receives only joined upper-line snapshots and clears its visual state on disconnect',async()=>{
 const h=harness(),msg=JSON.stringify({type:'cable-line',line:2,stage:'dormant',version:0,state:{impacts:0}});
 h.client.connect();await new Promise(r=>setTimeout(r,0));
 h.socket.deliver(msg);assert.equal(h.client.getCableLineState(2),undefined);
 h.socket.deliver(selfJoin());h.socket.deliver(msg);assert.equal(h.client.getCableLineState(2)?.impacts,0);
 h.client.close();assert.equal(h.client.getCableLineState(2),undefined);
});

test('reusing a certified foot for four reliable repair actions does not defer the next WS movement',async()=>{
  const h=await joinedHarness();
  try {
    const poses=()=>h.socket.sent.filter(x=>x instanceof ArrayBuffer).length;
    h.client.sample(true,40,40,0,0);h.client.update(0);
    assert.equal(poses(),1);
    for(let i=0;i<4;i++)assert.equal(h.client.sendCableRepair(1,{kind:'strike-rust'}),true);
    assert.equal(poses(),1,'fresh, unchanged foot is not resent for a reliable action');
    assert.equal(h.socket.sent.filter(s=>typeof s==='string'&&JSON.parse(s).kind==='cable-repair').length,4);
    h.client.sample(true,40.2,40,0,0);h.client.update(.05);assert.equal(poses(),1);
    h.tick();h.client.update(.05);assert.equal(poses(),2,'motion publishes at its original 100 ms deadline');
  } finally { h.client.close(); }
});

test('an ordinary ferry click during a pending POLL keeps one revision-bound action for the next request', {timeout:5000}, async()=>{
 const domain='underground/mine-2',id='a'.repeat(32),foot={east:127.45,north:123.8,height:-140,yaw:1.78};
 const messages=[{t:'text',d:selfJoin({worldDomain:domain,worldRevision:4,restoredWorldFoot:foot,undergroundMotionSupported:true})},
  {t:'text',d:JSON.stringify({type:'event',kind:'underground-runtime',state:{
   domainId:domain,domainRevision:4,playerId:id,version:1,
   ferry:{state:'near-docked',revision:3,progress:0},ferryExitReady:false,
   protectedMotion:{locked:false,arrival:null},
  }})}];
 let release:()=>void=()=>{};
 const paths:string[]=[];const sent:Array<{body:{state?:string;events?:Array<{d:string}>}}>=[];let inFlight=0,maxFlight=0;
 const empty=()=>Response.json({messages:[]});
 const client=new FormalPresenceClient({name:'Ferry passenger',origin:'http://127.0.0.1:8090',
  knownDomains:new Set([domain]),visibility:()=> 'visible',
  socketFactory:url=>{const ws=new FakeSocket(url);queueMicrotask(()=>ws.fail());return ws;},
  fetchImpl:async(input,opts)=>{
   const path=new URL(String(input),"http://127.0.0.1:8090").pathname;paths.push(path);
   if(path==='/presence/guest')return new Response(null,{status:204});
   if(path==='/presence/poll/join')return Response.json({session:'same-ferry-session',messages});
   if(path!=='/presence/poll')return new Response(null,{status:204});
   inFlight++;maxFlight=Math.max(maxFlight,inFlight);sent.push({body:JSON.parse(String(opts?.body))});
   if(sent.length===1)await new Promise<void>(resolve=>{release=resolve;});
   inFlight--;
   return empty();
  },
 });
 const wait=async(done:()=>boolean)=>{for(let i=0;i<180&&!done();i++)await new Promise(r=>setTimeout(r,10));assert(done(), JSON.stringify({paths, id:client.id,kind:client.transportKind,status:client.currentStatus,domain:client.currentDomain}));};
 try{
  client.connect();await wait(()=>inFlight===1);
  assert.equal(client.undergroundFerry?.state,'near-docked');
  client.sample(true,foot.east,foot.north,foot.height,foot.yaw);
  const click={action:'ferry',operation:'board',expectedRevision:3};
  assert.equal(client.requestUndergroundFerry(click),true,'the user clicked once while a poll was in flight');
  assert.equal(client.requestUndergroundFerry(click),false,'pending action prevents duplicates');
  assert.equal(sent.length,1,'never start concurrent POLL requests');
  release();await wait(()=>sent.length>=2);
  const packet=sent[1]!.body;
  assert.equal(Buffer.from(packet.state??'','base64').byteLength,12,'send current certified feet on the same poll');
  const actions=packet.events?.map(m=>JSON.parse(m.d)).filter(m=>m.intent?.action==='ferry')??[];
  assert.equal(actions.length,1);
  assert.deepEqual(actions[0],{type:'event',kind:'underground-action',domainRevision:4,sequence:1,intent:click});
  assert.equal(maxFlight,1);
  assert(!client.legacyTransportLocked,'a queued action does not itself give boarding permission');
 }finally{release();client.close();}
});

test('negotiated WS wakes an unused idle pose slot immediately without raising sustained send rate',async()=>{
 for(const optimized of [false,true]){
  const h=harness({candidateMotion:optimized});
  h.client.connect();await new Promise(r=>setTimeout(r,0));
  h.socket.deliver(selfJoin(optimized?{candidateMotion:candidateMotionCapability}:{}));
  try{
   const sends=()=>h.socket.sent.filter(x=>x instanceof ArrayBuffer).length;
   const frame=(ms:number,e:number,yaw=0)=>{h.tick(ms);h.client.sample(true,e,40,12,yaw);h.client.update(ms/1000);};
   frame(0,40);frame(100,40);assert.equal(sends(),1,'idle tick publishes nothing');
   frame(16,40,.03);
   assert.equal(sends(),optimized?2:1,'candidate turns on the next display frame, legacy waits');
   if(optimized){
    for(let k=0;k<5;k++)frame(16,40.1+k*.1,.03);
    assert.equal(sends(),2,'no burst after idle wake');
    frame(21,40.9,.03);assert.equal(sends(),3);
    frame(100,41.1,.03);assert.equal(sends(),4);
    frame(100,41.1,.03);assert.equal(sends(),5,'original final stationary edge');
    frame(100,41.1,.03);assert.equal(sends(),5);
    frame(16,41.2,.03);assert.equal(sends(),6,'subsequent input can rephase another idle slot');
   }else{frame(84,40,.03);assert.equal(sends(),2);}
  }finally{h.client.close();}
 }
});
test('early idle wake still honors WS backlog and retries unsupported input only at the normal tick',async()=>{
 let certify=0,ready=true;
 const h=harness({candidateMotion:true,certifyOutgoingFoot:(_domain,foot)=>{certify++;return ready?foot:undefined;}});
 h.client.connect();await new Promise(r=>setTimeout(r,0));h.socket.deliver(selfJoin({candidateMotion:candidateMotionCapability}));
 try{
  const sends=()=>h.socket.sent.filter(x=>x instanceof ArrayBuffer).length;
  const frame=(ms:number,e:number)=>{h.tick(ms);h.client.sample(true,e,40,12,0);h.client.update(ms/1000);};
  frame(0,40);frame(100,40);assert.equal(sends(),1);
  const checked=certify;
  h.socket.bufferedAmount=1025;frame(16,40.1);
  assert.equal(certify,checked,'no collision certification behind WS backpressure');
  h.socket.bufferedAmount=0;ready=false;frame(16,40.2);
  assert.equal(certify,checked+1);assert.equal(sends(),1);
  for(let k=0;k<4;k++)frame(16,40.3+k*.1);
  assert.equal(certify,checked+1,'failure cannot repeat expensive certification every frame');
  ready=true;frame(6,41);assert.equal(sends(),2);
 }finally{h.client.close();}
});

test('one pump reset press during in-flight POLL sends only after the same live response', {timeout:5000}, async()=>{
 const domain='underground/mine-2',id='a'.repeat(32),foot={east:127.62,north:156,height:-140,yaw:4.02};
 const messages=[{t:'text',d:selfJoin({worldDomain:domain,worldRevision:4,restoredWorldFoot:foot,undergroundMotionSupported:true})},
  {t:'text',d:JSON.stringify({type:'event',kind:'underground-runtime',state:{
   domainId:domain,domainRevision:4,playerId:id,version:1,protectedMotion:{locked:false,arrival:null},
   riverWater:{nightOrdinal:0,phase:'rise',baseLevel:'high',pumpOffset:-1,level:'mid'},pumpOwnPickaxe:true,undergroundStamina:80,
   pump:{snapshot:{revision:17,stage:'blockage-cleared',water:.5,pumpedMs:5200,repairHits:3,repairedJams:0},passageOpen:true,ferryRunning:true},
  }})}];
 let release:()=>void=()=>{},inFlight=0,maxFlight=0;
 const sent:Array<{state?:string;events?:Array<{d:string}>}>=[];
 const client=new FormalPresenceClient({name:'Pump repairer',origin:'http://127.0.0.1:8090',knownDomains:new Set([domain]),visibility:()=> 'visible',
  socketFactory:url=>{const ws=new FakeSocket(url);queueMicrotask(()=>ws.fail());return ws;},
  fetchImpl:async(input,opts)=>{
   const path=new URL(String(input),"http://127.0.0.1:8090").pathname;
   if(path==='/presence/guest')return new Response(null,{status:204});
   if(path==='/presence/poll/join')return Response.json({session:'same-pump-session',messages});
   if(path!=='/presence/poll')return new Response(null,{status:204});
   inFlight++;maxFlight=Math.max(maxFlight,inFlight);sent.push(JSON.parse(String(opts?.body)));
   if(sent.length===1)await new Promise<void>(resolve=>{release=resolve;});
   inFlight--;return Response.json({messages:[]});
  },
 });
 const wait=async(done:()=>boolean)=>{for(let i=0;i<180&&!done();i++)await new Promise(r=>setTimeout(r,10));assert(done());};
 try{
  client.connect();await wait(()=>inFlight===1);assert.equal(client.undergroundPump?.stage,'blockage-cleared');
  client.sample(true,foot.east,foot.north,foot.height,foot.yaw);
  const click={action:'pump',role:'reset-lever',hold:false,expectedRevision:17};
  assert.equal(client.requestUndergroundPump(click),true);
  assert.equal(client.requestUndergroundPump(click),false,'only one queued deliberate press');
  assert.equal(sent.length,1);release();await wait(()=>sent.length>=2);
  const packet=sent[1]!;assert.equal(Buffer.from(packet.state??'','base64').byteLength,12);
  const actions=packet.events?.map(m=>JSON.parse(m.d)).filter(m=>m.intent?.action==='pump')??[];
  assert.equal(actions.length,1);assert.deepEqual(actions[0],{type:'event',kind:'underground-action',domainRevision:4,sequence:1,intent:click});
  assert.equal(maxFlight,1);assert.equal(client.undergroundPump?.stage,'blockage-cleared','client press grants no repair');
 }finally{release();client.close();}
});
test('D07 candidate wire requires advertised authenticated domain and monotonic accepted snapshot before one press',async()=>{
 const h=harness({knownDomains:new Set(['weiyang-hub'])});h.client.connect();await new Promise(r=>setTimeout(r,10));
 const view=()=>h.client.d07Joint;
 const packet={domain:'weiyang-hub',domainRevision:7,revision:1,phase:'balanced',left:0,right:0,offer:'open'};
 const event=(p:unknown,version:number)=>JSON.stringify({type:'event',kind:'d07-joint-runtime',state:p,version});
 try{
  h.socket.deliver(selfJoin({worldDomain:'weiyang-hub',worldRevision:7}));
  h.socket.deliver(event(packet,1));assert(!h.client.nativeD07CandidateSupported);assert(!view());
  h.socket.deliver(selfJoin({worldDomain:'weiyang-hub',worldRevision:7,nativeD07CandidateSupported:true}));
  assert(h.client.nativeD07CandidateSupported);
  h.socket.deliver(event({...packet,domainRevision:6},2));assert(!view());
  h.socket.deliver(event(packet,3));assert.deepEqual(view(),packet);
  h.socket.deliver(event({...packet,phase:'open',left:20,right:20,offer:undefined},4));
  assert.equal(view()?.phase,'balanced','same authority revision cannot invent an open pose');
  h.socket.deliver(event({...packet,revision:0},2));assert.equal(view()?.revision,1);
  h.client.sample(true,256.4,295.53,-6,0);
  assert(!h.client.requestD07Joint({action:'open',expectedRevision:0}));
  assert(h.client.requestD07Joint({action:'open',expectedRevision:1}));
  const sent=h.socket.sent.filter(x=>typeof x==='string').map(x=>JSON.parse(x as string)).filter(x=>x.kind==='d07-joint-action');
  assert.deepEqual(sent,[{type:'event',kind:'d07-joint-action',domainRevision:7,intent:{action:'open',expectedRevision:1}}]);
  assert.equal(view()?.phase,'balanced','client press cannot publish open state');
  h.tick(2001);assert(!view());assert(!h.client.requestD07Joint({action:'open',expectedRevision:1}));
 }finally{h.client.close();}
});
test('D07 stationary heartbeat is one per second only for the private active actuator owner',async()=>{
 const h=harness({knownDomains:new Set(['weiyang-hub'])});h.client.connect();await new Promise(r=>setTimeout(r,10));
 const count=()=>h.socket.sent.filter(x=>typeof x!=='string').length;
 const advance=(n:number)=>{for(let i=0;i<n;i++){h.tick(100);h.client.update(.101);}};
 const packet={domain:'weiyang-hub',domainRevision:7,revision:1,phase:'opening',left:1,right:0};
 const send=(p:unknown,version:number)=>h.socket.deliver(JSON.stringify({type:'event',kind:'d07-joint-runtime',state:p,version}));
 try{
  h.socket.deliver(selfJoin({worldDomain:'weiyang-hub',worldRevision:7,nativeD07CandidateSupported:true}));
  h.client.sample(true,256.4,295.53,-6,0);advance(1);const initial=count();assert(initial>0);
  send(packet,1);advance(12);assert.equal(count(),initial,'another guest cannot create stationary traffic');
  send({...packet,revision:2,left:2,actuating:true},2);advance(1);assert.equal(count(),initial+1);
  advance(9);assert.equal(count(),initial+1,'no burst while standing');
  send({...packet,revision:3,left:3,actuating:true},3);advance(1);assert.equal(count(),initial+2);
  send({...packet,revision:4,left:20,right:20,phase:'open'},4);advance(20);assert.equal(count(),initial+2,'only active owner refreshes');
 }finally{h.client.close();}
});test('D09 fleet epoch and join serial reject regressions before an authorized press',async()=>{
 const h=harness({knownDomains:new Set(['weiyang-hub'])});h.client.connect();await new Promise(r=>setTimeout(r,10));
 const join=()=>selfJoin({worldDomain:'weiyang-hub',worldRevision:7,nativeD07CandidateSupported:true,nativeD07ServiceCandidateSupported:true,nativeD09FleetCandidateSupported:true});
 const event=(p:unknown,version:number)=>h.socket.deliver(JSON.stringify({type:'event',kind:'d09-fleet-runtime',state:p,version}));
 const base={domain:'weiyang-hub',domainRevision:7,epoch:5,ship:'expedition',pending:true,ready:false,gate:null};
 const ready={...base,pending:false,ready:true,gate:{domain:'weiyang-hub',domainRevision:7,ship:'expedition',phase:'closed',step:0,revision:12,offer:'open',actuating:false}};
 try{
  h.socket.deliver(join());const serial=h.client.nativeD09FleetJoinSerial;
  event(base,1);assert(h.client.d09Fleet?.pending);event(ready,2);assert(h.client.d09Fleet?.ready);
  event(base,3);assert(h.client.d09Fleet?.ready,'same-epoch readiness cannot regress even with larger packet version');
  event({...ready,epoch:4},4);assert.equal(h.client.d09Fleet?.epoch,5);
  event({...ready,ship:'escort',gate:{...ready.gate,ship:'escort'}},5);assert.equal(h.client.d09Fleet?.ship,'expedition');
  event({...ready,gate:{...ready.gate,revision:11}},6);assert.equal(h.client.d09Fleet?.gate?.revision,12);
  h.client.sample(true,274,434.12,-5.93,0);
  assert(!h.client.requestD09Fleet({ship:'expedition',epoch:4,action:'open',expectedRevision:12}));
  assert(h.client.requestD09Fleet({ship:'expedition',epoch:5,action:'open',expectedRevision:12}));
  h.socket.deliver(join());assert(h.client.nativeD09FleetJoinSerial>serial);const view=()=>h.client.d09Fleet;assert(!view());
  event({...ready,epoch:1,gate:{...ready.gate,revision:0}},1);assert.equal(view()?.epoch,1);assert.equal(view()?.gate?.revision,0);
 }finally{h.client.close();}
});
