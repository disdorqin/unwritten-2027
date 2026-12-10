import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {loadOriginalFirstBed,originalFirstBedChunk} from '../../src/client/engine/world/original-first-bed-intake';
import {certifyFirstFallBed,firstFallPool,firstFallBed,firstFallPoolOwner,idleFirstFallInput} from '../../src/client/engine/world/first-fall-landing';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';

test('actual approved pool bytes enter sole loader; exact bed, no water floor or residual owner',async()=>{
 const http=await createWestCraterStatic('public/models');
 const bytes=async(uri:string)=>{const item=await http.read(uri.split('?')[0]);assert(item);return Uint8Array.from(item.bytes).buffer};
 const s=await loadOriginalFirstBed(new AbortController().signal,bytes);
 const owner=firstFallPoolOwner(s.registry);assert.equal(owner,originalFirstBedChunk);
 const ground=new SupportIndex(),app={root:new Entity('isolated-bed-test')} as unknown as Application;
 const containers={currentGeneration:0,async load(k:LoadKey){
  const b=await bytes(k.uri);assert.equal(b.byteLength,k.byteLength);assert.equal(createHash('sha256').update(new Uint8Array(b)).digest('hex'),k.contentHash);
  return {key:loadKeyOf(k),instantiate:(name:string)=>new Entity(name)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,entity:Entity)=>entity.destroy()};
 const loader=new DomainLoader({app,support:ground,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(s);
 const ready=(f:typeof firstFallBed)=>loader.hasTraversableChunkAt(f.domainId,f.east,f.north,f.height+.05);
 assert(!certifyFirstFallBed(owner,ground,ready));
 const lease=await loader.stageWorkset([originalFirstBedChunk]);
 try{
  assert(lease.ready());assert(certifyFirstFallBed(owner,ground,ready,lease));
  assert.equal(ground.query({...firstFallPool,heightH:firstFallPool.height+.05,maxDrop:.3}),null);
  const sim=new LocalWalkSim(firstFallPool,ground);sim.setDomainId(firstFallPool.domainId);
  for(let i=0;i<120;i++){sim.update(1/60,idleFirstFallInput);if(sim.pose.grounded&&Math.abs(sim.pose.height-firstFallBed.height)<.001)break;}
  assert(sim.pose.grounded);assert(Math.abs(sim.pose.height-firstFallBed.height)<.001);
 }finally{lease.release();}
 assert(!ready(firstFallBed));assert.equal(ground.diagnostics.analyticSurfaces,0);
});
