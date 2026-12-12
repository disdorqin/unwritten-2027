import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../../src/client/engine/assets/registry';
import {originalWeiyangRingSelection} from '../../../src/client/engine/world/original-weiyang-ring';
import {createGoalBMountedExpedition} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
test('three pinned GLBs preserve deck heights; original mounted guest physics independently accepts a full ring on each floor',async()=>{
 const {registry,visualDependencies,sourceGridSurfaces}=originalWeiyangRingSelection(),ship=createGoalBMountedExpedition(()=>false);
 try{
  assert.ok(await ship.prepare('weiyang-hub'));assert.equal(registry.chunks.length,3);
  for(const [i,chunk] of registry.chunks.entries()){
   const url=chunk.assets![0]!.visual.lods[0]!.uri,pin=visualDependencies.get(url)![0]!,b=await readFile('public'+url),h=(i-1)*6;
   assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
   const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12))),floor=gltf.nodes.find((n:{name?:string})=>n.name?.endsWith('-annular-walkway'));
   assert.ok(floor);assert.equal(floor.translation?.[1]??0,h);assert.deepEqual(chunk.instances[0]!.transform.position,[256,256,0]);
   const s=sourceGridSurfaces.get(chunk.chunkId)!,step=(east:number,north:number)=>s.walkSupport!({east,north,radius:.28,maxStep:.3,standH:h});
   for(let k=0;k<720;k++){const a=2*Math.PI*k/720,e=256+38*Math.cos(a),n=256+38*Math.sin(a);assert.equal(step(e,n),h);assert.ok(ship.canStand('weiyang-hub',{east:e,north:n,height:h}));}
   for(const [dx,dn] of [[1,0],[-1,0],[0,1],[0,-1]] as const){
    let prev={east:256+38*dx,north:256+38*dn,height:h};
    for(let k=1;k<=174;k++){const r=38-k*.2,east=256+dx*r,north=256+dn*r;
     assert.equal(step(east,north),h);assert.ok(ship.step('weiyang-hub',prev,east,north));prev={east,north,height:h};}
   }
   assert.equal(step(258.6,260.9),null);assert.equal(step(256,256),null);assert.equal(step(256,296),null);assert.equal(step(256,295.2),h);
  }
 }finally{ship.dispose();}
});
test('ordinary DomainLoader mounts byte-pinned original ring V/S and releases each deck without opening the lift',async()=>{
 const selection=originalWeiyangRingSelection(),support=new SupportIndex(),app={root:new Entity('ring-root')} as unknown as Application;
 const containers={currentGeneration:0,async load(k:LoadKey){
  const b=await readFile('public'+k.uri.split('?')[0]);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);
  return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);
 for(const [i,chunk] of selection.registry.chunks.entries()){
  const h=(i-1)*6,domainId='weiyang-hub',foot={east:256,north:295.2,height:h,domainId};
  const lease=await loader.stageWorkset([chunk.chunkId]);
  try{
   assert(lease.ready());assert(lease.query(foot));assert(loader.hasTraversableChunkAt(domainId,foot.east,foot.north,h+.05));
   assert.equal(support.query({...foot,heightH:h+.05,maxDrop:.1})?.topH,h);
   assert.equal(support.query({domainId,east:256,north:256,heightH:h+.05,maxDrop:.1}),null);
  }finally{lease.release();}
  assert.equal(support.diagnostics.analyticSurfaces,0);
 }
});

test('three co-resident decks allow walking from the dock on the current floor only',()=>{
 const support=new SupportIndex(),domainId='weiyang-hub';
 const release=[...originalWeiyangRingSelection().sourceGridSurfaces.values()].map(s=>support.registerSurface(s));
 try{
  for(const height of [-6,0,6]){
   const step=(east:number,north:number)=>support.queryAuthoredWalk({domainId,east,north,standH:height,radius:.27,maxStep:.43});
   assert.equal(step(256,295.2),height);
   assert.equal(step(256,256),null);
   assert.equal(step(258.6,260.9),null);
   assert.equal(step(256,296),null);
   const sim=new LocalWalkSim({east:256,north:295.2,height},support);
   sim.setDomainId(domainId);
   const move=(forward:number)=>sim.update(1/60,{forward,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
   for(let i=0;i<272;i++)move(-1);
   assert.ok(Math.abs(sim.pose.north-261.2)<1e-6);
   for(let i=0;i<272;i++)move(1);
   assert.ok(Math.abs(sim.pose.north-295.2)<1e-6);
   assert.equal(sim.pose.height,height);
   assert.equal(sim.blockedCount,0);
  }
 }finally{for(const dispose of release)dispose();}
});
