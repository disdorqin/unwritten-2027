/* D6: authored static blocker boxes only, preserve exact source yaw and
 * placement. No mesh approximation, no dynamic state or runtime registration. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const AB='fb73264e8ae0e297b3fe50337d66d9ed42459059',base='assets-source/world-v4/review-d6-pre/',root=process.cwd();
const sha=b=>createHash('sha256').update(b).digest('hex');
const r=JSON.parse(fs.readFileSync(base+'registry-candidate.json'));
assert(r.candidateOnly&&!r.mountAllowed);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const b=execFileSync('git',['show',AB+':'+f]),p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts');
const {parseCollisionSidecar,toSupportColliders}=await imp('src/client/engine/physics/collision-sidecar.ts');
const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const byId=new Map(r.registryPayload.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i])));
const kinds={'actual obstacle boxes and mesh-reference':'obstacles','actual site furnishing obstacle mesh':'boxes','actual solid mining equipment':'boxes','actual research instrument obstacles':'boxes','solid furnishing on existing terrain':'boxes','real roof walls fixtures on independent terrain':'boxes','open-canopy':'posts','open-pavilion':'obstacles'};
const index=new SupportIndex(),assets={},skipped=[];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function place(v,t){
 const p=v.map((v,j)=>v*t.scale[j]),q=t.rotation.slice(0,3),w=t.rotation[3],c=cross(q,p),cc=cross(q,c);
 return p.map((v,j)=>v+2*w*c[j]+2*cc[j]+t.position[j]);
}
let placements=0,blockers=0,sourceRotatedBoxes=0,wrongDomains=0,notSupport=0,exactV2Checks=0,fetches=0,leaseCount=0;
const sidecars=new Map();
const sri=new SupportResourceRegistry(index,async uri=>{fetches++;assert(sidecars.has(uri));return sidecars.get(uri);});
for(const [id,p] of Object.entries(r.placements)){
 const s=r.sidecarIndex[p.assetId];
 const conservatory=['uw.sky.ecology.conservatory-body','uw.sky.ecology.conservatory-glass'].includes(p.assetId);
 const field=conservatory?'obstacles':kinds[s.kind];
 if(!field)continue;
 assert.equal(s.category,'obstacle-provider-required');
 const bytes=fs.readFileSync(s.source.path);assert.equal(sha(bytes),s.source.sha256);
 const raw=JSON.parse(bytes),i=byId.get(id),t=i.transform,domain=i.domainId;
 if(r.assetDefinitions[p.assetId].kind==='dynamic-interactive'||s.requiredSupport){skipped.push({id,reason:'dynamic or support owner'});continue;}
 const boxes=raw[field];assert(Array.isArray(boxes)&&boxes.length);
 // Source min/max is used only when explicitly authored as obstacle record.
 const stat=assets[p.assetId]??={kind:s.kind,field,source:s.source.path,sourceSha256:s.source.sha256,placements:0,blockers:0,sourceRotatedBoxes:0};
 placements++;stat.placements++;
 const v2={schemaVersion:2,assetId:p.assetId,source:s.source.path,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:boxes.map(b=>{
  assert((b.yawRadians??b.yaw??0)===0);
  if(b.min)return {min:b.min,max:b.max};
  return {min:b.centerENH.map((v,j)=>v-b.sizeENH[j]/2),max:b.centerENH.map((v,j)=>v+b.sizeENH[j]/2)};
 })};
 const uri='offline-authored-blockers/'+p.assetId;
 if(sidecars.has(uri))assert.deepEqual(sidecars.get(uri),v2);else sidecars.set(uri,v2);
 const resolved=toSupportColliders(parseCollisionSidecar(v2,p.assetId),id,i.transform);
 assert(!resolved.truncated&&resolved.floors.length===0&&resolved.blockers.length===boxes.length);
 for(const [j,b] of boxes.entries()){
  const c=b.centerENH??b.min?.map((v,j)=>(v+b.max[j])/2),size=b.sizeENH??b.min?.map((v,j)=>b.max[j]-v),yaw=b.yawRadians??b.yaw??0;
  assert(c?.length===3&&size?.length===3&&size.every(v=>Number.isFinite(v)&&v>0)&&Number.isFinite(yaw),id+' '+j);
  const points=[],a=Math.cos(yaw),n=Math.sin(yaw);
  for(const z of [-1,1])for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   const e=x*size[0]/2,no=y*size[1]/2;
   points.push(place([c[0]+a*e-n*no,c[1]+n*e+a*no,c[2]+z*size[2]/2],t));
  }
  assert(points.slice(0,4).every((v,k)=>Math.hypot(v[0]-points[k+4][0],v[1]-points[k+4][1])<1e-7),'tilted source blocker requires mesh '+id);
  const poly=points.slice(0,4).map(v=>v.slice(0,2)),mid=place(c,t),hs=points.map(v=>v[2]),bottomH=Math.min(...hs),topH=Math.max(...hs),cid=id+':authored-blocker:'+j;
  index.insert({id:cid,canonicalId:cid,domainId:domain,instanceId:id,walkable:false,bottomH,topH,polygon:poly,footprint:{west:Math.min(...poly.map(v=>v[0])),east:Math.max(...poly.map(v=>v[0])),south:Math.min(...poly.map(v=>v[1])),north:Math.max(...poly.map(v=>v[1]))}});
  const converted=resolved.blockers[j];
  assert(Math.abs(converted.bottomH-bottomH)<1e-7&&Math.abs(converted.topH-topH)<1e-7);
  assert(converted.polygon.every((v,k)=>Math.hypot(v[0]-poly[k][0],v[1]-poly[k][1])<1e-7));exactV2Checks++;
  const q={east:mid[0],north:mid[1],standH:bottomH-.05,radius:.001,bodyHeight:1.8,domainId:domain};
  assert(index.bodyBlocked(q),cid);assert(!index.bodyBlocked({...q,domainId:'wrong-domain'}),cid);wrongDomains++;
  assert.equal(index.query({east:mid[0],north:mid[1],heightH:topH+.01,maxDrop:.02,domainId:domain}),null);notSupport++;
  assert(index.remove(cid));blockers++;stat.blockers++;
  if(Math.abs(yaw)>1e-9){sourceRotatedBoxes++;stat.sourceRotatedBoxes++;}
 }
 const lease=await sri.acquire({assetId:p.assetId,revision:r.assetDefinitions[p.assetId].revision,uri,domainId:domain,chunkId:i.chunkId,instanceId:id,transform:t});
 assert.equal(lease.colliderIds.length,boxes.length);leaseCount++;
 assert(lease.release());assert(!lease.release());
}
assert.equal(index.size,0);
assert.equal(sri.activeLeaseCount,0);assert.equal(fetches,Object.keys(assets).length);
const summary={candidateOnly:true,mountAllowed:false,referenceAB:AB,registrySha256:sha(fs.readFileSync(base+'registry-candidate.json')),uniqueAssets:Object.keys(assets).length,placements,blockers,sourceRotatedBoxes,wrongDomains,notSupport,exactV2Checks,leaseCount,fetches,activeAfterRelease:0,skipped,assets,scope:'actual authored obstacle records only; public parser, exact box footprint comparison, SupportIndex and S-only leases. Source-declared boxes remain as authored; no replacement of referenced meshes, roof/precise hull or dynamic authority. No production mount.'};
console.log('D6_STATIC_BLOCKER_RECEIPT '+JSON.stringify(summary));
