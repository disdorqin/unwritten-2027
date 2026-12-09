/** Real WS and POLL over the original Presence server/ledger.
 * The cable resolver is an explicit fixture, not mounted route certification. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {FormalPresenceClient,type SelfJoinInfo,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {createCableTransportBridge} from '../../src/client/engine/network/cable-transport-bridge';
const start={east:223,north:180,height:12,yaw:0},landing={east:230,north:180,height:12,yaw:0};
async function until(f:()=>boolean,ms=8000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(20);}throw Error('wait timed out');}
test('cable bridge rejects stale/foreign frames and keeps lock through ambiguous exit',{timeout:3000},async()=>{
 let recovery=0;const messages:any[]=[];
 const b=createCableTransportBridge(s=>{messages.push(JSON.parse(s));return true;},()=>recovery++,()=>true,250);
 assert(b.join('town',2,true,null));
 const go=b.request('board',1,0,true,true);assert(b.locked());assert.equal(messages.length,1);
 const ride={rideId:'a'.repeat(32),domain:'town',domainRevision:2,line:1,cabin:0,boardedAt:100,rideEpochMs:100};
 const reply={type:'cable-ride-result',kind:'accepted',requestId:messages[0].requestId,action:'board',line:1,cabin:0,ride};
 assert.equal(b.receiveResult({...reply,ride:{...ride,domainRevision:3}}),false);
 assert(b.receiveResult(reply));assert.equal((await go).kind,'accepted');
 const state={rideId:ride.rideId,domainId:'town',domainRevision:2,version:1,foot:start};
 assert(b.receiveRuntime(state));assert(!b.receiveRuntime({...state,foot:landing}));assert(!b.receiveRuntime({...state,version:2,rideId:'b'.repeat(32)}));
 assert.equal(b.presentation()?.east,start.east);
 const exit=b.request('exit',1,0,true,false);assert(b.locked());
 assert.equal((await exit).kind,'unavailable');assert.equal(recovery,1);assert(b.locked());
 b.disconnect();assert(b.locked());assert(b.join('town',2,true,null,landing));assert(!b.locked());assert.equal(b.presentation(),undefined);
});
for(const pollOnly of [false,true])test('actual durable cable board/restore/exit '+(pollOnly?'POLL':'WS'),{timeout:30000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-d-cable-'));let car={...start,height:20},boards=0,exits=0;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:createAnonymousGuestLedger(dir,{secureCookie:false}),worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mountain',domainId:'mountain'}],clientLedGuestMotion:true,
 mountedGuestMotion:{initialFoot:start,supportsStep:()=>true,supportsAirStep:()=>false},
 readCableStationScene:(domain,foot)=>domain==='town'&&Math.abs(foot.east-start.east)<2?{line:1,epoch:5,cabins:([0,1] as const).map(cabin=>({cabin,east:car.east+3*cabin,north:car.north,height:car.height}))}:undefined,
 readCableDockOffer:(domain,revision,_foot,ride)=>({domain,revision,action:ride?'exit':'board',line:1,cabin:0,anchor:ride?landing:start}),
 resolveCableRidePose:()=>car,
 resolveCableRideRequest:async r=>{if(r.action==='board'){boards++;assert.equal(r.acceptedFoot.east,start.east);await delay(70);return {kind:'accepted',rideEpochMs:123};}exits++;assert.equal(r.acceptedFoot.height,car.height);return {kind:'accepted',landing};}
 });
 const origin='http://127.0.0.1:'+server.address().port;let cookie='',info:SelfJoinInfo|undefined,permit=false,uploads=0;
 const sockets:WebSocket[]=[];
 const client=new FormalPresenceClient({name:'D-cable',origin,knownDomains:new Set(['town','mountain']),visibility:()=> 'visible',allowCableRide:()=>permit,
 fetchImpl:async(input,init)=>{const headers=new Headers(init?.headers);if(cookie)headers.set('cookie',cookie);if(typeof init?.body==='string'&&JSON.parse(init.body||'{}').state)uploads++;const r=await fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0]!;return r;},
 socketFactory:url=>{if(pollOnly)throw Error('force poll');const ws=new WebSocket(url,{headers:{cookie}});sockets.push(ws);const raw=ws.send.bind(ws);ws.send=((data:any,...args:any[])=>{if(typeof data!=='string')uploads++;return raw(data,...args as []);}) as typeof ws.send;return ws as unknown as WebSocketLike;},
 onSelfJoin:i=>{info=i;}
 });
 const sample=(p= start)=>{client.sample(true,p.east,p.north,p.height,p.yaw);client.update(.6);};
 try{
 client.connect();await until(()=>!!info);assert.equal(client.transportKind,pollOnly?'poll':'ws');sample();
 assert.equal((await client.requestCableRide('board',1,0)).kind,'unavailable');assert.equal(boards,0);
 await until(()=>client.cableDockOffer?.action==='board');assert.deepEqual(client.cableDockOffer?.anchor,start);assert.equal(boards,0);
 await until(()=>client.cableStationScene?.cabins.length===2);
 assert.deepEqual(client.cableStationScene?.cabins.map(c=>c.east),[start.east,start.east+3]);
 assert.equal(client.legacyTransportLocked,false);assert(!Boolean(client.cableRideState.ride));
 permit=true;const boarding=client.requestCableRide('board',1,0);assert(client.legacyTransportLocked);assert.equal((await boarding).kind,'accepted');
 await until(()=>client.legacyTransportPresentation?.height===20);const before=uploads;
 for(let i=0;i<4;i++){sample({...start,east:250+i});await delay(150);}assert.equal(uploads,before);
 assert.equal((await client.requestWorldDomainTransfer('mountain')).kind,'rejected');
 car={...car,height:24};await until(()=>client.legacyTransportPresentation?.height===24);
 const rideId=client.cableRideState.ride?.rideId,oldCookie=cookie,prior=info;
 client.recoverAuthority();await until(()=>info!==prior&&!!client.cableRideState.ride);
 assert.equal(cookie,oldCookie);assert.equal(client.cableRideState.ride?.rideId,rideId);assert(client.legacyTransportLocked);
 assert.equal((await client.requestCableRide('exit',2,0)).kind,'unavailable');
 await until(()=>client.cableDockOffer?.action==='exit');assert.deepEqual(client.cableDockOffer?.anchor,landing);
 const old=info;assert.equal((await client.requestCableRide('exit',1,0)).kind,'accepted');
 await until(()=>info!==old&&!client.legacyTransportLocked);assert.deepEqual(info?.restoredWorldFoot,landing);
 sample(landing);await until(()=>uploads>before);assert.equal(boards,1);assert.equal(exits,1);
 console.log('D_CABLE_REAL '+JSON.stringify({transport:pollOnly?'poll':'ws',boards,exits,rideRestored:true,motionFrozen:true,exit:info?.restoredWorldFoot,fixture:true}));
 }finally{client.close();for(const s of sockets)s.terminate();await server.close();await rm(dir,{recursive:true,force:true});}
});

test('rejected stationary exit preserves the confirmed car without another runtime frame',async()=>{
 const messages:any[]=[];let recovery=0;
 const b=createCableTransportBridge(s=>{messages.push(JSON.parse(s));return true},()=>recovery++,()=>true);
 const ride={rideId:'e'.repeat(32),line:1,cabin:0,domain:'town',domainRevision:0,boardedAt:10,rideEpochMs:5};
 assert(b.join('town',0,true,ride,start));
 const frame={rideId:ride.rideId,domainId:'town',domainRevision:0,version:4,foot:start};
 assert(b.receiveRuntime(frame));
 const before=b.cabinView();assert(before);
 const exit=b.request('exit',1,0,true,false);
 assert.equal(b.cabinView(),before);assert(b.locked());
 assert(b.receiveResult({type:'cable-ride-result',requestId:messages[0].requestId,action:'exit',line:1,cabin:0,kind:'rejected',reason:'not-at-clear-dock',ride}));
 assert.equal((await exit).kind,'rejected');assert.equal(b.cabinView(),before);assert(b.locked());assert.equal(recovery,0);
 const accepted=b.request('exit',1,0,true,false);
 assert(b.receiveResult({type:'cable-ride-result',requestId:messages[1].requestId,action:'exit',line:1,cabin:0,kind:'accepted',ride:null,landing}));
 assert.equal((await accepted).kind,'accepted');assert.equal(b.cabinView(),undefined);assert.equal(recovery,1);assert(b.locked());
 b.disconnect();assert.equal(b.cabinView(),undefined);
});

test('an occupied upper cabin is V only, uses server world ENH once and leaves passenger yaw unchanged',()=>{
 const b=createCableTransportBridge(()=>true,()=>{},()=>true);
 const ride={rideId:'f'.repeat(32),line:2,cabin:1,domain:'summit',domainRevision:3,boardedAt:20,rideEpochMs:10};
 const foot={east:286,north:686,height:347,yaw:0};
 assert(b.join('summit',3,true,ride,foot));assert.equal(b.cabinView(),undefined);
 const s={rideId:ride.rideId,domainId:'summit',domainRevision:3,version:4,foot,carView:{heading:-1.2,doorOpen:false}};
 assert(b.receiveRuntime(s));assert.deepEqual(b.cabinView(),{rideId:ride.rideId,line:2,cabin:1,...foot,...s.carView});assert.equal(b.presentation()?.yaw,0);
 assert(!b.receiveRuntime({...s,carView:{heading:1,doorOpen:true}}));
 assert(b.receiveRuntime({...s,version:5,carView:{heading:1,doorOpen:true}}));assert(b.cabinView()?.doorOpen);
 assert(b.receiveRuntime({...s,version:6,carView:{heading:NaN,doorOpen:true}}));assert.equal(b.cabinView(),undefined);
 assert(b.receiveRuntime({...s,version:7}));b.disconnect();assert.equal(b.cabinView(),undefined);
});

test('two ordinary guests share empty cars across WS/POLL; old clients get no new packets and nobody gains a ride',{timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-station-'));let visible=true,step=0,boards=0;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:createAnonymousGuestLedger(dir,{secureCookie:false}),worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:start,supportsStep:()=>true},
  readCableDockOffer:()=>undefined,resolveCableRideRequest:()=>{boards++;return {kind:'rejected',reason:'closed'};},
  readCableStationScene:(d,f)=>visible&&d==='town'&&Math.abs(f.east-start.east)<2?{line:1,epoch:4,cabins:([0,1] as const).map(cabin=>({cabin,east:step+cabin+223,north:180,height:12}))}:undefined});
 const origin='http://127.0.0.1:'+server.address().port;const clients:FormalPresenceClient[]=[],sockets:WebSocket[]=[];
 const packets:number[][]=[[],[],[]];let ready=0;
 try{
  for(const i of [0,1,2]){
   let cookie='';const c=new FormalPresenceClient({name:'station-'+i,origin,knownDomains:new Set(['town']),visibility:()=> 'visible',...(i!==2?{allowCableRide:()=>false}:{}),
    fetchImpl:async(input,init)=>{const h=new Headers(init?.headers);if(cookie)h.set('cookie',cookie);const r=await fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers:h});const v=r.headers.get('set-cookie');if(v)cookie=v.split(';')[0]!;return r;},
    socketFactory:url=>{if(i===1)throw Error('force POLL');const s=new WebSocket(url,{headers:{cookie}});sockets.push(s);s.on('message',(m,b)=>{if(!b&&String(m).includes('"kind":"cable-station-view"'))packets[i].push(Buffer.byteLength(String(m)));});return s as unknown as WebSocketLike;},onSelfJoin:()=>ready++});
   clients.push(c);c.connect();
  }
  await until(()=>ready===3);for(const c of clients){c.sample(true,start.east,start.north,start.height,0);c.update(.6);}
  await until(()=>clients[0].cableStationScene?.cabins[0].east===223&&clients[1].cableStationScene?.cabins[0].east===223);
  step=1;await until(()=>clients[0].cableStationScene?.cabins[0].east===224&&clients[1].cableStationScene?.cabins[0].east===224);
  for(const c of clients){assert(!c.legacyTransportLocked);assert(!c.cableRideState.ride);assert.equal((await c.requestCableRide('board',1,0)).kind,'unavailable');}
  visible=false;await until(()=>!clients[0].cableStationScene&&!clients[1].cableStationScene);
  const count=packets[0].length;await delay(800);assert.equal(packets[0].length,count);
  assert.equal(boards,0);assert.equal(clients[2].cableStationScene,undefined);assert.deepEqual(packets[2],[]);assert.ok(count>=2&&Math.max(...packets[0])<=512);
  console.log('STATION_VIEW',JSON.stringify({wireBytes:packets[0],unnegotiatedPackets:packets[2].length,boards}));
 }finally{clients.forEach(c=>c.close());sockets.forEach(s=>s.terminate());await server.close();await rm(dir,{recursive:true,force:true});}
});

test('observer wire rejects swapped/duplicate cars, wrong domain, mismatched orientation and malformed coordinates',async()=>{
 const {isCableStationScene}=await import('../../src/shared/cable-ride');
 const cabins=([0,1] as const).map(cabin=>({cabin,east:301,north:680,height:347,carView:{heading:0,doorOpen:true}}));
 const scene={line:2,epoch:42,cabins};
 assert.equal(Boolean(isCableStationScene(scene,'summit')),true);assert.equal(Boolean(isCableStationScene(scene,'town')),false);
 for(const bad of [{...scene,epoch:-1},{...scene,cabins:[cabins[1],cabins[1]]},{...scene,cabins:[{...cabins[0],height:NaN},cabins[1]]},{...scene,cabins:[{...cabins[0],carView:null},cabins[1]]}])assert(!isCableStationScene(bad,'summit'));
 assert(!isCableStationScene({...scene,line:1},'town')); // lower original has no moving door
});
