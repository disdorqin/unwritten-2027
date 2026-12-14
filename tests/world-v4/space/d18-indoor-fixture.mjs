import {assertPinned} from '../underground/pinned-file.mjs';
/** Offline fixture: reuse source-bound D12 V2 indoor S on the same AB index.
 * Never acquires a second movement owner or mutates a production registry. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='a04409488f9677871e7025a0762c879e7c9d75cb',auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',ab=path.resolve(auditCurrent?'.':process.env.UW_B_WORKTREE??'../window-b'),B='assets-source/world-v4/review-d6-pre/',D='assets-source/world-v4/space/d12-facility-aperture-v1/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const files=['src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/player/walk-sim.ts','src/client/engine/physics/source-bsp.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const abHashes={};
for(const f of files){const b=execFileSync('git',['show',AB+':'+f]),current=auditCurrent&&f==='tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'?'src/shared/world-v4/collision-index.ts':f;
 if(auditCurrent){const committed=execFileSync('git',['show','HEAD:'+current]);assert.equal(fs.readFileSync(path.join(ab,current),'utf8').replace(/\r\n/g,'\n'),committed.toString('utf8').replace(/\r\n/g,'\n'),current);abHashes[current]=createHash('sha256').update(committed).digest('hex');console.log('D18_WALK_AUDIT_ONLY '+JSON.stringify({file:f,current,reviewedSha256:createHash('sha256').update(b).digest('hex'),actualSha256:abHashes[current],productionAdmission:false}));}
 else{assert.equal(fs.readFileSync(path.join(ab,f),'utf8').replace(/\r\n/g,'\n'),b.toString('utf8'),f);abHashes[f]=createHash('sha256').update(b).digest('hex');}}
const imp=f=>import(pathToFileURL(path.join(ab,f)).href);
const {createWorldTriangleSurfaceProvider}=await imp(files[0]),{SupportResourceRegistry}=await imp(files[2]);
const R=read(B+'registry-candidate.json'),act=read(B+'activities-candidate.json'),proof=read(D+'source-proof.json');
assert(proof.candidateOnly&&!proof.mountAllowed);
const variant=read('assets-source/world-v4/space/d12-facility-hinge-v2/variant.json');
assert(variant.candidateOnly&&!variant.mountAllowed);
const fixedAsset=variant.assets.find(a=>a.key==='fixed-hinge'),movingAsset=variant.assets.find(a=>a.key==='moving-hinge');
function revised(t,open){return {...t,position:t.position.map((x,i)=>x+(open?variant.openOffsetENH:variant.closedOffsetENH)[i]),rotation:open?variant.openRotationENH:[0,0,0,1]};}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((x,i)=>x-b[i]);
function transform(v,t){const p=v.map((x,i)=>x*t.scale[i]),q=t.rotation.slice(0,3),w=t.rotation[3],a=cross(q,p),b=cross(q,a);return p.map((x,i)=>x+2*w*a[i]+2*b[i]+t.position[i]);}
function norm(p){return {position:p.position,rotation:[p.rotation[0],-p.rotation[2],p.rotation[1],p.rotation[3]],scale:[p.scale[0],p.scale[2],p.scale[1]]};}
export async function acquireIndoor(ix,site,sitePackage){
 const d=act.candidateLandings.find(x=>x.candidateDomain===site);assert(d&&d.package===sitePackage);
 const idx=read('assets-source/world-v4/'+d.package+'/index.json'),points=idx.routes.find(r=>r.id==='facility-interior').pointsENH,leafName=Object.keys(idx.openLeafPoses).find(k=>k.startsWith('facility-'));
 const reg=new SupportResourceRegistry(ix,async u=>read(u)),leases=[],release=[],sources={},surfaceRows=[],furniture=[];
 const checked=(p,h)=>{assertPinned(p,h);sources[p]=h;};
 const near=(t)=>{const n=cross(sub(t[1],t[0]),sub(t[2],t[0])),l=Math.hypot(...n);return l>1e-10&&Math.abs(n[2])/l>=Math.cos(Math.PI/6);};
 function add(id,triangles){if(!triangles.length)return;release.push(ix.registerSurface(createWorldTriangleSurfaceProvider({id,domainId:site,meshes:[{name:id,trianglesWorldENH:triangles}],surfaceMeshNames:[id]})));surfaceRows.push({id,triangles:triangles.length});}
 let leaf,leafSpec,basePose,movingLease,movingSpec;
 for(const [id,p] of Object.entries(R.placements)){
  if(p.package!==d.package||!p.sourceInstanceId.startsWith('facility-'))continue;
  const a=R.assetDefinitions[p.assetId],s=read(a.collision.uri),t=p.compiledTransform;
  checked(a.collision.uri,R.sidecarIndex[p.assetId].source.sha256);checked('public'+s.geometryUri,s.sourceSha256);
  const g=s.lowSupport;
  if(g?.triangles?.length){
   const tris=g.triangles.map(f=>f.map(i=>g.verticesENH[i])).filter(f=>f.every(v=>v[2]>=-.005&&v[2]<=.22)&&near(f)).map(f=>f.map(v=>transform(v,t)));
   add(id,tris);
  }
  const pr=proof.rows.find(r=>r.assetId===p.assetId);
  if(pr){
   assert.equal(pr.sourceSha256,s.sourceSha256);assert.equal(pr.originalSidecarSha256,R.sidecarIndex[p.assetId].source.sha256);
   const spec={assetId:p.assetId,revision:sha(pr.candidateSidecar).slice(0,16),uri:pr.candidateSidecar,domainId:site,chunkId:'d12-offline-facility',instanceId:id,transform:t};
   sources[pr.candidateSidecar]=sha(pr.candidateSidecar);
   if(p.sourceInstanceId===leafName){basePose=t;leafSpec=spec;leaf=await reg.acquire({...spec,transform:revised(t,false)});}
   else leases.push(await reg.acquire(spec));
  }else if(!p.assetId.endsWith('.hab_bay')){
   // Conservative entire furniture box, never substitute an interior wall
   // with a whole-room AABB. Transform actual authored mesh bounds.
   const {min,max}=a.visual.bounds,vertices=[];
   for(const e of [min[0],max[0]])for(const n of [min[1],max[1]])for(const h of [min[2],max[2]])vertices.push(transform([e,n,h],t));
   const lo=[0,1,2].map(i=>Math.min(...vertices.map(v=>v[i]))),hi=[0,1,2].map(i=>Math.max(...vertices.map(v=>v[i])));
   ix.insert({id:'furniture:'+id,canonicalId:'furniture:'+id,domainId:site,footprint:{west:lo[0],east:hi[0],south:lo[1],north:hi[1]},bottomH:lo[2],topH:hi[2],walkable:false});furniture.push('furniture:'+id);
  }
 }
 assert(leaf&&leafSpec&&basePose);
 for(const a of variant.assets){checked('public'+a.uri,a.sha256);checked(a.sidecar,a.sidecarSha256);}
 const mkSpec=(a,id,t)=>({assetId:a.assetId,revision:a.sha256.slice(0,16),uri:a.sidecar,domainId:site,chunkId:'d12-offline-facility',instanceId:leafSpec.instanceId+':'+id,transform:t});
 leases.push(await reg.acquire(mkSpec(fixedAsset,'fixed-hinge',basePose)));
 movingSpec=mkSpec(movingAsset,'moving-hinge',revised(basePose,false));movingLease=await reg.acquire(movingSpec);

 const rec=read(B+'d12-'+site.slice(-3)+'-facility-hinge-v2-controller-receipt.json');
 assert.deepEqual(basePose,rec.basePose);assert.deepEqual(revised(basePose,true),rec.openPose);
 assert.deepEqual(sources,rec.sourceHashes);
 const closedIds=leaf.colliderIds.slice();
 assert(leaf.release()&&movingLease.release());
 const openPose=revised(basePose,true);leaf=await reg.acquire({...leafSpec,transform:openPose});movingLease=await reg.acquire({...movingSpec,transform:openPose});
 return {points,sourceHashes:sources,abHashes,AB,surfaceRows,furnitureCount:furniture.length,closedIds,openPose,
  dispose(){assert(leaf.release()&&movingLease.release());for(const l of leases)assert(l.release());for(const f of release)f();for(const id of furniture)ix.remove(id);assert.equal(reg.activeLeaseCount,0);}
 };
}
