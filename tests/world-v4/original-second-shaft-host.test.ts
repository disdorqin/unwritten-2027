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
import {loadOriginalSecondShaft,secondShaftDomain,secondShaftChunk,syncSecondShaftRoots,syncSecondShaftTravel,secondShaftArrivalMounted,nearOriginalSecondShaft} from '../../src/client/engine/world/original-second-shaft';
import {originalSecondShaftPins} from '../../src/shared/original-second-shaft-pins';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
test('second shaft original V/S stage atomically, require every root, release support and fail closed if a visual fails',async()=>{
 const pin=originalSecondShaftPins.exitSupport;
 const source=exactPinnedJson(await readFile('public'+pin.uri),pin.sha256,pin.bytes);
 const original=JSON.parse((await readFile('public'+originalSecondShaftPins.support.uri)).toString());
 const extended=JSON.parse(source.toString());assert.deepEqual(extended.grid.rows.slice(0,original.grid.nz),original.grid.rows);
 assert.equal(extended.grid.rows.flat().length,3012);
 const f=extended.lower;
 const selection=await loadOriginalSecondShaft(new AbortController().signal,async()=>Uint8Array.from(source).buffer);
 const root=new Entity('second-shaft-root');
 // Mimic the live Application root's hierarchy activation, without a GPU.
 (root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const app={root} as unknown as Application,support=new SupportIndex();
 let fail=false;const loaded=new Set<string>();
 const containers={currentGeneration:0,async load(k:LoadKey){
  const uri=k.uri.split('?')[0];if(fail&&uri.endsWith('/cage.glb'))throw Error('injected cage failure');
  const b=await readFile('public'+uri);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.add(uri);
  return {key:loadKeyOf(k),instantiate:(name:string)=>new Entity(name)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);
 const foot={...f,domainId:secondShaftDomain};
 const lease=await loader.stageWorkset([secondShaftChunk]);
 try{
  assert(lease.ready());assert(lease.query(foot));
  const roots=loader.getSlot(secondShaftChunk)?.mounted?.roots;
  assert(roots);assert(secondShaftArrivalMounted(lease.chunkIds,roots));
  assert.equal(support.query({...foot,heightH:foot.height+.05,maxDrop:.1})?.topH,foot.height);
  assert.equal(loaded.size,5);
  const frame=extended.frame,c=Math.cos(frame.yaw),s=Math.sin(frame.yaw);
  const at=(n:number)=>({east:frame.east-s*n,north:frame.north+c*n,height:frame.height,domainId:secondShaftDomain});
  for(let n=2;n<=24;n+=.1){const p=at(n);assert.equal(support.query({...p,heightH:p.height+.05,maxDrop:.1})?.topH,p.height,`station exit ${n}`)}
  const end=at(24.5);assert.equal(support.query({...end,heightH:end.height+.05,maxDrop:.1}),null);
  const sim=new LocalWalkSim(at(2),support);sim.setDomainId(secondShaftDomain);
  for(const n of [24,2]){const target=at(n);for(let i=0;i<500;i++){const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});assert.equal(q.grounded,true);assert.equal(sim.blockedCount,0);}assert.ok(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.001);}
  assert.equal(sim.blockedCount,0);console.log('U second shaft station 44m simulated walking round trip, 0 blocks');
  const top=JSON.parse(source.toString()).upper;
  assert(nearOriginalSecondShaft('underground/mine',top));assert(nearOriginalSecondShaft(secondShaftDomain,f));assert(!nearOriginalSecondShaft('town',top));assert(!nearOriginalSecondShaft('underground/mine',{...top,east:top.east+8.01}));assert(!nearOriginalSecondShaft('underground/mine',f));
  const t={kind:'lift',tripId:3,sourceDomain:'underground/mine',sourceRevision:2,targetDomain:secondShaftDomain,elapsedMs:12500,travelMs:25000} as const;
  const cam=syncSecondShaftTravel(roots,t,'underground/mine',2,top,true);
  assert.equal(cam?.height,-115.5);assert.equal(roots.find(r=>r.name.endsWith('.travel-cage'))?.getLocalPosition().y,-115.5);
  assert(roots.find(r=>r.name.endsWith('.bore'))?.enabled);assert.equal(syncSecondShaftTravel(roots,t,'underground/mine',3,top,true),undefined);
  assert(!roots.find(r=>r.name.endsWith('.bore'))?.enabled);assert(!roots.find(r=>r.name.endsWith('.travel-cage'))?.enabled);
  syncSecondShaftRoots(roots,undefined,false);
  assert.equal(roots.find(r=>r.name.endsWith('.cage'))?.enabled,false);
  assert(secondShaftArrivalMounted(lease.chunkIds,roots));
  assert(!secondShaftArrivalMounted(lease.chunkIds,roots.filter(r=>!r.name.endsWith('.cage'))));
 }finally{lease.release();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
 fail=true;
 const refused=await loader.stageWorkset([secondShaftChunk]).catch(()=>undefined);
 if(refused){try{assert(!refused.ready());assert(!refused.query(foot));}finally{refused.release();}}
 assert.equal(support.diagnostics.analyticSurfaces,0);
});
