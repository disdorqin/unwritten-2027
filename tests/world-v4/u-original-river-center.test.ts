import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {loadOriginalSecondShaft,secondShaftChunk} from '../../src/client/engine/world/original-second-shaft';
import {loadOriginalSecondMineGallery,secondMineGalleryChunk} from '../../src/client/engine/world/original-second-mine-gallery';
import {loadOriginalRiverBanks,originalRiverNearChunk,originalRiverFarChunk} from '../../src/client/engine/world/original-river-banks';
import {loadOriginalRiverCenter,originalRiverCenterChunk,originalRiverCenterPins,originalRiverWaterRoot,syncOriginalRiverWater} from '../../src/client/engine/world/original-river-center';
import {secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import type {AcceptedUndergroundWaterSnapshot} from '../../src/shared/town-c-water-snapshot-port';
const domain='underground/mine-2',at=(e:number,n:number,height=0)=>({...secondMineToWorld({east:e,north:n,height}),domainId:domain});
const water=(level:'high'|'mid'|'low'):AcceptedUndergroundWaterSnapshot=>({nightOrdinal:0,phase:'rise',baseLevel:'high',pumpOffset:level==='high'?0:level==='mid'?-1:-2,level});
test('pinned original middle river, all-water dry bypass and live low bed support never overlap bank owners',async()=>{
 const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer,signal=new AbortController().signal;
 const shaft=await loadOriginalSecondShaft(signal,get),gallery=await loadOriginalSecondMineGallery(signal,shaft.sourceGridSurfaces.get(secondShaftChunk)!,get),banks=await loadOriginalRiverBanks(signal,gallery.sourceGridSurfaces.get(secondMineGalleryChunk)!,get);
 let current:AcceptedUndergroundWaterSnapshot|undefined=water('high');
 await assert.rejects(loadOriginalRiverCenter(signal,new Map(),()=>current,get),/exact bank owner/);
 await assert.rejects(loadOriginalRiverCenter(signal,banks.sourceGridSurfaces,()=>current,async()=>new ArrayBuffer(1)),/S pin mismatch/);
 const center=await loadOriginalRiverCenter(signal,banks.sourceGridSurfaces,()=>current,get),surface=center.sourceGridSurfaces.get(originalRiverCenterChunk)!;
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex();
 const containers={currentGeneration:0,async load(k:LoadKey){const b=await readFile('public'+k.uri.split('?')[0]);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);return {key:loadKeyOf(k),instantiate:(name:string)=>new Entity(name)};},acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 for(const x of [shaft,gallery,banks,center])loader.indexVerifiedSelection(x);
 const lease=await loader.stageWorkset([secondShaftChunk,secondMineGalleryChunk,originalRiverNearChunk,originalRiverFarChunk,originalRiverCenterChunk]);
 try{
  const roots=loader.getSlot(originalRiverCenterChunk)?.mounted?.roots;assert(roots?.length===2);const w=roots.find(r=>r.name===originalRiverWaterRoot)!;
  for(const level of ['high','mid','low'] as const){current=water(level);assert(syncOriginalRiverWater(roots,current));assert.equal(w.enabled,level!=='low');
   const route=[[0,112.8],[51.5,112.8],[51.5,159],[0,159],[0,196]];
   const sim=new LocalWalkSim(at(...route[0] as [number,number]),support);sim.setDomainId(domain);
   for(const [e,n] of [...route.slice(1),...route.slice(0,-1).reverse()]){
    const target=at(e!,n!);for(let i=0;i<1000;i++){const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));assert(sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false}).grounded,'not grounded '+JSON.stringify(sim.pose));assert.equal(sim.blockedCount,0,'blocked '+level+' '+JSON.stringify(sim.pose));}assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.001);}
   const mid=at(0,137,-.7);assert.equal(surface.sample(mid.east,mid.north)?.heightH,level==='low'?mid.height:undefined);
  }
  for(const n of [128.25,128.35,145.65,145.75]){const q=at(0,n);assert(!surface.sample(q.east,q.north),'source collision not bypassed '+n);}
  current=undefined;const q=at(0,137,-.7);assert(!surface.sample(q.east,q.north));assert(syncOriginalRiverWater(roots,current));assert(w.enabled);
  const raw=await readFile('public'+originalRiverCenterPins.shell.uri),j=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)).toString());assert.equal(j.meshes.length,11);
  console.log('U river bypass: 372.4m round trip at each water level, zero rejected steps; low-water original bank collision preserved');
 }finally{lease.release();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
});
