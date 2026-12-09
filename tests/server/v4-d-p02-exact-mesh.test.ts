import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createDP02ExactMeshPreparation,dP02ExactRegistryPin,deriveExactStationSidecar} from '../../src/server/d-p02-exact-mesh-preparation.mjs';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../src/client/engine/physics/support-resource-registry';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('all 45 station placements consume exact source triangle V/S; isolated closed selection only',{timeout:120000},async()=>{
 const scratch=mkdtempSync(join(process.cwd(),'.d-p02-exact-test-'));
 try{
  const p=createDP02ExactMeshPreparation(process.cwd(),scratch),r=p.registry;
  assert.equal(p.sha256,dP02ExactRegistryPin);assert.equal(r.chunks.length,8);
  assert.equal(r.chunks.reduce((n,c)=>n+c.instances.length,0),45);
  assert.equal(Object.keys(r.sharedAssets!).length,28);assert.equal(p.sourceBytes.size,28);assert.deepEqual(readdirSync(scratch),[]);
  assert.equal(p.generated.reduce((n,a)=>n+a.triangles,0),38580);assert.equal(p.generated.reduce((n,a)=>n+a.placements,0),12);
  const read=(uri:string)=>{const b=p.sourceBytes.get('/d-p02-exact-source/'+uri);assert.ok(b,uri);return b};
  let fetched=0,triangles=0,probes=0;
  const index=new SupportIndex(),resources=new SupportResourceRegistry(index,async uri=>{fetched++;return JSON.parse(read(uri).toString())});
  const leases=[];
  try{
   for(const c of r.chunks)for(const i of c.instances){
    const a=r.sharedAssets![i.assetId]!,b=read(a.collision.uri);
    assert.equal(b.length,a.collision.byteLength);assert.equal(sha(b),a.collision.sha256);
    const raw=parseCollisionSidecar(JSON.parse(b.toString()),a.assetId);
    const lease=await resources.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId:c.domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});leases.push(lease);
    if(!raw.obstacles?.length)continue;
    const t=raw.obstacles[0]!,v=t.vertices;
    triangles+=t.triangles.length;
    const res=toSupportColliders(raw,i.instanceId,i.transform,{domainId:c.domainId});
    const obstacle=res.surfaces.find(s=>s.id.includes(':obstacle:'))!;assert.ok(obstacle);
    assert.equal(lease.surfaceIds.length,raw.surfaces?.length?2:1);
    const q=i.transform.rotation,yaw=2*Math.atan2(q[2],q[3]),co=Math.cos(yaw),si=Math.sin(yaw);
    const [e,n,h]=i.transform.position;
    // Actual nondegenerate source triangle centroids, not a fake box. Each
    // contains a point in the 1.8m vertical capsule and must block.
    for(let k=0;k<t.triangles.length;k+=137){
     const [a,b,cc]=t.triangles[k]!.map(j=>v[j]!),u=b.map((x,j)=>x-a[j]!),w=cc.map((x,j)=>x-a[j]!);
     if(Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])<1e-8)continue;
     const [x,y,z]=[0,1,2].map(j=>(a[j]!+b[j]!+cc[j]!)/3);
     const foot={east:e+co*x-si*y,north:n+si*x+co*y,standH:h+z-.1,radius:.27,bodyHeight:1.8};
     assert.equal(obstacle.blocksBody!(foot),true,i.instanceId+' triangle '+k);
     assert.equal(index.bodyBlocked({...foot,domainId:c.domainId}),true);
     assert.equal(index.bodyBlocked({...foot,domainId:'town'}),false);
     probes++;
    }
   }
   assert.equal(leases.length,45);assert.equal(triangles,176320);
   assert.equal(resources.activeLeaseCount,45);
  }finally{for(const l of leases.reverse())assert.ok(l.release());}
  assert.equal(resources.activeLeaseCount,0);assert.equal(index.size,0);assert.equal(index.diagnostics.analyticSurfaces,0);
  const row=JSON.parse(readFileSync('assets-source/world-v4/space/d-p02-aperture-runtime-v1/complex-mesh-source.json','utf8')).rows[0];
  const visual=readFileSync('public'+row.geometryUri);visual[20]^=1;assert.throws(()=>deriveExactStationSidecar(visual,row,{}),/identity mismatch/);
  console.log('D_P02_EXACT_MESH '+JSON.stringify({registry:p.sha256,placements:45,exactMeshPlacements:12,triangles,probes,fetched,residual:0,generated:p.generated,authority:'none',entryAllowed:false}));
 }finally{rmSync(scratch,{recursive:true,force:true});}
});
