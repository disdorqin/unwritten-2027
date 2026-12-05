/* Real original Tremor source clip/model S-only replay against the five
 * previously certified routes. Preserve raw clip, all selected adapters,
 * rejected hangar and sealed canonical frontier. No graph search/permission. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const AB=process.env.D08_AB_SHA||'1d631d36d96fbd32ae0357412be5185d3afa17b0',base='assets-source/world-v4/space/usstremor-v1/',sp=base+'spatial-v1/',root=process.cwd();
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const idx=read(base+'index.json'),collision=read(base+'collision.json'),cells=read(sp+'support-cells.json'),dynamic=read(sp+'dynamic-geometry.json'),upper=read(sp+'upper-route-r2.json'),machine=read(sp+'machine-deck-routes.json');
const assembly={translationENH:[425,320,0],yawRadians:0};
const chosen=read('assets-source/world-v4/space/weiyang-tremor-r2/index.json');
assert.equal(upper.sourceBspSha256,idx.bspSha256);assert.equal(machine.sourceBspSha256,idx.bspSha256);assert.equal(chosen.sourceBspSha256,idx.bspSha256);
assert.deepEqual(chosen.rejectedAdapters,['hangar-ramp-lip','hangar-descent']);
const cache=path.join(root,'.evidence/d08-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex,createTriangleSurfaceProvider}=await imp('src/client/engine/physics/support.ts');
const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex(),domainId='weiyang-hub',reg=new SupportResourceRegistry(index,async()=>{throw Error('no ordinary visual/sidecar fetch in BSP test');});
const leases=[],modelLeases=[],adapters=[];
const common={assetId:'uw.space.ussegl.tremor-source-bsp',revision:idx.bspSha256.slice(0,16),uri:base+'collision.json',domainId,assembly};
for(const c of cells.cells){
 const id=c.cell.join(',');
 const spec={...common,chunkId:'tremor-cell:'+id,instanceId:'tremor-cell:'+id,cell:c.cell};
 const l=reg.acquireSourceBspCell(spec,{collision,cells});assert.equal(l.surfaceIds.length,1);assert.equal(l.colliderIds.length,0);leases.push(l);
}
const dynamicApi=typeof reg.acquireSourceBspModel==='function';
for(const d of dynamicApi?dynamic.doors:[]){
 const spec={...common,chunkId:'tremor-moving',instanceId:'tremor-model-'+d.model,modelId:d.model,brushIds:d.brushIds,closedOffsetENH:[0,0,0],openOffsetENH:d.openOffsetENH};
 const l=reg.acquireSourceBspModel(spec,{collision});modelLeases.push({d,l});
}
let movingChanged=0,offSegmentRejected=0;
for(const {d,l} of modelLeases){
 const center=d.closedBounds.min.map((x,i)=>(x+d.closedBounds.max[i])/2);
 const [e,n,h]=center.map((x,i)=>x+assembly.translationENH[i]);
 const q={east:e,north:n,standH:h-.4,radius:.02,bodyHeight:.8,domainId};
 const own=()=>index.bodyBlockingSurfaces(q).some(s=>l.surfaceIds.includes(s.id));
 assert(own(),'closed source model '+d.model);
 l.setMotionOffsetFromAuthority(d.openOffsetENH);
 if(!own())movingChanged++;
 try{l.setMotionOffsetFromAuthority(d.openOffsetENH.map(x=>x+100));}catch{offSegmentRejected++;}
}
for(const a of upper.adapters.filter(a=>chosen.selectedAdapters.includes(a.id))){
 assert.equal(sha('public'+a.uri),a.sha256);const v=a.supportVerticesENH.map(p=>p.map((x,i)=>x+assembly.translationENH[i]));
 const provider=createTriangleSurfaceProvider({id:'tremor-adapter-'+a.id,domainId,vertices:v,triangles:a.supportTriangles});
 adapters.push(index.registerSurface(provider));
}
const m=read(sp+'machine-deck-support.json');
adapters.push(index.registerSurface(createTriangleSurfaceProvider({id:'tremor-machine-actual-deck',domainId,vertices:m.verticesENH.map(p=>p.map((x,i)=>x+assembly.translationENH[i])),triangles:m.triangles})));
const plant=read('assets-source/world-v4/review-d6-pre/d08-plant-source-support.json');
if(!process.argv.includes('--without-plant'))for(const m of plant.sourceMeshes){
 assert.equal(sha('public'+m.uri),m.sha256);
 const v=m.trianglesENH.flat().map(p=>p.map((x,i)=>x+assembly.translationENH[i]));
 const t=m.trianglesENH.map((_,i)=>[i*3,i*3+1,i*3+2]);
 adapters.push(index.registerSurface(createTriangleSurfaceProvider({id:'tremor-plant-source-'+m.cellId,domainId,vertices:v,triangles:t})));
}
const routes=[...upper.routes.filter(r=>r.status==='offline-actual-mesh-brush-witness'),...machine.routes];
const results=[];
for(const r of routes){
 let missing=0,blocked=0,good=0,wrong=0,maxErr=0;const examples=[],missingSourcePoints=[];
 for(const p of r.samples){
  const [east,north,standH]=p.map((x,i)=>x+assembly.translationENH[i]),q={east,north,standH,radius:.28,bodyHeight:1.8,domainId};
  const h=index.query({east,north,heightH:standH+.10,maxDrop:.30,domainId});
  const err=h?Math.abs(h.topH-standH):null;
  const b=index.bodyBlockingSurfaces(q);
  const floorBad=err===null||err>.20;
  if(floorBad){missing++;missingSourcePoints.push(p);}else maxErr=Math.max(maxErr,err);
  if(b.length)blocked++;
  if(!floorBad&&!b.length)good++;
  if(index.bodyBlocked({...q,domainId:'sky'})||index.query({east,north,heightH:standH+.1,maxDrop:.30,domainId:'sky'}))wrong++;
  if((floorBad||b.length)&&examples.length<5)examples.push({sourceENH:p,worldENH:[east,north,standH],support:h?{id:h.surfaceId,topH:h.topH}:null,blocking:b.map(x=>x.id)});
 }
 results.push({id:r.from+'->'+r.to,samples:r.samples.length,good,missingOrWrongSupport:missing,bodyBlocked:blocked,wrongDomain:wrong,maxSupportErrorM:maxErr,missingSourceBounds:missingSourcePoints.length?{min:[0,1,2].map(j=>Math.min(...missingSourcePoints.map(p=>p[j]))),max:[0,1,2].map(j=>Math.max(...missingSourcePoints.map(p=>p[j])))}:null,examples});
}
assert(results.every(r=>r.wrongDomain===0));
if(!process.argv.includes('--without-plant'))assert(results.every(r=>r.good===r.samples),JSON.stringify(results));
assert.equal(offSegmentRejected,modelLeases.length);
for(const {d,l} of modelLeases){l.setMotionOffsetFromAuthority([0,0,0]);assert(l.release());assert.throws(()=>l.setMotionOffsetFromAuthority(d.openOffsetENH));}
let cargo=null;
if(dynamicApi){
 const data=read(sp+'cargo-lift-probes.json'),carIndex=new SupportIndex(),carRegistry=new SupportResourceRegistry(carIndex,async()=>{throw Error('not visual');});
 let samples=0,blocked=0,worldBlocked=0,missing=0,invalid=0,maxError=0;
 const poses=data.posesENH;
 for(let i=0;i<poses.length;i++){
  const a=poses[i],b=poses[(i+1)%poses.length],delta=b.map((x,j)=>x-a[j]),steps=Math.ceil(Math.hypot(...delta)/.15);
  const l=carRegistry.acquireSourceBspModel({...common,chunkId:'cargo-model5',instanceId:'cargo-segment-'+i,modelId:5,brushIds:[6580,6581,6582,6583,6584,6585,6586,6587,6588],supportBrushIds:[6580,6581,6582,6583,6584],closedOffsetENH:a,openOffsetENH:b},{collision});
  for(let j=0;j<=steps;j++){
   const p=a.map((x,k)=>x+delta[k]*j/steps);l.setMotionOffsetFromAuthority(p);
   for(const [x,y] of data.clearRiderOffsetsEN){
    const east=425+p[0]+x,north=320+p[1]+y,standH=p[2]+data.platformTopLocal,q={east,north,standH,radius:.28,bodyHeight:1.8,domainId};
    const h=carIndex.query({east,north,heightH:standH+.1,maxDrop:.2,domainId});
    samples++;if(!h)missing++;else maxError=Math.max(maxError,Math.abs(h.topH-standH));
    if(carIndex.bodyBlocked(q))blocked++;if(index.bodyBlocked(q))worldBlocked++;
    assert.equal(carIndex.query({east,north,heightH:standH+.1,maxDrop:.2,domainId:'sky'}),null);
   }
  }
  try{l.setMotionOffsetFromAuthority(b.map(x=>x+100));}catch{invalid++;}
  assert(l.release());assert.equal(carRegistry.activeLeaseCount,0);assert.equal(carIndex.size,0);
 }
 cargo={modelId:5,segments:poses.length,riderSamples:samples,missing,blocked,worldBlocked,maxError,offSegmentRejected:invalid,zeroResidual:true,atomicRuntimeTransfer:'pending'};
 assert.equal(missing,0);assert.equal(blocked,0);assert(maxError<1e-6);assert.equal(invalid,4);
}
for(const l of leases)assert(l.release());
for(const release of adapters)release();
assert.equal(reg.activeLeaseCount,0);assert.equal(index.size,0);
assert.equal(index.query({east:406.5,north:310,heightH:.1,maxDrop:.3,domainId}),null);
console.log('D08_BSP '+JSON.stringify({AB,sourceBspSha256:idx.bspSha256,sourceHashes:Object.fromEntries([base+'collision.json',sp+'support-cells.json',sp+'dynamic-geometry.json',sp+'upper-route-r2.json',sp+'machine-deck-support.json',sp+'machine-deck-routes.json'].map(p=>[p,sha(p)])),cells:leases.length,movingModels:modelLeases.length,expectedMovingModels:dynamic.doors.length,dynamicApi,movingChanged,offSegmentRejected,selectedTriangleAdapters:adapters.length,results,zeroResidual:true,cargo,rejectedHangar:chosen.rejectedAdapters,authority:null,mountAllowed:false}));
