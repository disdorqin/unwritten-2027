/* D-only R5 dwelling exact analytic floor fixtures. Original C donor is
 * untouched; no wall approximation, dynamic door state, host or runtime. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {ShapeUtils,Vector2} from 'three';
const AB='fb73264e8ae0e297b3fe50337d66d9ed42459059';
const root=process.cwd(),base='assets-source/world-v4/review-d6-pre/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const r=read(base+'registry-candidate.json'),donor=read(base+'c6-b02-fixed-donor.json');
assert(r.candidateOnly&&!r.mountAllowed&&donor.candidateOnly&&!donor.mountAllowed);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',AB),sourceHashes={};
for(const f of ['src/client/engine/physics/support.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const b=execFileSync('git',['show',AB+':'+f]);sourceHashes[f]=sha(b);const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const {SupportIndex,createWorldTriangleSurfaceProvider}=await import(pathToFileURL(path.join(cache,'src/client/engine/physics/support.ts')).href);
const byId=new Map(r.registryPayload.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i])));
const sub=(a,b)=>a.map((v,j)=>v-b[j]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function place(v,t){
 const p=v.map((v,j)=>v*t.scale[j]),q=t.rotation.slice(0,3),w=t.rotation[3],c=cross(q,p),cc=cross(q,c);
 return p.map((v,j)=>v+2*w*c[j]+2*cc[j]+t.position[j]);
}
const area=p=>Math.abs(p.reduce((s,v,i)=>s+v[0]*p[(i+1)%p.length][1]-v[1]*p[(i+1)%p.length][0],0))/2;
const inside=(q,p)=>{let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){
 const [x,y]=p[i],[X,Y]=p[j];
 if((y>q[1])!==(Y>q[1])&&q[0]<(X-x)*(q[1]-y)/(Y-y)+x)hit=!hit;
 }return hit;};
function exactTriangulation(outline,holes,height){
 const contour=outline.map(v=>new Vector2(v[0],v[1])),inner=holes.map(p=>p.map(v=>new Vector2(v[0],v[1])));
 const faces=ShapeUtils.triangulateShape(contour,inner),v=[...contour,...inner.flat()].map(p=>[p.x,p.y,height]);
 const tris=faces.map(f=>f.map(j=>v[j]));
 const want=area(outline)-holes.reduce((s,p)=>s+area(p),0);
 assert(want>0&&Math.abs(tris.reduce((s,t)=>s+area(t),0)-want)<1e-6,'exact floor area not preserved');
 for(const t of tris){const mid=[0,1,2].map(j=>(t[0][j]+t[1][j]+t[2][j])/3);assert(inside(mid,outline)&&!holes.some(p=>inside(mid,p)),'triangulation crossed original void');}
 return tris;
}
const index=new SupportIndex(),masters=new Set(),placements=[];
let floorGroups=0,treadGroups=0,triangles=0,samples=0,holeChecks=0,wrongLayer=0,wrongRoom=0,releaseChecks=0,maxError=0;
for(const [id,p] of Object.entries(r.placements)){
 const s=r.sidecarIndex[p.assetId];
 if(s.category!=='dwelling-provider-required')continue;
 assert(p.assetId.endsWith('.d-r5-aligned')&&!donor.assets[p.assetId]);
 const bytes=fs.readFileSync(s.source.path);assert.equal(sha(bytes),s.source.sha256);
 const d=JSON.parse(bytes),i=byId.get(id),t=i.transform;
 assert.equal(d.frame,'ENH metres relative entrance');
 const stats={id,assetId:p.assetId,source:s.source.path,sourceSha256:s.source.sha256,floors:0,treads:0,voids:0,triangles:0};
 masters.add(p.assetId);
 function verify(kind,layer,local,voids=[]){
  const sid=id+':'+kind,world=local.map(tri=>tri.map(v=>place(v,t)));
  const provider=createWorldTriangleSurfaceProvider({id:sid,domainId:i.domainId,roomId:id,layerId:layer,meshes:[{name:'source-S',trianglesWorldENH:world}],surfaceMeshNames:['source-S']});
  const release=index.registerSurface(provider);
  let q;
  for(const tri of world){
   const mid=[0,1,2].map(j=>(tri[0][j]+tri[1][j]+tri[2][j])/3);
   q={east:mid[0],north:mid[1],heightH:mid[2]+.001,maxDrop:.002,domainId:i.domainId,roomId:id,layerId:layer};
   const hit=index.query(q);assert(hit,sid+' missing floor');
   const e=Math.abs(hit.topH-mid[2]);maxError=Math.max(maxError,e);assert(e<1e-6&&hit.normal[2]>.99999);samples++;
  }
  for(const hole of voids){
   // All source staircase voids are convex quadrilaterals.
   assert.equal(hole.length,4);
   const mid=hole[0].map((_,j)=>hole.reduce((a,v)=>a+v[j],0)/hole.length);
   assert(inside(mid,hole));
   const v=place(mid,t);
   assert.equal(index.query({east:v[0],north:v[1],heightH:v[2]+.001,maxDrop:.002,domainId:i.domainId,roomId:id,layerId:layer}),null,sid+' bridged source void');holeChecks++;
  }
  assert(q);assert.equal(index.query({...q,roomId:'other-house'}),null);wrongRoom++;
  assert.equal(index.query({...q,layerId:'other-floor'}),null);wrongLayer++;
  release();release();assert.equal(index.query(q),null);releaseChecks++;
  triangles+=world.length;stats.triangles+=world.length;
 }
 for(const f of d.floors){
  assert(f.outline.every(v=>Math.abs(v[2]-f.elevation)<1e-6));
  const holes=f.floorVoids.map(p=>p.map(v=>[v[0],v[1],f.elevation]));
  verify('floor-'+f.level,'floor:'+f.level,exactTriangulation(f.outline,holes,f.elevation),holes);
  floorGroups++;stats.floors++;stats.voids+=holes.length;
 }
 for(const st of d.stairs)for(const [j,x] of st.treads.entries()){
  verify('tread-'+st.fromLevel+'-'+j,'stair:'+st.fromLevel+':'+st.toLevel,exactTriangulation(x.polygon,[],x.height));
  treadGroups++;stats.treads++;
 }
 placements.push(stats);
}
assert.equal(masters.size,8);assert.equal(placements.length,20);assert.equal(floorGroups,40);assert.equal(holeChecks,20);
const report={candidateOnly:true,mountAllowed:false,referenceAB:AB,registrySha256:sha(fs.readFileSync(base+'registry-candidate.json')),sourceHashes,masters:masters.size,placements:placements.length,floorGroups,treadGroups,triangles,samples,holeChecks,wrongLayer,wrongRoom,releaseChecks,maxError,perPlacement:placements,scope:'actual D R5 analytic floor and stair polygons, constrained hole triangulation and AB provider calls; C fixed donor excluded; no real mesh wall/capsule, doorway state or controller validation'};
console.log('D6_DWELLING_RECEIPT '+JSON.stringify(report));
