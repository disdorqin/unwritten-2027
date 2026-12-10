import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../src/client/engine/physics/support-resource-registry';
import type {Transform} from '../../src/shared/world-v4/schema';
type V=[number,number,number];
const root=fileURLToPath(new URL('../..', import.meta.url)),review='assets-source/world-v4/review-d6-pre/';
const read=(file:string)=>readFileSync(resolve(root,file));
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const json=(file:string)=>JSON.parse(read(file).toString('utf8'));
const registryBytes=read(review+'registry-candidate.json'),registry=JSON.parse(registryBytes.toString('utf8'));
const domainId='d-fixed-exact-dynamic-review';
const q=(e:number,n:number,h:number,r=.01,body=.2)=>({east:e,north:n,standH:h,radius:r,bodyHeight:body,domainId});
const sq=(v:V)=>({east:v[0],north:v[1],heightH:v[2]+.01,maxDrop:.02,domainId});
function transform(p:V,t:Transform):V{
 const v=p.map((x,i)=>x*t.scale[i]),[x,y,z,w]=t.rotation;
 const a=2*(y*v[2]-z*v[1]),b=2*(z*v[0]-x*v[2]),c=2*(x*v[1]-y*v[0]);
 return [t.position[0]+v[0]+w*a+y*c-z*b,t.position[1]+v[1]+w*b+z*a-x*c,t.position[2]+v[2]+w*c+x*b-y*a];
}
function faces(vertices:V[],triangles:V[],t:Transform,walkable=false){
 return triangles.map(tri=>{
 const [a,b,c]=tri.map(i=>transform(vertices[i],t)),u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
 const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 return {center:[0,1,2].map(i=>(a[i]+b[i]+c[i])/3) as V,normal:n,length:Math.hypot(...n)};
 }).filter(f=>f.length>1e-7&&(!walkable||Math.abs(f.normal[2])/f.length>.999));
}
function packet(name:string){
 const p=json(review+'r6-provider-'+name+'.json');assert.equal(sha(registryBytes),p.sourceRegistrySha256);return p.assets as any[];
}
function source(a:any){
 const bytes=read(a.source);assert.equal(sha(Buffer.from(bytes.toString('utf8').replace(/\r?\n/g,'\r\n'))),a.sourceSha256);assert.equal(sha(read('public'+a.geometry.uri)),a.geometry.sha256);
 assert.equal(a.mountAllowed,false);return JSON.parse(bytes.toString('utf8'));
}
function placements(a:any){
 const p=Object.entries(registry.placements).filter(([,p]:[string,any])=>p.assetId===a.assetId) as [string,any][];
 assert.equal(p.length,a.placementCount);return p;
}
function decode(category:string){
 return new Map<string,any>(JSON.parse(execFileSync('python',['-B','tests/world-v4/read-d-fixed-meshes.py',root,category],{encoding:'utf8',maxBuffer:128*1024*1024})).map((m:any)=>[m.assetId,m]));
}
test('14 fixed exact sources: verify authored mesh subset, isolated flat-face samples and adapter leases without authority',{timeout:120000},async()=>{
 const assets=packet('exact'),decoded=decode('exact'),rows:any[]=[];let total=0,checks=0,adapterChecks=0;
 for(const a of assets){
 const s=source(a),mesh=decoded.get(a.assetId);assert.ok(mesh);const pp=placements(a);total+=pp.length;
 const subset=s.lowSupport??s.supportTriangles??s,vertices:V[]=subset.verticesENH,triangles:V[]=subset.triangles;
 const adapter=a.kind==='exact-adapter',stateGated=adapter&&!s.state.startsWith('fixed');
 assert.ok(mesh.supportVertexMaxErrorM<.00001,a.assetId+' vertex identity');
 let local=0,hold=0;
 for(const [instanceId,p] of pp){
  const t=p.compiledTransform as Transform;
  // Test the declared adapter itself. For unreviewed low subsets, only
  // isolated individual horizontal source faces are tested, never the whole
  // subset as a navigable surface; a reachable-face/obstacle policy is absent.
  const chosen=adapter?triangles:triangles.filter(tri=>faces(vertices,[tri],t,true).length).slice(0,1);
  if(!chosen.length){hold++;continue;}
  const raw={schemaVersion:2,assetId:a.assetId,source:a.source,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],surfaces:[{id:'authored-review',vertices,triangles:chosen}]};
  const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async()=>raw,0);
  const centers=adapter?faces(vertices,chosen,t).map(f=>f.center):faces(vertices,chosen,t,true).map(f=>f.center);
  assert.ok(centers.length);
  for(const c of centers)assert.equal(support.query(sq(c)),null);
  const lease=await reg.acquire({assetId:a.assetId,revision:a.sourceSha256,uri:a.source,domainId,chunkId:p.sourceChunk,instanceId,transform:t});
  try{for(const c of centers){
    const hit=support.query(sq(c));assert.ok(hit,a.assetId+' source face height');assert.ok(Math.abs(hit.topH-c[2])<1e-6);
    assert.equal(support.query({...sq(c),domainId:'wrong'}),null);local++;
  }}finally{assert.equal(lease.release(),true);}
  for(const c of centers)assert.equal(support.query(sq(c)),null);
  assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(reg.activeLeaseCount,0);
 }
 checks+=local;if(adapter)adapterChecks+=local;
 rows.push({assetId:a.assetId,placements:pp.length,checks:local,noFlatFace:hold,sourceVertexMaxErrorM:mesh.supportVertexMaxErrorM,status:adapter?(stateGated?'adapter-state-gated-hold':'fixed-adapter-component'):'reachable-face-scope-hold'});
 }
 assert.equal(rows.length,14);assert.equal(total,249);
 console.log('C_D_EXACT_COVERAGE '+JSON.stringify({rows,assets:rows.length,placements:total,checks,adapterChecks,authority:'none'}));
});
test('52 fixed dynamic sources: original closed mesh obstacles, all placements and state gates',{timeout:120000},async()=>{
 const assets=['dynamic-0-20','dynamic-20-40','dynamic-40-52'].flatMap(packet),decoded=decode('dynamic'),rows:any[]=[];let total=0,checks=0,closed=0;
 for(const a of assets){
 const s=source(a),mesh=decoded.get(a.assetId);assert.ok(mesh);const pp=placements(a);total+=pp.length;
 let local=0;
 for(const [instanceId,p] of pp){
  const t=p.compiledTransform as Transform,binding=registry.dynamic.find((d:any)=>d.instanceId===instanceId&&d.assetId===a.assetId);
  assert.ok(binding,a.assetId+' '+instanceId+' dynamic record');assert.equal(binding.enabled,false);assert.equal(binding.approvedBinding,null);assert.deepEqual(binding.defaultTransform,t);
  if(a.kind==='hinged-cargo-dock'){
   assert.ok(s.supportVerticesENH.length&&s.triangles.length&&s.liftEvidence);continue;
  }
  const raw={schemaVersion:2,assetId:a.assetId,source:a.source,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],obstacles:[{id:'closed-source',vertices:mesh.vertices,triangles:mesh.triangles}]};
  const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async()=>raw,0);
  const eligible=faces(mesh.vertices,mesh.triangles,t);assert.ok(eligible.length);
  const lease=await reg.acquire({assetId:a.assetId,revision:a.sourceSha256,uri:a.source,domainId,chunkId:p.sourceChunk,instanceId,transform:t});
  try{for(let i=0;i<Math.min(4,eligible.length);i++){
   const c=eligible[Math.floor(i*eligible.length/Math.min(4,eligible.length))].center,query=q(c[0],c[1],c[2]-.1);
   assert.equal(support.bodyBlocked(query),true,a.assetId+' '+instanceId+' closed mesh');
   assert.equal(support.bodyBlocked({...query,domainId:'wrong'}),false);assert.equal(support.query(sq(c)),null);local++;
  }}finally{assert.equal(lease.release(),true);}
  assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(reg.activeLeaseCount,0);closed++;
 }
 checks+=local;rows.push({assetId:a.assetId,placements:pp.length,checks:local,status:a.kind==='hinged-cargo-dock'?'deployment-authority-hold':'closed-obstacle-component'});
 }
 assert.equal(rows.length,52);assert.equal(total,136);assert.equal(closed,134);
 console.log('C_D_DYNAMIC_COVERAGE '+JSON.stringify({rows,assets:rows.length,placements:total,closed,checks,authority:'none'}));
});
