import {assertPinned} from '../underground/pinned-file.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../../src/client/engine/physics/support.ts';
import {SupportResourceRegistry} from '../../../src/client/engine/physics/support-resource-registry.ts';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const folder='assets-source/world-v4/space/d-p02-aperture-runtime-v1';
const receipt=read(folder+'/complex-mesh-source.json');
const row=receipt.rows.find(r=>r.assetId.endsWith('.hab_bay'));
const low=read(row.sidecar).lowSupport;
const vertices=low.verticesENH;
const triangles=low.triangles.filter(ids=>{
 const [a,b,c]=ids.map(i=>vertices[i]),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
 const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);
 return Math.min(a[2],b[2],c[2])>=-.005&&Math.max(a[2],b[2],c[2])<=.22&&l>1e-10&&Math.abs(n[2])>=Math.cos(Math.PI/6)*l;
});
const raw={schemaVersion:2,assetId:row.assetId,source:row.sidecar,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],surfaces:[{id:'verified-low-support-only',vertices,triangles}]};
test('eight hab_bay placements use real low triangles and scoped S-only leases; not body clearance',async()=>{
 assert.equal(sha(folder+'/selection.json'),receipt.selectionSha256);
 assertPinned(row.sidecar,row.sidecarSha256);
 assert.equal(sha('public'+row.geometryUri),row.geometrySha256);
 assert.equal(low.triangles.length,5054);assert.equal(triangles.length,1273);
 assert.equal(row.placements.length,8);assert.equal(receipt.entryAllowed,false);
 const index=new SupportIndex();let fetches=0,probes=0,maxError=0;
 const registry=new SupportResourceRegistry(index,async()=>{fetches++;return raw});
 // Independent ray-plane oracle, in source coordinates, for highest intersected S.
 const centroids=triangles.map(t=>[0,1,2].map(j=>t.reduce((s,i)=>s+vertices[i][j],0)/3));
 const faces=triangles.map(t=>t.map(i=>vertices[i]));
 const expected=centroids.map(([x,y])=>{
  let top=-Infinity;
  for(const [a,b,c] of faces){
   const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1],det=ux*vy-uy*vx;
   if(Math.abs(det)<1e-12)continue;
   const u=((x-a[0])*vy-(y-a[1])*vx)/det,v=(ux*(y-a[1])-uy*(x-a[0]))/det;
   if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)top=Math.max(top,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));
  }
  return top;
 });
 for(const p of row.placements){
  const lease=await registry.acquire({...p,assetId:row.assetId,revision:row.sidecarSha256,uri:row.sidecar});
  assert.equal(lease.surfaceIds.length,1);assert.equal(lease.colliderIds.length,0);
  assert.deepEqual(p.transform.scale,[1,1,1]);
  const [qx,qy,qz,qw]=p.transform.rotation;assert.equal(qx,0);assert.equal(qy,0);
  const yaw=2*Math.atan2(qz,qw),c=Math.cos(yaw),s=Math.sin(yaw),[e,n,h]=p.transform.position;
  for(let i=0;i<centroids.length;i++){
   const [x,y]=centroids[i],q={east:e+c*x-s*y,north:n+s*x+c*y,heightH:h+.221,maxDrop:.3,domainId:p.domainId};
   const hit=index.query(q);assert(hit,JSON.stringify({id:p.instanceId,i,q}));
   assert.equal(hit.instanceId,p.instanceId);assert.equal(hit.surfaceId,lease.surfaceIds[0]);
   const err=Math.abs(hit.topH-(h+expected[i]));maxError=Math.max(maxError,err);assert(err<1e-5,JSON.stringify({i,err}));probes++;
   assert.equal(index.query({...q,domainId:'town'}),null);
  }
  assert(lease.release());assert.equal(lease.release(),false);
  assert.equal(registry.activeLeaseCount,0);assert.equal(index.diagnostics.analyticSurfaces,0);
 }
 assert.equal(fetches,1);assert.equal(probes,10184);
 console.log(JSON.stringify({placements:8,sourceTriangles:1273,probes,wrongDomainRejected:probes,maxHeightErrorM:maxError,fetches,residualLeases:registry.activeLeaseCount,residualSurfaces:index.diagnostics.analyticSurfaces,bodyStatus:receipt.bodyStatus,entryAllowed:false}));
});
