import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {loadOriginalWarriorCity,originalWarriorCityChunk,originalWarriorCityPins,originalWarriorForgeRoot} from '../../src/client/engine/world/original-warrior-city';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {r30DeepFrames,r30LayerLocal,r30LayerWorld} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {createTownC2R30DeepBridge} from '../../tools/voxel-tavern/town-blockout/town-c2-r30-deep-bridge';
import {originalForgeSockets} from '../../src/client/engine/world/original-deep-interaction';
const frame=r30DeepFrames.minus165,domain='underground/warrior-city';
const at=(e:number,n:number)=>({...r30LayerWorld(frame,{east:e,north:n,height:0}),domainId:domain});
const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
test('original city has exact atomic V/S closure, original continuous floor, named forge and walkable main street',async()=>{
 const signal=new AbortController().signal,selection=await loadOriginalWarriorCity(signal,get);
 await assert.rejects(loadOriginalWarriorCity(signal,async()=>new ArrayBuffer(1)),/support pin mismatch/);
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),loaded=new Set<string>();let failUri:string|undefined;
 const containers={currentGeneration:0,async load(k:LoadKey){
  const uri=k.uri.split('?')[0]!;if(uri===failUri)throw Error('missing city sector');
  const b=await readFile('public'+uri);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.add(uri);
  return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([originalWarriorCityChunk]),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);
 const lease=await loader.stageWorkset([originalWarriorCityChunk]);
 const bridge=createTownC2R30DeepBridge(),scene=bridge.mountLayer('minus165',frame)!;
 try{
  assert(lease.ready());assert.equal(loaded.size,8);assert.equal(loader.getSlot(originalWarriorCityChunk)?.mounted?.roots.length,8);
  assert(loader.getSlot(originalWarriorCityChunk)?.mounted?.roots.some(x=>x.name===originalWarriorForgeRoot));
  const expected=[2,1977,4900,3372,2716,3836,2082,590];
  for(const [i,p] of originalWarriorCityPins.visual.entries()){
   const b=await readFile('public'+p.uri),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
   const n=j.nodes.reduce((sum:number,x:any)=>sum+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
   assert.equal(n,expected[i]);
   if(p.id==='forge')for(const name of ['warrior-city-forge-hall','forge-stone-table','forge-mouth','forge-bellows','forge-heat-gauge','forge-heat-indicator'])assert(j.nodes.some((x:any)=>x.name===name));
  }
  const surface=selection.sourceGridSurfaces.get(originalWarriorCityChunk)!;
  let frames=0,metres=0;
  function walk(sim:LocalWalkSim,target:ReturnType<typeof at>){
   for(let k=0;k<Math.ceil(200/(WALK_METRES_PER_SECOND/60))+100;k++){
    const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    assert(q.grounded&&sim.blockedCount===0,'city blocked '+JSON.stringify(r30LayerLocal(frame,q)));
    const local=r30LayerLocal(frame,q);assert(scene.passageLocal(local.east,local.north,.27,1.8),'source denied '+JSON.stringify(local));
    frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
   }
   assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.001);
  }
  for(let i=0;i<=1780;i++){const q=at(1+i*.1,0);assert.equal(surface.sample(q.east,q.north)?.heightH,q.height);assert(lease.query(q));}
  const sim=new LocalWalkSim(at(1,0),support);sim.setDomainId(domain);walk(sim,at(179,0));walk(sim,at(142,0));
  for(const [role,s] of Object.entries(originalForgeSockets)){
   const p=r30LayerLocal(frame,s.foot);assert(scene.passageLocal(p.east,p.north,.27,1.8),role);
   assert(surface.sample(s.foot.east,s.foot.north),role);assert(!surface.blocksBody?.({...s.foot,standH:s.foot.height,radius:.27,bodyHeight:1.8}),role);
  }
  // Find actual dry cells between original street and forge sockets. No
  // scripted teleport or artificial support; every simulated foot is tested.
  const W=151,H=161,originE=135,step=.1,idx=(x:number,y:number)=>y*W+x;
  const walkable=(x:number,y:number)=>{const q=at(originE+x*step,y*step);return !!surface.sample(q.east,q.north)&&!surface.blocksBody?.({...q,standH:q.height,radius:.27,bodyHeight:1.8});};
  const start=idx(70,0),parent=new Int32Array(W*H);parent.fill(-1);parent[start]=start;const queue=[start];
  for(let k=0;k<queue.length;k++){const i=queue[k]!,x=i%W,y=Math.floor(i/W);
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const a=x+dx!,b=y+dy!,j=idx(a,b);if(a<0||a>=W||b<0||b>=H||parent[j]!==-1||!walkable(a,b)||!surface.sample(at(originE+(x+a)*step/2,(y+b)*step/2).east,at(originE+(x+a)*step/2,(y+b)*step/2).north))continue;parent[j]=i;queue.push(j);}
  }
  for(const [role,s] of Object.entries(originalForgeSockets)){
   const p=r30LayerLocal(frame,s.foot),x=Math.round((p.east-originE)/step),y=Math.round(p.north/step),j=idx(x,y);
   assert(parent[j]!==-1,'forge route missing '+role);
   const path:number[]=[];for(let i=j;i!==start;i=parent[i]!)path.push(i);
   for(const i of path.reverse())walk(sim,at(originE+(i%W)*step,Math.floor(i/W)*step));
   walk(sim,at(p.east,p.north));walk(sim,at(originE+x*step,y*step));
   for(const i of path.slice(0,-1).reverse())walk(sim,at(originE+(i%W)*step,Math.floor(i/W)*step));
   walk(sim,at(142,0));
  }
  walk(sim,at(1,0));console.log('U_CITY_WALK '+JSON.stringify({frames,metres,blocked:sim.blockedCount,mainStreetSamples:1781,forgeSockets:5,visibleAssets:loaded.size}));
 }finally{lease.release();bridge.dispose();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
 failUri=originalWarriorCityPins.visual[5]!.uri;
 await assert.rejects(loader.stageWorkset([originalWarriorCityChunk]));assert.equal(support.diagnostics.analyticSurfaces,0,'partial city V must not publish S');
});
