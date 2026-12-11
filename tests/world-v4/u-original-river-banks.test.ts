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
import {loadOriginalSecondShaft,secondShaftDomain,secondShaftChunk} from '../../src/client/engine/world/original-second-shaft';
import {loadOriginalSecondMineGallery,secondMineGalleryChunk} from '../../src/client/engine/world/original-second-mine-gallery';
import {loadOriginalRiverBanks,originalRiverNearChunk,originalRiverFarChunk,originalRiverBankPins,originalRiverPumpRoot} from '../../src/client/engine/world/original-river-banks';
import {originalFerrySelection} from '../../src/client/engine/world/original-ferry-selection';
import {originalFerryChunk} from '../../src/client/engine/world/original-ferry-interaction';
import {secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
test('original banks, pump and ferry are pinned, dry support is separate, both shore walks remain original',async()=>{
 const signal=new AbortController().signal,get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
 const shaft=await loadOriginalSecondShaft(signal,get),gallery=await loadOriginalSecondMineGallery(signal,shaft.sourceGridSurfaces.get(secondShaftChunk)!,get),g=gallery.sourceGridSurfaces.get(secondMineGalleryChunk)!;
 await assert.rejects(loadOriginalRiverBanks(signal,{...g,chunkId:'fake'},get),/exact gallery/);
 await assert.rejects(loadOriginalRiverBanks(signal,g,async()=>new ArrayBuffer(1)),/pin mismatch/);
 const banks=await loadOriginalRiverBanks(signal,g,get),near=banks.sourceGridSurfaces.get(originalRiverNearChunk)!,far=banks.sourceGridSurfaces.get(originalRiverFarChunk)!;
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),loaded=new Set<string>();
 const containers={currentGeneration:0,async load(k:LoadKey){const uri=k.uri.split('?')[0],b=await readFile('public'+uri);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.add(uri);return {key:loadKeyOf(k),instantiate:(name:string)=>new Entity(name)};},acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([originalRiverNearChunk,originalRiverFarChunk]),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(shaft);loader.indexVerifiedSelection(gallery);loader.indexVerifiedSelection(banks);loader.indexVerifiedSelection(originalFerrySelection());
 const lease=await loader.stageWorkset([secondShaftChunk,secondMineGalleryChunk,originalRiverNearChunk,originalRiverFarChunk,originalFerryChunk]);
 const at=(n:number,e=0)=>({...secondMineToWorld({east:e,north:n,height:0}),domainId:secondShaftDomain});
 try{
  assert(lease.ready());assert(loaded.has(originalRiverBankPins.near.pump.uri));assert(loader.getSlot(originalRiverNearChunk)?.mounted?.roots.some(r=>r.name===originalRiverPumpRoot));
  for(const [pin,count,meshCount,colors] of [[originalRiverBankPins.near.visual,5579,21,5017],[originalRiverBankPins.far.visual,5729,20,3790]] as const){
   const b=await readFile('public'+pin.uri),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
   let instances=0,colored=0;for(const node of j.nodes){const a=node.extensions?.EXT_mesh_gpu_instancing?.attributes;if(a){instances+=j.accessors[a.TRANSLATION].count;if(a._COLOR_0!==undefined)colored+=j.accessors[a._COLOR_0].count;}}
   assert.equal(instances,count);assert.equal(colored,colors);assert.equal(j.meshes.length,meshCount);
  }
  const p=await readFile('public'+originalRiverBankPins.near.pump.uri),pj=JSON.parse(p.subarray(20,20+p.readUInt32LE(12)).toString());for(const name of ['pump-mechanical-hand-crank','pump-removable-maintenance-lid','pump-blockage-stones','pump-reset-iron-lever'])assert(pj.nodes.some((n:any)=>n.name===name));
  for(const [start,end] of [[2,126],[148,197.4]])for(let i=0;i<=Math.round((end!-start!)/.05);i++){const n=start!+i*.05,q=at(n);assert.equal(support.query({...q,heightH:q.height+.05,maxDrop:.1})?.topH,q.height,'N '+n);assert(!(g.sample(q.east,q.north)&&near.sample(q.east,q.north)));}
  for(let n=128;n<=146;n+=.25){const q=at(n);assert.equal(support.query({...q,heightH:q.height+.05,maxDrop:.1}),null,'water must have no permanent support '+n);}
  for(const [e,n] of [[-35.25,120.9],[-29.75,119.45],[-31.6,116.75],[-31.55,118.25]]){const q=at(n!,e!);assert(near.sample(q.east,q.north));assert.equal(near.blocksBody?.({...q,standH:q.height,radius:.27,bodyHeight:1.8}),false);}
  for(const [start,end] of [[2,126],[148,197.4]]){const sim=new LocalWalkSim(at(start!),support);sim.setDomainId(secondShaftDomain);
   for(const n of [end!,start!]){const t=at(n);for(let i=0;i<2200;i++){const q=sim.pose,de=t.east-q.east,dn=t.north-q.north,d=Math.hypot(de,dn);if(d<.001)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));assert(sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false}).grounded);assert.equal(sim.blockedCount,0,'blocked near '+JSON.stringify(sim.pose));}assert(Math.hypot(sim.pose.east-t.east,sim.pose.north-t.north)<.001);}
  }
  assert(!far.sample(at(197.5).east,at(197.5).north));console.log('U banks: 346.8m dry round trips, zero blocks, no river S, exact original pump feet');
 }finally{lease.release();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
});
