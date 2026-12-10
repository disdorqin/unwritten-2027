import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {beginTriangleObstacleProvider,SupportIndex} from '../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../src/client/engine/physics/support-resource-registry';
import type {Transform} from '../../src/shared/world-v4/schema';
type V=[number,number,number];
const root=fileURLToPath(new URL('../..',import.meta.url)),review='assets-source/world-v4/review-d6-pre/';
const read=(file:string)=>readFileSync(resolve(root,file));
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const json=(file:string)=>JSON.parse(read(file).toString('utf8'));
const domainId='d-exact-obstacle-review';
const q=(e:number,n:number,h:number,r=.27,body=1.8)=>({east:e,north:n,standH:h,radius:r,bodyHeight:body,domainId});
test('two-sided triangle obstacle preserves aperture, slope, height band and rollback',async()=>{
 const id='test-obstacle',vertices:V[]=[[0,-2,0],[0,-.6,0],[0,-.6,3],[0,-2,3],[0,.6,0],[0,2,0],[0,2,3],[0,.6,3],
  [2,0,0],[4,0,4],[4,2,4]];
 const triangles:V[]=[[0,1,2],[0,2,3],[4,5,6],[4,6,7],[8,9,10]];
 const builder=beginTriangleObstacleProvider({id,domainId,vertices,triangles});
 assert.equal(builder.step(2),false);assert.throws(()=>builder.finish(),/incomplete/);assert.equal(builder.step(3),true);
 const support=new SupportIndex(),release=support.registerSurface(builder.finish());
 assert.equal(support.bodyBlocked(q(.2,-1,0)),true);assert.equal(support.bodyBlocked(q(-.2,-1,0)),true);
 assert.equal(support.bodyBlocked(q(0,0,0)),false,'opening must not be filled by wall AABB');
 assert.equal(support.bodyBlocked(q(0,-1,3.01)),false,'no blocker above wall');
 assert.equal(support.bodyBlocked(q(3.7,.4,0)),false,'sloped face is above body at this point');
 assert.equal(support.bodyBlocked(q(3.7,.4,3)),true);
 assert.equal(support.query({east:0,north:-1,heightH:5,maxDrop:10,domainId}),null,'obstacle may not grant a floor');
 assert.equal(support.bodyBlocked({...q(0,-1,0),domainId:'wrong'}),false);release();
 assert.equal(support.diagnostics.analyticSurfaces,0);
 const raw={schemaVersion:2,assetId:id,source:'test',frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],obstacles:[{id:'wall',vertices,triangles}]};
 const reg=new SupportResourceRegistry(support,async()=>raw,0);
 const lease=await reg.acquire({assetId:id,revision:'fixture',uri:'fixture',domainId,chunkId:'chunk',instanceId:'placed',transform:{position:[10,20,5],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2],scale:[1,1,1]}});
 assert.equal(support.bodyBlocked(q(11,20,5)),true);assert.equal(support.bodyBlocked(q(10,20,5)),false);
 assert.equal(lease.release(),true);assert.equal(support.diagnostics.analyticSurfaces,0);
});
function transform(p:V,t:Transform):V{
 const v=p.map((x,i)=>x*t.scale[i]),[x,y,z,w]=t.rotation;
 const a=2*(y*v[2]-z*v[1]),b=2*(z*v[0]-x*v[2]),c=2*(x*v[1]-y*v[0]);
 return [t.position[0]+v[0]+w*a+y*c-z*b,t.position[1]+v[1]+w*b+z*a-x*c,t.position[2]+v[2]+w*c+x*b-y*a];
}
test('50 fixed D obstacle source identities, all 1184 placements classified and exact provider samples',{timeout:120000},async()=>{
 const packet=json(review+'r6-provider-obstacle.json'),registryBytes=read(review+'registry-candidate.json');
 assert.equal(sha(registryBytes),packet.sourceRegistrySha256);
 const registry=JSON.parse(registryBytes.toString('utf8')),decoded=JSON.parse(execFileSync('python',['-B','tests/world-v4/read-d-fixed-meshes.py',root],{encoding:'utf8',maxBuffer:128*1024*1024}));
 const meshById=new Map<string,{vertices:V[];triangles:V[]}>(decoded.map((m:any)=>[m.assetId,m]));
 const rows:any[]=[];let totalPlacements=0,checks=0,providerPlacements=0,faces=0;
 for(const a of packet.assets){
  const source=read(a.source),v=read('public'+a.geometry.uri);assert.equal(sha(Buffer.from(source.toString('utf8').replace(/\r?\n/g,'\r\n'))),a.sourceSha256);assert.equal(sha(v),a.geometry.sha256);
  const placements=Object.entries(registry.placements).filter(([,p]:[string,any])=>p.assetId===a.assetId) as [string,any][];
  assert.equal(placements.length,a.placementCount);totalPlacements+=placements.length;
  assert.equal(a.mountAllowed,false);assert.equal(a.obstacleInput.support,false);
  const mesh=meshById.get(a.assetId)!;assert.ok(mesh);
  const decorative=a.kind.includes('visual candidate only')||a.kind.includes('outside tower walking volume')||a.kind.includes('overhead department sign');
  if(decorative){
   rows.push({assetId:a.assetId,kind:a.kind,placements:placements.length,status:'visual-only-review',reason:'source scope excludes gameplay support; no collider promotion'});
   continue;
  }
  // For each placement sample the actual transformed mesh, not a generic box.
  // This proves capability only: pressure seal/door occupancy/footprint policy
  // still belong to the D host admission.
  const raw={schemaVersion:2,assetId:a.assetId,source:a.source,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],obstacles:[{id:'actual-source',vertices:mesh.vertices,triangles:mesh.triangles}]};
  const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async()=>raw,0);
  let localChecks=0;
  for(const [instanceId,p] of placements){
   const t=p.compiledTransform as Transform;
   assert.ok([...t.position,...t.rotation,...t.scale].every(Number.isFinite));
   const lease=await reg.acquire({assetId:a.assetId,revision:a.sourceSha256,uri:a.source,domainId,chunkId:p.sourceChunk,instanceId,transform:t});
   try{
    const eligible=mesh.triangles.filter(([ia,ib,ic])=>{
     const [x,y,z]=[mesh.vertices[ia],mesh.vertices[ib],mesh.vertices[ic]],u=y.map((v,i)=>v-x[i]),v=z.map((v,i)=>v-x[i]);
     return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>=1e-7;
    });
    assert.ok(eligible.length);
    for(let i=0;i<Math.min(4,eligible.length);i++){
     const tri=eligible[Math.floor(i*eligible.length/Math.min(4,eligible.length))],verts=tri.map(j=>transform(mesh.vertices[j],t)),center=[0,1,2].map(k=>verts.reduce((sum,v)=>sum+v[k],0)/3) as V;
     assert.equal(support.bodyBlocked(q(center[0],center[1],center[2]-.1,.01,.2)),true,a.assetId+' '+instanceId+' exact face centroid');
     assert.equal(support.bodyBlocked({...q(center[0],center[1],center[2]-.1,.01,.2),domainId:'wrong'}),false);
     assert.equal(support.query({east:center[0],north:center[1],heightH:center[2]+2,maxDrop:4,domainId}),null);
     localChecks++;
    }
   }finally{assert.equal(lease.release(),true)}
   assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(reg.activeLeaseCount,0);assert.equal(reg.parsedSidecarCount,0);
   providerPlacements++;faces+=mesh.triangles.length;
  }
  checks+=localChecks;rows.push({assetId:a.assetId,kind:a.kind,placements:placements.length,status:'exact-obstacle-provider',checks:localChecks,sourceTriangles:mesh.triangles.length});
 }
 assert.equal(rows.length,50);assert.equal(totalPlacements,1184);
 console.log('C_D_OBSTACLE_COVERAGE '+JSON.stringify({rows,assets:rows.length,totalPlacements,providerPlacements,providerAssets:rows.filter(r=>r.status==='exact-obstacle-provider').length,visualOnly:rows.filter(r=>r.status==='visual-only-review').length,checks,faces,authority:'none'}));
});
