/* Actual station floor/room scope replay on AB's scoped sidecar API.
 * Data fixtures only, no authority, no extra runtime or registry mount. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const AB='fb73264e8ae0e297b3fe50337d66d9ed42459059';
const root=process.cwd(),base='assets-source/world-v4/review-d6-pre/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const r=read(base+'registry-candidate.json'),room=read(base+'room-streaming-candidate.json'),a=read(base+'activities-candidate.json');
assert([r,room,a].every(x=>x.candidateOnly&&!x.mountAllowed));
const cache=path.join(root,'.evidence/d6-pre-ab-contract',AB),sourceHashes={};
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const b=execFileSync('git',['show',AB+':'+f]);sourceHashes[f]=sha(b);
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts');
const {parseCollisionSidecar,toSupportColliders}=await imp('src/client/engine/physics/collision-sidecar.ts');
const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const ids=new Map(r.registryPayload.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i])));
const roomById=new Map();let resourceChecks=0,adjacencyChecks=0;
for(const [key,g] of Object.entries(room.groups)){
 assert.equal(g.id,key);assert(!g.mountAllowed&&g.N==='unbound'&&!g.support.ready&&g.support.independentOfVisualTier);
 assert.deepEqual([...g.support.placementIds].sort(),[...g.instances].sort());
 for(const id of g.instances){assert(ids.has(id));assert(!roomById.has(id),'duplicate room membership '+id);roomById.set(id,key);}
 for(const p of g.P){assert(room.groups[p]);adjacencyChecks++;}
 for(const uri of [...g.nearBudget.resourceUris,...g.support.sourceSidecarUris]){assert(r.resourceIndex[uri],uri);resourceChecks++;}
}
assert.equal(roomById.size,321);assert.equal(Object.keys(room.groups).length,39);
for(const p of room.portals){
 assert(!p.enabled&&p.authority===null);
 if(p.from&&p.to){assert(room.groups[p.from]&&room.groups[p.to]);}
}
assert.equal(room.portals.length,19);
const fixture=[],payloads=new Map(),leases=new Map();
const index=new SupportIndex();
let fetches=0;
const sri=new SupportResourceRegistry(index,async uri=>{fetches++;assert(payloads.has(uri));return payloads.get(uri);});
const scoped=(b,roomId,layerId)=>{
 assert((b.yawRadians??b.yaw??0)===0,'source oriented box not v2 local AABB');
 assert(b.centerENH.length===3&&b.sizeENH.every(x=>x>0));
 return {min:b.centerENH.map((x,j)=>x-b.sizeENH[j]/2),max:b.centerENH.map((x,j)=>x+b.sizeENH[j]/2),roomId,layerId};
};
const floorBox=(center,size)=>({centerENH:center,sizeENH:size});
let floors=0,blockers=0;
async function register(id,roomId,layerId,floor,block,rawSource,reason){
 const i=ids.get(id),s=r.sidecarIndex[i.assetId],def=r.assetDefinitions[i.assetId];
 assert.equal(roomById.get(id),roomId);
 const uri='offline-scope-fixture/'+id;
 const raw={schemaVersion:2,assetId:i.assetId,source:rawSource,frame:{space:'instance-local',axes:'ENH'},floors:floor.map(x=>scoped(x,roomId,layerId)),colliders:block.map(x=>scoped(x,roomId,layerId))};
 const resolved=toSupportColliders(parseCollisionSidecar(raw,i.assetId),id,i.transform);
 assert(!resolved.truncated);
 for(const c of [...resolved.floors,...resolved.blockers]){assert.equal(c.roomId,roomId);assert.equal(c.layerId,layerId);}
 payloads.set(uri,raw);
 const lease=await sri.acquire({assetId:i.assetId,revision:def.revision,uri,domainId:i.domainId,chunkId:i.chunkId,instanceId:id,transform:i.transform});
 assert.equal(lease.colliderIds.length,floor.length+block.length);
 leases.set(id,{lease,roomId,layerId,i,resolved});
 floors+=floor.length;blockers+=block.length;
 fixture.push({id,assetId:i.assetId,roomId,layerId,source:s.source.path,sourceSha256:s.source.sha256,reason,floors:floor.length,blockers:block.length});
}
const local=id=>{const s=r.sidecarIndex[ids.get(id).assetId];const bytes=fs.readFileSync(s.source.path);assert.equal(sha(bytes),s.source.sha256);return JSON.parse(bytes);};
// Actual builder creates the first box as floor slab, all later boxes
// as walls/ceiling/guards; the stair entry landing also uses this ordering.
for(const h of [-6,0,6]){
 const key='deck-'+(h<0?h:'+'+h),layer='deckH:'+h;
 for(const id of ['spine-'+h,'landing-'+h]){
  const d=local(id);assert.equal(d.kind,'explicit-structure');
  assert.deepEqual(d.boxes[0].centerENH,id.startsWith('spine')?[0,0,-.15]:[1.5,0,-.15]);
  assert.deepEqual(d.boxes[0].sizeENH,id.startsWith('spine')?[48,8,.3]:[3,7,.3]);
  await register(id,key,layer,[d.boxes[0]],d.boxes.slice(1),r.sidecarIndex[ids.get(id).assetId].source.path,'source builder exact floor slab first; remaining authored boxes block');
 }
}
for(const h of [-6,0]){
 const id='stairs-'+h,d=local(id),key='stair-'+h;
 assert.equal(d.treadCentersENH.length,34);assert.equal(d.treadMetres,.33);assert.equal(d.widthMetres,1.8);
 // Exact generator dimensions, not arbitrary thickness: each real tread and
 // intermediate slab is .18m thick, from sky-space-station-r2.py.
 const f=d.treadCentersENH.map(([e,n,z])=>floorBox([e,n,z-.09],[d.treadMetres,d.widthMetres,.18]));
 const [e0,e1,n0,n1,z]=d.landingBoundsENH;f.push(floorBox([(e0+e1)/2,(n0+n1)/2,z-.09],[e1-e0,n1-n0,.18]));
 await register(id,key,'stairH:'+h,f,d.guardBoxes,r.sidecarIndex[ids.get(id).assetId].source.path,'34 source treads + intermediate landing; source 0.18m slab thickness; sloped rails remain mesh-provider blocked');
 for(const sign of [-1,1]){
  const leaf='west-leaf-'+h+'-'+sign,raw=local(leaf);
  assert(raw.closedByDefault&&raw.supports===false);
  const rec=r.dynamic.find(x=>x.instanceId===leaf);
  assert(rec&&!rec.enabled&&rec.approvedBinding===null);
  await register(leaf,'deck-'+(h<0?h:'+'+h),'deckH:'+h,[],raw.boxes,r.sidecarIndex[ids.get(leaf).assetId].source.path,'closed default only; no motion or access');
 }
}
assert.equal(leases.size,12);
let floorHits=0,wrongRooms=0,wrongLayers=0,blockedHits=0,closedHits=0,releaseChecks=0;
const center=c=>[c.polygon.reduce((n,p)=>n+p[0],0)/c.polygon.length,c.polygon.reduce((n,p)=>n+p[1],0)/c.polygon.length];
for(const [id,{roomId,layerId,i,resolved}] of leases){
 for(const c of resolved.floors){
  const [east,north]=center(c);
  const q={east,north,heightH:c.topH+.001,maxDrop:.002,domainId:i.domainId,roomId,layerId};
  const hit=index.query(q);assert(hit&&Math.abs(hit.topH-c.topH)<1e-6,id+' floor '+c.id);
  floorHits++;
  assert.equal(index.query({...q,roomId:'other-room'}),null);wrongRooms++;
  assert.equal(index.query({...q,layerId:'other-layer'}),null);wrongLayers++;
 }
 for(const c of resolved.blockers){
  const [east,north]=center(c);
  const q={east,north,standH:c.bottomH-.02,bodyHeight:1.8,radius:.001,domainId:i.domainId,roomId,layerId};
  assert(index.bodyBlocked(q),c.id);blockedHits++;
  assert(!index.bodyBlocked({...q,roomId:'other-room'}),c.id);wrongRooms++;
  assert(!index.bodyBlocked({...q,layerId:'other-layer'}),c.id);wrongLayers++;
  if(id.startsWith('west-leaf'))closedHits++;
 }
}
// All three deck spines overlap in XY, but only the requested layer wins.
const domain=leases.get('spine-0').i.domainId;
for(const h of [-6,0,6]){
 const q={east:256,north:344,heightH:6.01,maxDrop:12.02,domainId:domain,roomId:'deck-'+(h<0?h:'+'+h),layerId:'deckH:'+h};
 assert(Math.abs(index.query(q).topH-h)<1e-7);
}
for(const [id,{lease,roomId,layerId,i,resolved}] of leases){
 assert(lease.release());assert(!lease.release());releaseChecks++;
 // Other rooms sharing this source asset must retain their independent placement lease.
 for(const [other,o] of leases){
  if(other===id||o.released||!o.resolved.floors.length)continue;
  const c=o.resolved.floors[0],[east,north]=center(c);
  const hit=index.query({east,north,heightH:c.topH+.001,maxDrop:.002,domainId:o.i.domainId,roomId:o.roomId,layerId:o.layerId});
  assert(hit,other+' released by unrelated placement '+id);
 }
 leases.get(id).released=true;
}
assert.equal(index.size,0);assert.equal(sri.activeLeaseCount,0);assert.equal(fetches,12);
const report={candidateOnly:true,mountAllowed:false,referenceAB:AB,sourceHashes,registrySha256:sha(fs.readFileSync(base+'registry-candidate.json')),roomSha256:sha(fs.readFileSync(base+'room-streaming-candidate.json')),roomGroups:39,partitionedInstances:321,portals:19,adjacencyChecks,resourceChecks,fixtures:fixture,leases:12,floors,blockers,floorHits,blockedHits,closedHits,wrongRooms,wrongLayers,overlappingDeckChecks:3,releaseChecks,activeAfterRelease:0,fetches,visualFetches:0,scope:'offline per-placement scoped fixture only; no mounted registry, no room streaming/authority. Scope encoded in unique fixture URI; production shared S needs placement-specific scope metadata or equivalent lease binding. Sloped stair rails and original mesh/BSP blockers remain pending.'};
console.log('D6_ROOM_SCOPE_RECEIPT '+JSON.stringify(report));
