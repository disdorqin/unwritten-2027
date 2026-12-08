/** Exact C source bed and original LocalWalkSim. Registry below is a scoped
 * test fixture of the future admitted owner, NOT an entry grant. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createOriginalFirstShaftSupport,verifyOriginalFirstShaftSupport,originalFirstShaftSupportPin} from '../../src/client/engine/physics/original-first-shaft';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import {firstFallPool,firstFallBed,firstFallPoolOwner,isFirstFallWater,isFirstFallBed,certifyFirstFallBed,idleFirstFallInput} from '../../src/client/engine/world/first-fall-landing';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {createUndergroundWaterState} from '../../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {FormalPresenceClient,type SelfJoinInfo,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
const chunk='original-first-pool-fixture';
const poolV={level:0,uri:'/models/world-v4/legacy/original-first-shaft-r1/pool-rail-wreck.glb',sha256:'dce60b78d362ed53df2134c5a2f3522e8c405b3f4cd30bcfa501f4a143961464',byteLength:36692};
function registry():CompiledRegistry{
 const a={assetId:'old-pool',kind:'fixed-static',revision:'r1',visual:{lods:[poolV],materialFamily:'legacy'},collision:{uri:'fixture',supportRequired:true}};
 return {schemaVersion:1,domainId:'world',sharedAssets:{[a.assetId]:a},chunks:[{chunkId:chunk,domainId:firstFallPool.domainId,bounds:{min:[-122,185,-92],max:[-116,193,-89]},assetIds:[a.assetId],instances:[{instanceId:'old-pool-01',assetId:a.assetId,chunkId:chunk,domainId:firstFallPool.domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]}]};
}
test('original first-fall owner selection is exact and excludes duplicate/translated/review resources',()=>{
 const r=registry();assert.equal(firstFallPoolOwner(r),chunk);assert.equal(isFirstFallWater(firstFallPool.domainId,firstFallPool),true);
 assert.equal(isFirstFallWater('west',firstFallPool),false);assert.equal(isFirstFallWater(firstFallPool.domainId,{...firstFallPool,height:-90.02}),false);
 const duplicate=structuredClone(r);duplicate.chunks[0]!.instances.push({...duplicate.chunks[0]!.instances[0]!,instanceId:'dup'});assert.equal(firstFallPoolOwner(duplicate),undefined);
 const shifted=structuredClone(r);shifted.chunks[0]!.instances[0]!.transform.position=[.001,0,0];assert.equal(firstFallPoolOwner(shifted),undefined);
 const wrong=structuredClone(r);wrong.sharedAssets!['old-pool']!.visual.lods[0]!.sha256='0'.repeat(64);assert.equal(firstFallPoolOwner(wrong),undefined);
});
test('real reviewed source bed preflight, natural settle, no fake water floor and no foreign lease',async()=>{
 const raw=await verifyOriginalFirstShaftSupport(new Uint8Array(readFileSync('public'+originalFirstShaftSupportPin.uri)).buffer);
 const p=createOriginalFirstShaftSupport(raw,chunk),index=new SupportIndex(),release=p.lease(index);
 const lease={chunkIds:[chunk],ready:()=>true,query:(f:typeof firstFallBed)=>isFirstFallBed(f.domainId,f)};
 try{
  assert.ok(p.isFirstFallPool(firstFallPool));assert.ok(certifyFirstFallBed(chunk,index,()=>true,lease));
  assert.equal(certifyFirstFallBed(undefined,index,()=>true,lease),false);
  assert.equal(certifyFirstFallBed(chunk,index,()=>true,{...lease,chunkIds:['foreign']}),false);
  assert.equal(certifyFirstFallBed(chunk,index,()=>false,lease),false);
  assert.equal(index.query({...firstFallPool,heightH:-89.95,maxDrop:.1}),null,'water is not walkable S');
  const sim=new LocalWalkSim(firstFallPool,index);sim.setDomainId(firstFallPool.domainId);
  let frames=0;for(;frames<120;frames++){sim.update(1/60,idleFirstFallInput);if(sim.pose.grounded&&isFirstFallBed(firstFallPool.domainId,sim.pose))break;}
  assert.ok(frames<120);assert.ok(sim.pose.grounded&&isFirstFallBed(firstFallPool.domainId,sim.pose));
  assert.equal(sim.pose.east,-119);assert.equal(sim.pose.north,189);
  assert.ok(certifyFirstFallBed(chunk,index,()=>true,lease));
  console.log('D_FIRST_FALL_BED '+JSON.stringify({frames:frames+1,water:firstFallPool.height,bed:sim.pose.height,sourcePin:originalFirstShaftSupportPin.sha256,fixtureRegistry:true}));
 }finally{release();}
 assert.equal(certifyFirstFallBed(chunk,index,()=>true,lease),false);
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
test('real original mounted mine step policy confirms the exact settled bed on WS and POLL',{timeout:60000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-first-fall-bed-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail);
 const policy=createMountedPresenceUnderground({road,water:createUndergroundWaterState({dawnEpoch:Date.now(),now:Date.now})});assert.ok(policy);
 const raw=await verifyOriginalFirstShaftSupport(new Uint8Array(readFileSync('public'+originalFirstShaftSupportPin.uri)).buffer),source=createOriginalFirstShaftSupport(raw,chunk),index=new SupportIndex(),release=source.lease(index);
 let server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
 const sockets:WebSocket[]=[],clients:FormalPresenceClient[]=[];
 const domain=firstFallPool.domainId,pool={east:-119,north:189,height:-90,yaw:0};
 try{
  assert.ok(policy.supportsStep(domain,pool,firstFallBed,0));
  assert.equal(policy.supportsStep(domain,pool,{...firstFallBed,east:-118.9},0),false,'no horizontal skip from receipt');
  server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mine-bed',domainId:domain}],anonymousGuest:ledger,clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:policy.supportsStep},connectionLog(){}});
  const origin='http://127.0.0.1:'+server.address().port;
  const wait=async(f:()=>boolean)=>{for(let i=0;i<250;i++){if(f())return;await delay(20);}throw Error('bed confirmation timeout');};
  for(const poll of [false,true]){
   const issued=await fetch(origin+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issued.status,204);
   const cookie=issued.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
   // Restore-only fixture: no first-shaft admission claimed in this test.
   const west={domain:'west',revision:1,foot:{east:-117.82,north:185,height:-24.222694396972656,yaw:0}};
   assert.ok(ledger.commit(binding.principal,owner,binding.checkpoint,west));
   assert.ok(ledger.commit(binding.principal,owner,west,{domain,revision:2,foot:pool}));ledger.release(binding.principal,owner);
   let info:SelfJoinInfo|undefined,echo:Record<string,unknown>|undefined;
   const client=new FormalPresenceClient({name:poll?'bed-poll':'bed-ws',origin,knownDomains:new Set([domain,'town']),visibility:()=> 'visible',
    fetchImpl:async(input,init)=>{const headers=new Headers(init?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers});},
    socketFactory:url=>{if(poll)throw Error('POLL fallback');const s=new WebSocket(url,{headers:{cookie}});sockets.push(s);return s as unknown as WebSocketLike;},
    onSelfJoin:i=>{info=i;},onEvent:m=>{if(m.type==='world-domain-foot')echo=m;}});
   clients.push(client);client.connect();await wait(()=>!!info);
   assert.equal(client.transportKind,poll?'poll':'ws');assert.deepEqual(info!.restoredWorldFoot,pool);
   const sim=new LocalWalkSim(pool,index);sim.setDomainId(domain);
   for(let frame=0;frame<120;frame++){sim.update(1/60,idleFirstFallInput);if(sim.pose.grounded&&isFirstFallBed(domain,sim.pose))break;}
   assert.ok(sim.pose.grounded&&isFirstFallBed(domain,sim.pose));
   client.sample(true,sim.pose.east,sim.pose.north,sim.pose.height,sim.pose.yaw,true);client.update(.6);
   await wait(()=>!!echo);assert.equal(echo!.domain,domain);assert.equal(echo!.revision,2);assert.ok(isFirstFallBed(domain,echo!.foot as typeof pool));
   console.log('D_FIRST_FALL_NODE '+JSON.stringify({transport:client.transportKind,restoredWater:pool.height,acceptedBed:echo!.foot,revision:2,originalMountedPolicy:true,fixtureCheckpoint:true}));
   client.close();
  }
 }finally{for(const c of clients)c.close();for(const s of sockets)s.terminate();await server?.close();release();policy.dispose();assembly.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});
