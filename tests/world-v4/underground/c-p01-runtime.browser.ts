import { Application, NullGraphicsDevice } from 'playcanvas';
import './cosmos-pc-runtime.browser';
import { DomainLoader } from '../../../src/client/engine/world/domain-loader';
import { loadCandidateRegistry, loadCandidatePartition } from '../../../src/client/engine/world/candidate-registry';
import { ContainerRegistry } from '../../../src/client/engine/assets/registry';
import { SupportIndex } from '../../../src/client/engine/physics/support';
import { ChunkStreamPlanner } from '../../../src/client/engine/world/streaming';
import { LocalWalkSim } from '../../../src/client/engine/player/walk-sim';

const assert=(v:unknown,m:string)=>{if(!v)throw new Error(m)};
const root='/models/world-v4/underground/runtime/';
const pin={envelopeUri:root+'c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
const foot=(v:number[])=>({east:v[0],north:v[1],height:v[2]});
async function run(routes:{id:string;points:number[][]}[],frontiers:{worldOrigin:number[];safeInteriorAnchor:number[]}[]){
 const canvas=document.createElement('canvas');document.body.appendChild(canvas);canvas.width=320;canvas.height=180;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32});
 const before=app.root.children.length;
 try{
  const {envelope,registry}=await loadCandidateRegistry(pin);
  loader.index(registry);
  const partition=await loadCandidatePartition({uri:root+'c-p01-closed.partition-v2.json',sha256:'912818706f4503f0b19615cca4c42156a5408839a168d1cd97ff9d4cbe3ad196'},envelope);
  loader.indexPartition(partition);
  assert(loader.partitionDiagnostics.rooms===22&&loader.partitionDiagnostics.portals===19,'P01 partition missing');
  const at=foot(routes[0].points[0]);
  const activeDomains=new Set(['underground/mine']);
  const first=await loader.updateFromFoot(at,{activeDomains,domainFeet:new Map([['underground/mine',at]])});
  assert(first.runtime.chunks===1,'one real stream transition '+JSON.stringify(first.chunks.map(c=>({id:c.chunkId,state:c.state,runtime:c.runtime}))));
  const start=performance.now();
  const lease=await loader.stageWorkset(envelope.chunkIds);
  const elapsedMs=performance.now()-start,report=loader.report();
  assert(lease.ready(),'not ready');
  assert(report.runtime.chunks===9&&report.runtime.sceneEntities===322,'actual scene incomplete '+JSON.stringify(report));
  assert(app.root.children.length-before===322,'real scene root count');
  assert(containers.residencyDiagnostics.liveInstances===322,'V lease count');
  const domainId='underground/mine', results=[];
  for(const route of routes){
    const sim=new LocalWalkSim(foot(route.points[0]),support);sim.setDomainId(domainId);
    assert(lease.query({...foot(route.points[0]),domainId}),'inspection start not ready');
    let frames=0,distance=0;
    for(let i=1;i<route.points.length;i++){
      const target=foot(route.points[i]);
      for(let k=0;k<10000;k++){
        const pose=sim.pose,dx=target.east-pose.east,dy=target.north-pose.north,d=Math.hypot(dx,dy);
        if(d<.005)break;
        const mag=Math.min(1,d/(7.5/60));
        sim.update(1/60,{forward:dy/d*mag,right:dx/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
        const next=sim.pose,step=Math.hypot(next.east-pose.east,next.north-pose.north);
        frames++;distance+=step;
        assert(step>1e-8&&next.grounded&&Math.abs(next.height-target.height)<.07,'walk failed '+route.id+' '+i+' '+JSON.stringify(next));
        assert(k<9999,'route timeout');
      }
    }
    results.push({id:route.id,frames,distance,final:sim.pose,blocked:sim.blockedCount});
  }
  const beforeExit=containers.residencyDiagnostics;
  // Resource readiness is not an authoritative entry. The two caps must
  // still be solid and the selected workset must not certify an old entry.
  const caps=frontiers.map(f=>({closed:support.bodyBlocked({...foot(f.worldOrigin),standH:f.worldOrigin[2],radius:.27,domainId}),safe:lease.query({...foot(f.safeInteriorAnchor),domainId})}));
  assert(caps.every(f=>f.closed&&f.safe),'frontier safety '+JSON.stringify(caps));
  assert(!lease.query({domainId,east:0,north:0,height:0}),'wrong foot granted');
  assert(lease.commit({...foot(routes[0].points[0]),domainId}),'resource commit failed');
  lease.release();loader.exitDomain(domainId);containers.clear();
  assert(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===before,'release leaked');
  // Inject a byte-level corruption through the same S fetch path. No
  // substituted collider or mocked loader is used; failed preparation must
  // leave neither partial visual entities nor supporting colliders.
  let corruptions=0;
  const badLoader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},
    fetchSidecarBytes:async uri=>{const response=await fetch(uri);const bytes=await response.arrayBuffer();new Uint8Array(bytes)[0]^=1;corruptions++;return bytes;}});
  badLoader.index(registry);
  let denied=false;
  try{await badLoader.stageWorkset([envelope.chunkIds[0]])}catch{denied=true}
  assert(denied&&corruptions>0&&support.size===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===before,'corrupt S not rolled back');
  let wrongPin=false;
  try{await loadCandidateRegistry({...pin,envelopeSha256:'0'.repeat(64)})}catch{wrongPin=true}
  assert(wrongPin,'bad envelope pin admitted');
  return {corruptions,denied,wrongPin,backend:'PlayCanvas NullGraphicsDevice (real HTTP, GLB/PNG decode and scene graph; no GPU)',elapsedMs,report:report.runtime,colliders:report.chunks.reduce((n,c)=>n+c.runtime.colliders+c.runtime.blockers,0),beforeExit,results,caps,afterExit:containers.residencyDiagnostics,supportAfter:support.size};
 }finally{app.destroy()}
}
async function runFull(){
 const {envelope,registry}=await loadCandidateRegistry({envelopeUri:root+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const canvas=document.createElement('canvas');document.body.appendChild(canvas);canvas.width=320;canvas.height=180;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true});
 const baseline=app.root.children.length, results=[], failures=[];
 const totals={clusters:0,instances:0,meshInstancesBefore:0,meshInstancesAfter:0,bufferBytes:0};
 try{
  loader.index(registry);
  const partition=await loadCandidatePartition({uri:root+'c-full-closed-r2.partition-v2.json',sha256:'b814d3070db308e7c276fde097d0a139904e74dbfad69f013f5ecc26a265b077'},envelope);
  loader.indexPartition(partition);
  assert(loader.partitionDiagnostics.rooms===195&&loader.partitionDiagnostics.portals===151,'full partition missing');
  for(const room of partition.rooms){const [e,n,h]=room.origin.map((v,i)=>v+room.axes.reduce((s,a,j)=>s+a[i]*room.size[j]/2,0));assert(loader.getRoomsAt(room.domainId,e,n,h).some(x=>x.id===room.id),'real room lookup '+room.id);}
  for(const domainId of envelope.domains){
   const chunks=registry.chunks.filter(c=>c.domainId===domainId);
   let mounted=0,instances=0,colliders=0,peak=0,elapsedMs=0;
   for(let i=0;i<chunks.length;i+=6){
    const batch=chunks.slice(i,i+6),ids=batch.map(c=>c.chunkId),start=performance.now();
    try{
      const lease=await loader.stageWorkset(ids);
      assert(lease.ready(),'batch not ready');
      const actual=loader.report().chunks.filter(c=>ids.includes(c.chunkId));
      const actualInstances=actual.reduce((n,c)=>n+c.runtime.sceneEntities,0);
      const expected=batch.reduce((n,c)=>n+c.instances.length,0);
      assert(actual.every(c=>c.state==='mounted')&&actualInstances===expected,'full batch visual count');
      assert(app.root.children.length-baseline===expected,'full scene roots');
      mounted+=actual.length;instances+=actualInstances;
      colliders+=actual.reduce((n,c)=>n+c.runtime.colliders+c.runtime.blockers,0);
      peak=Math.max(peak,containers.residencyDiagnostics.encodedResourceBytes);
      const instancing=loader.instancingDiagnostics;
      for(const k of Object.keys(totals) as (keyof typeof totals)[])totals[k]+=instancing[k];
      const actualInstanced=app.root.findComponents('render').flatMap(c=>c.meshInstances??[]).filter(m=>m.instancingData);
      assert(actualInstanced.length===instancing.meshInstancesAfter,'real instance buffers mismatch');
      assert(actualInstanced.every(m=>m.instancingCount>=2),'invalid instance count');
      const buffers=actualInstanced.map(m=>m.instancingData!.vertexBuffer);
      lease.release();
      assert(loader.instancingDiagnostics.bufferBytes===0,'instance lease survived unload');
      assert(buffers.every(b=>!app.graphicsDevice.buffers.has(b)),'actual instance buffer survived unload');
    }catch(e){failures.push({domainId,ids,error:String(e)})}
    elapsedMs+=performance.now()-start;
    assert(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===baseline,'full batch resource leak');
   }
   results.push({domainId,mounted,instances,colliders,peakEncodedBytes:peak,elapsedMs});
  }
  containers.clear();
  assert(totals.clusters>0&&totals.meshInstancesAfter<totals.meshInstancesBefore,'no actual Q2 clusters consumed');
  return {results,failures,counts:envelope.counts,partition:loader.partitionDiagnostics,instancing:totals,afterExit:containers.residencyDiagnostics,supportAfter:support.size};
 }finally{app.destroy()}
}
async function runBudget(start:number[]){
 const {registry}=await loadCandidateRegistry(pin);
 const source=registry.chunks.find(c=>c.chunkId==='uw.c.connected.mine-m1')!,target=registry.chunks.find(c=>c.chunkId==='uw.c.connected.r4-return-station-rear-linked')!;
 const assets=registry.sharedAssets!;
 const sourceAssets=[...new Set(source.instances.map(i=>i.assetId))].map(id=>assets[id]);
 const vb=new Map(sourceAssets.map(a=>{const l=a.visual.lods.find(l=>l.level===0)!;return [l.uri+'@'+l.sha256,l.byteLength!]}));
 const sb=new Map(sourceAssets.map(a=>[a.assetId+'@'+a.collision.uri,a.collision.byteLength!]));
 const sum=(m:Map<string,number>)=>[...m.values()].reduce((a,b)=>a+b,0);
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const domain=source.domainId,at=foot(start),activeDomains=new Set([domain]);
 const sourceId=source.chunkId,targetId=target.chunkId;
 const limits={visualBytes:sum(vb),supportBytes:sum(sb),predictedBytes:0,predictedChunks:0};
 const make=(l:typeof limits)=>new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner({near:0,middle:0,far:0,hysteresis:0,simulation:0}),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,worksetBudget:l});
 const loader=make(limits);loader.index(registry);
 try{
  const lease=await loader.stageWorkset([sourceId]);assert(lease.ready()&&lease.query({...at,domainId:domain}),'source budget preparation');
  const before=loader.worksetBudgetDiagnostics!,sCount=support.size,vCount=containers.residencyDiagnostics.liveInstances;
  assert(before.visualBytes===limits.visualBytes&&before.supportBytes===limits.supportBytes,'manifest budget identity');
  let refused=false;try{await loader.stageWorkset([targetId])}catch{refused=true}
  assert(refused&&lease.ready()&&support.size===sCount&&containers.residencyDiagnostics.liveInstances===vCount,'budget refusal damaged source');
  assert(loader.worksetBudgetDiagnostics!.reservations===1,'denied target reservation leaked');
  lease.release();loader.exitDomain(domain);containers.clear();
  assert(loader.worksetBudgetDiagnostics!.reservations===0&&support.size===0,'budget source release leaked');
  const predictive=make({visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0});predictive.index(registry);
  const src=await predictive.stageWorkset([sourceId]);assert(src.commit({...at,domainId:domain}),'source commit');
  src.release();
  const [east,north,height]=target.bounds.min.map((n,i)=>(n+target.bounds.max[i])/2);
  for(let i=0;i<3;i++)await predictive.updateFromFoot(at,{activeDomains,domainFeet:new Map([[domain,at]]),predictedFeet:[{domainId:domain,east,north,height}]});
  assert(!predictive.getSlot(targetId)?.mounted&&predictive.getSlot(sourceId)?.mounted,'P cap did not protect current source');
  const next=await predictive.stageWorkset([targetId]);assert(next.ready()&&predictive.getSlot(sourceId)?.mounted,'explicit transition wrongly treated as P');
  next.release();predictive.exitDomain(domain);containers.clear();
  assert(predictive.worksetBudgetDiagnostics!.reservations===0&&support.size===0&&containers.residencyDiagnostics.liveInstances===0,'predictive release leaked');
  return {before,refused,after:loader.worksetBudgetDiagnostics,predictiveAfter:predictive.worksetBudgetDiagnostics,sourceColliders:sCount,sourceInstances:vCount};
 }finally{loader.exitDomain(domain);containers.clear();app.destroy()}
}
Object.assign(window,{runCP01:run,runCFull:runFull,runCBudget:runBudget});
