import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../src/presence/server';
import {createAnonymousGuestLedger} from '../src/presence/anonymous-guest-ledger';
import {createInterlayerFileStore,createInterlayerTransport,type MountedUndergroundRuntime,type UndergroundContext} from '../src/presence/underground-interlayer-transport';
import {composeMountedUndergroundRuntimes} from '../src/presence/mounted-cable-policy';
import {undergroundDepartureIntent} from '../src/shared/underground-protected-wire';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {r30InterlayerLiftSite} from '../tools/voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
import {RECORD_BYTES} from '../src/presence/protocol';
test('prepared departure dispatch is synchronous to the sole original transport owner, without unrelated async handlers',async()=>{
 const upper='underground/mine',lower='underground/mine-2',id='a'.repeat(32),foot={east:10,north:10,height:-90,yaw:0};
 const c:UndergroundContext={principalId:id,domainId:upper,domainRevision:1,foot,now:100};
 let unrelated=0,saves=0;
 const lift=createInterlayerTransport({store:{load:()=>undefined,save:()=>{saves++;}},now:()=>100,checkpoint:()=>({domain:upper,revision:1,foot}),certify:()=>true,departure:()=>({...foot,height:-130})});
 const decoy:MountedUndergroundRuntime={async action(){unrelated++;await Promise.resolve();return false;},snapshot:()=>({}),blocksMotion:()=>false,allowsTransfer:()=>true};
 const runtime=composeMountedUndergroundRuntimes(decoy,lift.runtime)!;
 const offer={...runtime.protectedDepartures!(c)[0]!,sourceFoot:foot};
 const intent=undergroundDepartureIntent(offer);
 assert.equal(await runtime.action(c,intent,1,{...offer,mode:'call'}),false);
 assert.equal(await composeMountedUndergroundRuntimes(lift.runtime,lift.runtime)!.action(c,intent,1,offer),false);
 assert.equal(saves,0);
 const result=runtime.action(c,intent,2,offer);
 assert.equal(saves,1,'durable owner must allocate before returning control to another request');
 assert.equal(unrelated,0);assert.equal(lift.ride()?.riderId,id);assert.equal(await result,true);
 assert.equal(await runtime.action(c,intent,3,offer),false,'stale offer cannot allocate twice');
 assert.equal(saves,1);assert.equal(unrelated,0);
 assert.equal(await runtime.action(c,{action:'other'},4),false);assert.equal(unrelated,1,'legacy dispatch remains compatible');
});
test('actual interlayer cabin: authenticated WS, durable trip, premature denial, restart, arrival and return',{timeout:90000},async()=>{
 const epoch=1795850000000;let now=epoch;
 const upper=r30InterlayerLiftSite.upper,lower=r30InterlayerLiftSite.lower;
 const dir=await mkdtemp(join(tmpdir(),'unwritten-lift-'));
 const water=createUndergroundWaterState({dawnEpoch:epoch,now:()=>now});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 let ledger:ReturnType<typeof createAnonymousGuestLedger>,host:ReturnType<typeof createMountedPresenceUnderground>,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
 let ws:WebSocket|undefined;
 let frames:any[]=[];
 const wait=async(f:()=>any)=>{for(let i=0;i<350;i++){const v=f();if(v!==undefined)return v;await new Promise(r=>setTimeout(r,12));}throw Error('frame timeout '+JSON.stringify(frames.slice(-6)));};
 const url=()=> 'http://127.0.0.1:'+server!.address().port;
 async function boot(){
  ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
  host=createMountedPresenceUnderground({road,water,interlayer:{store:createInterlayerFileStore(dir),checkpoint:ledger.checkpointForPrincipal,now:()=>now}});
  assert.ok(host?.transport);
  const authority=host;
  server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mountain',domainId:'mountain'}],wallNow:()=>now,ceremonyStartAt:0,anonymousGuest:ledger,
   mountedGuestMotion:{initialFoot:{east:1,north:1,height:1,yaw:0},supportsStep:authority.supportsStep},
   undergroundRuntime:composeMountedUndergroundRuntimes({async action(){await Promise.resolve();return false;},snapshot:()=>({}),blocksMotion:()=>false,allowsTransfer:()=>true},authority.transport!.runtime),
   resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[authority.transfer,authority.transport!.transfer]})});
 }
 async function seed(domainId:string,foot:{east:number;north:number;height:number}){
  const issue=await fetch(url()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  assert.equal(issue.status,204);const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
  // Test-only durable fixture at a real boarding floor. No production grant.
  const owner={},auth=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(auth);
  assert.ok(ledger.commit(auth.principal,owner,auth.checkpoint,{domain:domainId,revision:1,foot:{...foot,yaw:0}}));
  ledger.release(auth.principal,owner);return cookie;
 }
 async function connect(cookie:string){
  frames=[];ws=new WebSocket(url().replace('http:','ws:')+'/presence',{headers:{cookie}});
  ws.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'lift-fixture'}));
  return wait(()=>frames.find(f=>f.self));
 }
 async function close(){if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;}await server?.close();server=undefined;host?.dispose();host=undefined;}
 function sendPose(domainId:string,foot:{east:number;north:number;height:number},seq:number){
  const d=defaultPresenceWorldDomains.find(d=>d.id===domainId)!,p=worldFootToPresenceLocal(d,foot)!;
  const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(Math.round(p.east*100),2);b.writeUInt16LE(Math.round(p.north*100),4);b.writeUInt16LE(Math.round(p.height*100),6);b.writeUInt16LE(seq,10);ws!.send(b);
 }
 const runtime=()=>frames.filter(f=>f.kind==='underground-runtime').at(-1)?.state;
 function depart(revision:number,targetDomain:string,sequence:number,expectedDeparture?:unknown){ws!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence,intent:{action:'lift',operation:'depart',targetDomain},...(expectedDeparture?{expectedDeparture}:{})}));}
 async function cross(targetDomain:string,requestId:string){ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',targetDomain,requestId}));return wait(()=>frames.find(f=>f.requestId===requestId));}
 try{
  await boot();const cookie=await seed(upper.domainId,upper.foot),other=await seed(upper.domainId,upper.foot);
  const hello=await connect(cookie);assert.equal(hello.worldDomain,upper.domainId);assert.equal(hello.undergroundMotionSupported,true);
  sendPose(upper.domainId,upper.foot,1);await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
  const first=await wait(()=>runtime()?.lift?.lowerOpeningCertified?runtime():undefined);assert.equal(first.lift.receipt,undefined);assert.deepEqual(first.protectedMotion,{locked:false,arrival:null});
  assert.equal((await cross(lower.domainId,'lift-no-receipt-01')).kind,'rejected');
  const offer=first.departures.find((a:any)=>a.kind==='lift');assert.equal(offer.mode,'board');assert.equal(offer.targetDomain,lower.domainId);
  assert.ok(Math.hypot(offer.foot.east-lower.foot.east,offer.foot.north-lower.foot.north,offer.foot.height-lower.foot.height)<.001);
  depart(1,lower.domainId,1,{...offer,mode:'call'});
  const denied=await wait(()=>runtime()?.departureAck?.sequence===1?runtime():undefined);
  assert.equal(denied.departureAck.accepted,false);assert.equal(denied.lift.receipt,undefined);
  depart(1,lower.domainId,2,offer);
  const accepted=await wait(()=>runtime()?.lift?.receipt);assert.equal(accepted.travelMs,25000);assert.deepEqual(runtime().protectedMotion,{locked:true,arrival:null});assert.deepEqual(runtime().departureAck,{sequence:2,domainRevision:1,accepted:true});assert.deepEqual(runtime().departures,[]);
  assert.equal((await cross(lower.domainId,'lift-too-early-01')).kind,'rejected');
  now+=10000;await close();await boot();
  const otherHello=await connect(other);assert.equal(otherHello.worldRevision,1);
  sendPose(upper.domainId,upper.foot,1);await wait(()=>runtime());
  depart(1,lower.domainId,1);await new Promise(r=>setTimeout(r,150));assert.equal(runtime().lift.receipt,undefined);assert.deepEqual(runtime().protectedMotion,{locked:false,arrival:null});
  assert.equal((await cross(lower.domainId,'lift-steal-00001')).kind,'rejected');
  await close();await boot();
  const resumed=await connect(cookie);assert.equal(resumed.worldDomain,upper.domainId);
  assert.deepEqual(await wait(()=>runtime()?.lift?.receipt),accepted);
  now+=15000;
  const preview=await wait(()=>runtime()?.protectedMotion?.arrival??undefined);
  assert.equal(preview.kind,'lift');assert.equal(preview.tripId,accepted.id);assert.equal(preview.targetDomain,lower.domainId);
  const landed=await cross(lower.domainId,'lift-arrive-0001');assert.equal(landed.kind,'accepted',JSON.stringify(landed));
  assert.equal(landed.revision,2);assert.deepEqual(landed.landing,preview.foot);
  assert.ok(Math.hypot(landed.landing.east-lower.foot.east,landed.landing.north-lower.foot.north,landed.landing.height-lower.foot.height)<.001);
  const returnOffer=await wait(()=>runtime()?.departures?.find((a:any)=>a.kind==='lift'&&a.targetDomain===upper.domainId));
  depart(2,upper.domainId,1,returnOffer); // new connection, original sequence starts fresh
  const up=await wait(()=>{const r=runtime()?.lift?.receipt;return r&&r.id>accepted.id?r:undefined;});
  assert.equal(up.fromDomain,lower.domainId);
  now+=25000;
  const back=await wait(()=>runtime()?.protectedMotion?.arrival?.tripId===up.id?runtime().protectedMotion.arrival:undefined);
  assert.equal(back.targetDomain,upper.domainId);
  const returned=await cross(upper.domainId,'lift-return-0001');assert.equal(returned.kind,'accepted',JSON.stringify(returned));assert.equal(returned.revision,3);assert.deepEqual(returned.landing,back.foot);
  await close();await boot();
  const restored=await connect(cookie);assert.equal(restored.worldDomain,upper.domainId);assert.equal(restored.worldRevision,3);
  assert.equal((await wait(()=>runtime())).lift.receipt,undefined);
  console.log('real shaft geometry, authenticated private receipt, restart, contention, early denial, both dock CAS and durable return passed');
 }finally{await close();await rm(dir,{recursive:true,force:true});}
});
