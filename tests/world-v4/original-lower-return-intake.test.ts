import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {loadOriginalFirstBed,originalFirstBedChunk} from '../../src/client/engine/world/original-first-bed-intake';
import {workfaceSupport,workfaceVisual,waterlineSupport,waterlineVisual} from '../../src/shared/original-workface-pins';
import {campRecoveryChunk} from '../../src/client/engine/world/original-mine-camp-recovery';
import {loadOriginalLowerReturn,lowerReturnChunks} from '../../src/client/engine/world/original-lower-return-intake';
import {certifyFirstFallBed,firstFallBed,firstFallPool,idleFirstFallInput,firstFallGalleryHeading} from '../../src/client/engine/world/first-fall-landing';
import {SupportIndex} from '../../src/client/engine/physics/support';import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
test('original ordinary bed and lower return rock traverse to the historical call foot and back without overlapping protected landing',async()=>{
 const http=await createWestCraterStatic('public/models'),get=async(u:string)=>{const p=u.split('?')[0]!;
  if(p==='/models/world-v4/legacy/original-return-r1/room-policy.json')return Uint8Array.from(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')).buffer;
  const r=await http.read(p);assert(r,p);return Uint8Array.from(r.bytes).buffer;};
 const signal=new AbortController().signal,bed=await loadOriginalFirstBed(signal,get),surface=bed.sourceGridSurfaces.get(originalFirstBedChunk)!;
 const west=await loadOriginalLowerReturn(signal,surface,get),support=new SupportIndex(),app={root:new Entity('registry')} as unknown as Application;
 const containers={currentGeneration:0,async load(k:LoadKey){const b=await get(k.uri);assert.equal(createHash('sha256').update(new Uint8Array(b)).digest('hex'),k.contentHash);return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)}},acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});loader.indexVerifiedSelection(bed);
 const arrival=()=>loader.getChunkStatesAt(firstFallPool.domainId,firstFallPool.east,firstFallPool.north,firstFallPool.height).map(c=>c.chunkId);
 assert.deepEqual(arrival(),[originalFirstBedChunk]);
 loader.indexVerifiedSelection(west);
 assert(arrival().includes(lowerReturnChunks[0]),JSON.stringify(arrival()));
 const landing=await loader.stageWorkset(arrival());
 try{
  assert(landing.ready());
  assert(certifyFirstFallBed(originalFirstBedChunk,support,f=>loader.hasTraversableChunkAt(f.domainId,f.east,f.north,f.height+.05),landing));
 }finally{landing.release();}
 const lease=await loader.stageWorkset([originalFirstBedChunk,...lowerReturnChunks,campRecoveryChunk]),domainId=firstFallBed.domainId;
 try{assert(lease.ready());
  assert(west.registry.chunks.find(c=>c.chunkId===lowerReturnChunks[0])?.instances.some(i=>i.assetId==='original-first-mine-workface-props'));
  assert(west.registry.chunks.find(c=>c.chunkId===lowerReturnChunks[0])?.instances.some(i=>i.assetId==='original-mine-waterline-props'));
  assert.equal(support.query({domainId,east:13.98,north:170.7,heightH:-90.9,maxDrop:.2})?.topH,-91);
  assert.equal(support.bodyBlocked({domainId,east:13.98,north:170.7,standH:-91,radius:.27}),false);
  for(const p of [workfaceSupport,workfaceVisual,waterlineSupport,waterlineVisual])assert.equal(createHash('sha256').update(new Uint8Array(await get(p.uri))).digest('hex'),p.sha256);
  assert.equal(await http.read(workfaceSupport.uri.replace('support.json','unreviewed.json')),undefined);
  assert.equal(support.query({domainId,east:-51.62,north:165.93,heightH:-90.9,maxDrop:.2})?.topH,-91);
  assert.equal(support.bodyBlocked({domainId,east:-51.62,north:165.93,standH:-91,radius:.27}),false);
  assert.equal(support.bodyBlocked({domainId,east:-74.62,north:181.11,standH:-91,radius:.27}),true);assert(lease.query({domainId,...west.camp.expectedRecovery}));assert(certifyFirstFallBed(originalFirstBedChunk,support,f=>loader.hasTraversableChunkAt(f.domainId,f.east,f.north,f.height+.05),lease));const route=west.waypoints;
  const galleryYaw=firstFallGalleryHeading(route);assert(galleryYaw!==undefined);
  const galleryTarget=route[1]!;const distance=Math.hypot(galleryTarget.east-firstFallBed.east,galleryTarget.north-firstFallBed.north);
  assert(Math.abs(Math.sin(galleryYaw)-(galleryTarget.east-firstFallBed.east)/distance)<1e-9);
  assert(Math.abs(Math.cos(galleryYaw)-(galleryTarget.north-firstFallBed.north)/distance)<1e-9);
  assert.equal(firstFallGalleryHeading([firstFallBed]),undefined);
  const sim=new LocalWalkSim(firstFallPool,support);sim.setDomainId(domainId);for(let i=0;i<120&&!sim.pose.grounded;i++)sim.update(1/60,idleFirstFallInput);
  let metres=0,frames=0,safeAirHolds=0;for(const target of [...route.slice(1),...route.slice(0,-1).reverse()]){
   for(let i=0;i<3000;i++){const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
    const count=sim.blockedCount,q=sim.update(1/60,{...idleFirstFallInput,forward:dn/d*m,right:de/d*m});metres+=Math.hypot(q.east-p.east,q.north-p.north);frames++;
    if(sim.blockedCount!==count){
     // The descending-air guard may hold one horizontal frame while the foot
     // lands on its current support; a grounded/solid obstruction is failure.
     assert.equal(sim.blockedCount,count+1);assert(!p.grounded&&q.grounded,JSON.stringify({p,q,target}));
     assert.equal(q.east,p.east);assert.equal(q.north,p.north);
     assert(!support.bodyBlocked({domainId,east:q.east,north:q.north,standH:q.height,radius:.27}));safeAirHolds++;
    }}
   assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005);assert(Math.abs(sim.pose.height-target.height)<.001);}
  assert.equal(west.sourceGridSurfaces.get(lowerReturnChunks[0])!.sample(firstFallPool.east,firstFallPool.north),null);
  assert.equal(west.registry.chunks.some(c=>c.domainId==='west'),false);console.log('LOWER_RETURN_ACTUAL_WALK',JSON.stringify({metres,frames,safeAirHolds,endpoint:route.at(-1)}));
 }finally{lease.release();}assert.equal(support.diagnostics.analyticSurfaces,0);
});
