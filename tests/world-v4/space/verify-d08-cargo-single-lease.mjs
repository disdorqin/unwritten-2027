/** Real source cargo car on AB's new multi-segment S-only API.
 * Test one lease and one support identity across every knot, not four
 * separately registered segment providers. No live passenger authority. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const AB='c14824d204f85d7476c23ec0de574e9c72b1a651',B='assets-source/world-v4/space/usstremor-v1/',sp=B+'spatial-v1/',root=process.cwd(),read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const col=read(B+'collision.json'),cells=read(sp+'support-cells.json'),d=read(sp+'dynamic-geometry.json'),car=read(sp+'cargo-lift-probes.json'),idx=read(B+'index.json');
assert.equal(car.sourceBspSha256,idx.bspSha256);assert.equal(d.cargoLift.model,5);
const sourceCar=idx.dynamicModels.find(m=>m.model===5).asset;assert.equal(sha('public'+sourceCar.uri),car.carSha256);
const cache=path.join(root,'.evidence/d08-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href),{SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async()=>{throw Error('unexpected visual fetch');}),domainId='weiyang-hub',assembly={translationENH:[425,320,0],yawRadians:0},common={assetId:'uw.space.tremor.bsp-source',revision:idx.bspSha256.slice(0,16),uri:B+'collision.json',domainId,assembly};
for(const c of cells.cells)reg.acquireSourceBspCell({...common,chunkId:'cell-'+c.cell.join(','),instanceId:'cell-'+c.cell.join(','),cell:c.cell},{collision:col,cells});
const doors=[];
for(const x of d.doors){const l=reg.acquireSourceBspModel({...common,chunkId:'doors',instanceId:'door-'+x.model,modelId:x.model,brushIds:x.brushIds,closedOffsetENH:[0,0,0],openOffsetENH:x.openOffsetENH},{collision:col});l.setMotionOffsetFromAuthority(x.openOffsetENH);doors.push(l);}
const motion=[...car.posesENH,car.posesENH[0]],spec={...common,chunkId:'cargo',instanceId:'cargo-model5',modelId:5,brushIds:d.cargoLift.brushIds,supportBrushIds:[6580,6581,6582,6583,6584],closedOffsetENH:motion[0],openOffsetENH:motion.at(-1),motionPathENH:motion};
const l=reg.acquireSourceBspModel(spec,{collision:col}),stableId=l.surfaceIds[0],expectedLeases=cells.cells.length+doors.length+1;
assert.throws(()=>reg.acquireSourceBspModel(spec,{collision:col}),/already exists/);assert.equal(reg.activeLeaseCount,expectedLeases);
let samples=0,missing=0,blocked=0,maxError=0,wrong=0,knots=0,denials=0;
const body=(p,x,y)=>({east:425+p[0]+x,north:320+p[1]+y,standH:p[2]+car.platformTopLocal,radius:.28,bodyHeight:1.8,domainId});
for(let i=0;i<motion.length-1;i++){
 const a=motion[i],b=motion[i+1],delta=b.map((x,j)=>x-a[j]),n=Math.ceil(Math.hypot(...delta)/.15);
 for(let j=0;j<=n;j++){
  const p=a.map((x,k)=>x+delta[k]*j/n);l.setMotionOffsetFromAuthority(p);
  assert.equal(l.surfaceIds[0],stableId);assert.equal(reg.activeLeaseCount,expectedLeases);
  if(j===0||j===n)knots++;
  for(const [x,y] of car.clearRiderOffsetsEN){
   const q=body(p,x,y),query={east:q.east,north:q.north,heightH:q.standH+.02,maxDrop:.04,domainId};
   const h=index.query(query);samples++;if(h?.surfaceId!==stableId)missing++;
   if(h)maxError=Math.max(maxError,Math.abs(h.topH-q.standH));
   if(index.bodyBlocked(q))blocked++;
   if(index.query({...query,domainId:'sky'})||index.bodyBlocked({...q,domainId:'sky'}))wrong++;
  }
 }
 const q=body(b,0,0),query={east:q.east,north:q.north,heightH:q.standH+.02,maxDrop:.04,domainId};
 assert.throws(()=>l.setMotionOffsetFromAuthority([b[0]+.10,b[1],b[2]]),/outside authored/);denials++;
 assert.equal(index.query(query)?.surfaceId,stableId);assert.equal(reg.activeLeaseCount,expectedLeases);
}
assert.equal(samples,10300);assert.equal(missing,0);assert.equal(blocked,0);assert.equal(wrong,0);assert(maxError<1e-8);
assert(l.release());assert(!l.release());assert.throws(()=>l.setMotionOffsetFromAuthority(motion[0]),/released/);
assert.equal(reg.releaseDomain(domainId),expectedLeases-1);assert.equal(reg.activeLeaseCount,0);assert.equal(index.size,0);
console.log('D08_SINGLE_CARGO '+JSON.stringify({AB,sourceBspSha256:idx.bspSha256,carSha256:car.carSha256,modelId:5,motionPathENH:motion,pathMetres:car.loopDistanceMetres,segments:4,staticCells:cells.cells.length,movingDoors:doors.length,oneCargoLease:true,surfaceIdentityStable:true,knots,samples,missing,blocked,maxErrorM:maxError,wrongDomain:wrong,offPathRejected:denials,duplicateRejected:true,failedPoseUnchanged:true,releaseDomainZeroResidual:true,candidateOnly:true,mountAllowed:false,authority:null}));
