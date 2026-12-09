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

test('an occupied upper cabin is V only, uses server world ENH once and leaves passenger yaw unchanged',()=>{
 const b=createCableTransportBridge(()=>true,()=>{},()=>true);
 const ride={rideId:'f'.repeat(32),line:2,cabin:1,domain:'summit',domainRevision:3,boardedAt:20,rideEpochMs:10};
 const foot={east:286,north:686,height:347,yaw:0};
 assert(b.join('summit',3,true,ride,foot));assert.equal(b.cabinView(),undefined);
 const s={rideId:ride.rideId,domainId:'summit',domainRevision:3,version:4,foot,carView:{heading:-1.2,doorOpen:false}};
 assert(b.receiveRuntime(s));assert.deepEqual(b.cabinView(),{rideId:ride.rideId,cabin:1,...foot,...s.carView});assert.equal(b.presentation()?.yaw,0);
 assert(!b.receiveRuntime({...s,carView:{heading:1,doorOpen:true}}));
 assert(b.receiveRuntime({...s,version:5,carView:{heading:1,doorOpen:true}}));assert(b.cabinView()?.doorOpen);
 assert(b.receiveRuntime({...s,version:6,carView:{heading:NaN,doorOpen:true}}));assert.equal(b.cabinView(),undefined);
 assert(b.receiveRuntime({...s,version:7}));b.disconnect();assert.equal(b.cabinView(),undefined);
});
