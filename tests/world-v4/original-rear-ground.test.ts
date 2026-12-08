import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Entity,type Application} from 'playcanvas';
import {loadOriginalRearGround} from '../../src/client/engine/world/original-rear-ground';
import {loadOriginalRearEntry,loadOriginalRearNorthWall} from '../../src/client/engine/world/original-rear-entry';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const read=(uri:string)=>readFileSync('public'+uri.split('?')[0]);
const bytes=async(uri:string)=>Uint8Array.from(read(uri)).buffer;
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('original rear selection: all GLB faces equal sidecars, actual loader pins and detached S leases',async()=>{
 const {registry,envelope,visualDependencies}=await loadOriginalRearGround({fetchBytes:bytes});
 let triangles=0,vertices=0;
 for(const c of registry.chunks){
  const a=registry.sharedAssets![c.assetIds![0]],l=a.visual.lods[0],b=read(l.uri),s=read(a.collision.uri);
  assert.equal(sha(b),l.sha256);assert.equal(b.length,l.byteLength);assert.equal(sha(s),a.collision.sha256);assert.equal(s.length,a.collision.byteLength);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()),start=28+b.readUInt32LE(12),p=j.meshes[0].primitives[0],raw=JSON.parse(s.toString()).surfaces[0];
  assert.equal(j.images,undefined);assert.equal(j.nodes.length,1);assert.equal(j.buffers.length,1);
  const pa=j.accessors[p.attributes.POSITION],pv=j.bufferViews[pa.bufferView],ia=j.accessors[p.indices],iv=j.bufferViews[ia.bufferView];
  assert.equal(pa.count,raw.vertices.length);assert.equal(ia.count,raw.triangles.length*3);
  for(let i=0;i<pa.count;i++)for(let k=0;k<3;k++)assert.equal(b.readFloatLE(start+pv.byteOffset+i*12+k*4),raw.vertices[i][k]);
  for(let i=0;i<ia.count;i++)assert.equal(ia.componentType===5123?b.readUInt16LE(start+iv.byteOffset+i*2):b.readUInt32LE(start+iv.byteOffset+i*4),raw.triangles[Math.floor(i/3)][i%3]);
  triangles+=ia.count/3;vertices+=pa.count;
 }
 assert.equal(vertices,118359);assert.equal(triangles,158513);
 const entry=await loadOriginalRearEntry({fetchBytes:bytes});
 const northWall=await loadOriginalRearNorthWall({fetchBytes:bytes});
 const wallAsset=Object.values(northWall.registry.sharedAssets!)[0];
 assert.equal(sha(read(wallAsset.collision.uri)),wallAsset.collision.sha256);assert.equal(sha(read(wallAsset.visual.lods[0].uri)),wallAsset.visual.lods[0].sha256);
 const wallBoxes=JSON.parse(read(wallAsset.collision.uri).toString()).colliders;
 assert.equal(wallBoxes.length,22);assert(wallBoxes.every((b:{min:number[];max:number[]})=>b.min.every((v,i)=>v<=b.max[i])));
 const entryAsset=Object.values(entry.registry.sharedAssets!)[0];
 const entryS=read(entryAsset.collision.uri),entryV=read(entryAsset.visual.lods[0].uri);
 assert.equal(sha(entryS),entryAsset.collision.sha256);assert.equal(sha(entryV),entryAsset.visual.lods[0].sha256);
 assert.equal(JSON.parse(entryS.toString()).colliders.length,190);
 const support=new SupportIndex(),app={root:new Entity('isolated-test-root')} as unknown as Application;
 const leases=new Map<string,number>(),instances=new Set<Entity>();
 // No GPU claims: use the real loader, pinned original bytes and PC Entity
 // lifecycle; the visual decode port is stubbed until the managed browser returns.
 const containers={currentGeneration:0,async load(key:LoadKey){
  const pin=key.verifiedPins?.[0];assert(pin);assert.equal(sha(read(pin.uri)),pin.sha256);
  return {key:loadKeyOf(key),instantiate(name:string){const e=new Entity(name);instances.add(e);return e;}};
 },acquire(key:LoadKey){const id=loadKeyOf(key);leases.set(id,(leases.get(id)??0)+1);return true},
 release(key:LoadKey){const id=loadKeyOf(key),n=leases.get(id)!;assert(n>0);if(n===1)leases.delete(id);else leases.set(id,n-1);return true},
 disposeInstance(_entry:unknown,e:Entity){instances.delete(e);e.destroy()}};
 let abortAtYield:AbortController|undefined,abortYields=0;
 const loader=new DomainLoader({app,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',fetchSidecarBytes:bytes,visualDependencies:new Map([...visualDependencies,...entry.visualDependencies,...northWall.visualDependencies]),yieldFrame:async()=>{if(abortAtYield){abortYields++;abortAtYield.abort()}},
 worksetBudget:{visualBytes:8*1024*1024,supportBytes:10*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);loader.index(entry.registry);loader.index(northWall.registry);
 const lease=await loader.stageWorkset([...registry.chunks,...entry.registry.chunks,...northWall.registry.chunks].map(c=>c.chunkId));
 try{
  assert.equal(lease.ready(),true);assert.equal(support.diagnostics.analyticSurfaces,104);assert.equal(instances.size,106);
  assert.equal(support.diagnostics.blockers,212);
  assert.equal(loader.worksetBudgetDiagnostics?.reservations,106);
  assert(support.bodyBlocked({east:323.9,north:695.4,standH:347,radius:.27,domainId:'summit'}));
  let samples=0;
  for(let n=666.5;n<=669;n+=.25)for(let e=298.75;e<=301.25;e+=.25){
   assert.equal(support.query({east:e,north:n,heightH:347.1,maxDrop:.2,domainId:'summit'})?.topH,347);
   assert.equal(lease.query({east:e,north:n,height:347,domainId:'summit'}),true);samples++;
  }
  assert.equal(samples,121);
  assert.equal(lease.query({east:300,north:665,height:347,domainId:'summit'}),false);
  assert.equal(lease.query({east:300,north:668,height:347,domainId:'mountain'}),false);
  const sim=new LocalWalkSim({east:300,north:668,height:347},support);sim.setDomainId('summit');let frames=0;
  // Original gate dressing blockers are included; base shell, other sector props and front fence are still absent.
  for(const target of [712,668]){
   for(let i=0;i<1000;i++){
    const p=sim.pose,d=target-p.north;if(Math.abs(d)<.005)break;
    const m=Math.sqrt(Math.min(1,Math.abs(d)/(WALK_METRES_PER_SECOND/60)));
    const q=sim.update(1/60,{forward:Math.sign(d)*m,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;
    assert(q.grounded&&sim.blockedCount===0);
   }
   assert(Math.abs(sim.pose.north-target)<.005);
  }
  console.log('C_REAR_GROUND_RUNTIME '+JSON.stringify({chunks:106,triangles,vertices,samples,frames,gateDressingRoundTripMetres:88,budget:loader.worksetBudgetDiagnostics,authority:'none'}));
 }finally{lease.release();loader.exitDomain('summit')}
 assert.equal(instances.size,0);assert.equal(leases.size,0);assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(support.diagnostics.blockers,0);assert.equal(loader.worksetBudgetDiagnostics?.reservations,0);
 // Cancel a real rear tile during a 512-triangle off-scene index slice.
 const target=registry.chunks.find(c=>c.chunkId.endsWith('/tile-001'))!.chunkId;
 abortAtYield=new AbortController();
 await assert.rejects(loader.stageWorkset([target],abortAtYield.signal),/abort|workset blocked|superseded/i);
 abortAtYield=undefined;assert.equal(abortYields,1);
 assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(instances.size,0);assert.equal(leases.size,0);assert.equal(loader.worksetBudgetDiagnostics?.reservations,0);
 const retry=await loader.stageWorkset([target]);assert(retry.ready());assert.equal(support.diagnostics.analyticSurfaces,1);retry.release();
 assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(instances.size,0);assert.equal(leases.size,0);
 await assert.rejects(loadOriginalRearGround({fetchBytes:async uri=>{const b=await bytes(uri);if(uri.includes('envelope.json'))new Uint8Array(b)[0]^=1;return b}}),/hash mismatch/);
 assert.equal(envelope.entryAllowed,false);
});
