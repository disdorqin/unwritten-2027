import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {loadOriginalSecondShaft,secondShaftChunk} from '../../src/client/engine/world/original-second-shaft';
import {loadOriginalSecondMineGallery,secondMineGalleryChunk} from '../../src/client/engine/world/original-second-mine-gallery';
import {loadOriginalRiverBanks} from '../../src/client/engine/world/original-river-banks';
import {loadOriginalRiverCenter} from '../../src/client/engine/world/original-river-center';
import {loadOriginalR30Corridors} from '../../src/client/engine/world/original-r30-corridors';
import {loadOriginalWarriorCity} from '../../src/client/engine/world/original-warrior-city';
import {loadOriginalPalace} from '../../src/client/engine/world/original-palace';
import {originalDepthPortal} from '../../src/client/engine/world/original-depth-portals';
import {exactPortalLanding} from '../../src/client/engine/world/domain-portal-transfer';
import {createUndergroundWorldTransferPolicy,undergroundTransferConnections} from '../../tools/voxel-tavern/town-blockout/underground-world-transfer-policy';
test('second mine, original corridors, city and palace share eight real two-sided V/S thresholds',async()=>{
 const signal=new AbortController().signal,get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
 const shaft=await loadOriginalSecondShaft(signal,get);
 const gallery=await loadOriginalSecondMineGallery(signal,shaft.sourceGridSurfaces.get(secondShaftChunk)!,get);
 const banks=await loadOriginalRiverBanks(signal,gallery.sourceGridSurfaces.get(secondMineGalleryChunk)!,get);
 const middle=await loadOriginalRiverCenter(signal,banks.sourceGridSurfaces,()=>undefined,get);
 const links=await loadOriginalR30Corridors({signal,fetchBytes:get}),city=await loadOriginalWarriorCity(signal,get),palace=await loadOriginalPalace(signal,()=>undefined,get);
 const selections=[shaft,gallery,banks,middle,links,city,palace];
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),verified=new Set<string>();
 const containers={currentGeneration:0,async load(k:LoadKey){
  const uri=k.uri.split('?')[0]!,b=await readFile('public'+uri);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);verified.add(uri);
  return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const ids=selections.flatMap(s=>s.registry.chunks.map(c=>c.chunkId));
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set(ids),fetchSidecarBytes:get,yieldFrame:async()=>{}});
 for(const s of selections)loader.indexVerifiedSelection(s);
 const lease=await loader.stageWorkset(ids);
 try{
  assert(lease.ready());
  const exact=(domainId:string,f:{east:number;north:number;height:number})=>{
   const scope=loader.getSpatialScopeAt(domainId,f.east,f.north,f.height);if(!scope)return false;
   const q={domainId,...f,...scope};
   return exactPortalLanding(f.height,(heightH,maxDrop)=>support.query({...q,heightH,maxDrop}),standH=>!support.bodyBlocked({...q,standH,supportHeight:standH,radius:.27}))!==undefined&&lease.query(q);
  };
  // Fixture principal permits just this original policy test. No account,
  // quest, loot or natural server progression is asserted here.
  const policy=createUndergroundWorldTransferPolicy({authorize:p=>({accepted:p==='fixture-principal'}),supports:exact});
  const ramps=undergroundTransferConnections.filter(c=>c.id.includes('/ramp-'));
  let checked=0;
  for(const r of ramps){
   assert.deepEqual(r.departure,r.landing);
   assert(exact(r.fromDomain,r.departure),'source '+r.id);
   assert(exact(r.toDomain,r.landing),'target '+r.id);
   const portal=originalDepthPortal({domain:r.fromDomain,foot:r.departure,grounded:true,locked:false,admitted:d=>selections.some(s=>s.registry.chunks.some(c=>c.domainId===d)),sourceReady:p=>exact(p.fromDomain,{...p.sourceAnchor,height:p.sourceAnchor.height!})});
   assert(portal&&portal.toDomain===r.toDomain);
   const req={playerId:'fixture-peer',requestId:'deep-'+checked,sourceDomain:r.fromDomain,sourceRevision:checked,acceptedPose:{...r.departure,yaw:0},targetDomain:r.toDomain};
   const reply=await policy.resolve(req,'fixture-principal');assert.equal(reply.kind,'accepted',r.id);
   if(reply.kind==='accepted')assert.deepEqual(reply.landing,{...r.landing,yaw:r.yaw});
   assert.equal((await policy.resolve(req,'no-receipt')).kind,'rejected');
   checked++;
  }
  console.log('U_DEEP_CLOSURE '+JSON.stringify({chunks:ids.length,visualPins:verified.size,thresholds:checked,sourceTargetFeet:checked*2}));
 }finally{lease.release();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
});
