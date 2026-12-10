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
import {loadOriginalSecondMineGallery,secondMineGalleryChunk,originalGalleryPins} from '../../src/client/engine/world/original-second-mine-gallery';
import {secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
test('original station and iron gallery stage together with a continuous disjoint support owner',async()=>{
 const signal=new AbortController().signal;
 const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
 const shaft=await loadOriginalSecondShaft(signal,get),station=shaft.sourceGridSurfaces.get(secondShaftChunk)!;
 const gallery=await loadOriginalSecondMineGallery(signal,station,get);
 const surface=gallery.sourceGridSurfaces.get(secondMineGalleryChunk)!;
 await assert.rejects(loadOriginalSecondMineGallery(signal,{...station,id:'fake',chunkId:'fake'},get));
 await assert.rejects(loadOriginalSecondMineGallery(signal,station,async()=>new ArrayBuffer(1)),/pin mismatch/);
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),loaded=new Set<string>();
 const containers={currentGeneration:0,async load(k:LoadKey){
  const uri=k.uri.split('?')[0],b=await readFile('public'+uri);
  assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.add(uri);
  return {key:loadKeyOf(k),instantiate:(name:string)=>new Entity(name)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(shaft);loader.indexVerifiedSelection(gallery);
 const lease=await loader.stageWorkset([secondShaftChunk,secondMineGalleryChunk]);
 const at=(n:number,e=0)=>({...secondMineToWorld({east:e,north:n,height:0}),domainId:secondShaftDomain});
 try{
  assert(lease.ready());assert(loaded.has(originalGalleryPins.visual.uri));assert.equal(loaded.size,6);
  for(let i=0;i<=1876;i++){const p=at(2+i*.05);assert.equal(support.query({...p,heightH:p.height+.05,maxDrop:.1})?.topH,p.height,'N '+(2+i*.05));assert(!(station.sample(p.east,p.north)&&surface.sample(p.east,p.north)));}
  const sim=new LocalWalkSim(at(2),support);sim.setDomainId(secondShaftDomain);
  for(const n of [95.8,2]){const target=at(n);for(let i=0;i<1500;i++){const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});assert(q.grounded);assert.equal(sim.blockedCount,0,'blocked near '+JSON.stringify(sim.pose));}assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.001);}
  const j=at(50);assert.equal(surface.blocksBody?.({...j,standH:j.height+1,radius:.27,bodyHeight:1.8}),false);assert.equal(surface.blocksBody?.({...j,standH:j.height+5,radius:.27,bodyHeight:1.8}),true);
  assert(!surface.sample(at(98).east,at(98).north));console.log('U original station + gallery: 187.6m walking round trip, '+sim.blockedCount+' blocks, 1877 center samples');
 }finally{lease.release();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
});
