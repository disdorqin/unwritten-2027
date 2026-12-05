/** C12 incremental closed review only. No host or authority; donor/ramps remain external. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const ref='1bfc9764cef2a6a4c180a1b2202d2cd39c8f7132',pin=path.resolve('.evidence/c6-shared-pinned',ref);
const imports=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts'];
for(const p of imports)assert.equal(hash(path.join(pin,p)),sha(execFileSync('git',['show',ref+':'+p])));
const [{buildCompiledRegistry},{SupportResourceRegistry},{SupportIndex}]=await Promise.all(imports.map(p=>import(pathToFileURL(path.join(pin,p)).href)));
const baseHash='0e0996eed7c713b7cc46a39944cac965ed976cf560bccc58be890d84c050d7c7';
assert.equal(hash(base+'registry-candidate.json'),baseHash);
const reg=read(base+'registry-candidate.json'),chunks=structuredClone(reg.registryPayload.chunks),by=new Map(chunks.map(c=>[c.chunkId,c]));assert.equal(by.size,94);
const interior=read(base+'f1-interiors.json'),upper=read(base+'f1-upper-ring.json'),caps=read(base+'c03-crystal-closures.json'),doors=read(base+'c05-doors.json'),bakes=read(base+'c10-context-bake-summary.json');
const yaw=q=>2*Math.atan2(q[2],q[3]),qz=t=>[0,0,Math.sin(t/2),Math.cos(t/2)],rotate=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]];
const world=(p,o)=>rotate(p,yaw(o.rotation)).map((v,i)=>v+o.worldOrigin[i]);
function compose(o,t){assert.deepEqual(t.scale,[1,1,1]);return {position:world(t.position,o),rotation:qz(yaw(o.rotation)+yaw(t.rotation)),scale:t.scale};}
function corners(lo,hi,o){return [lo[0],hi[0]].flatMap(x=>[lo[1],hi[1]].flatMap(y=>[lo[2],hi[2]].map(z=>world([x,y,z],o))));}
const changed=new Set(),rooms=[],portals=[],placements=[],deps=new Map();
function append(o,m,id,expectedHash){
 assert.equal(hash(m),expectedHash);const c=by.get(o.baseChunk??o.ownerChunk),v=read(m);assert(c);assert.equal(c.domainId,o.domainId);
 const a=new Map(c.assets.map(x=>[x.assetId,x]));for(const x of v.assets){if(a.has(x.assetId))assert.deepEqual(a.get(x.assetId),x);else c.assets.push(x);}
 const localRooms=(o.rooms??[]).map(r=>({id:c.chunkId+'/'+r.id,layerId:c.domainId+'@'+(o.worldOrigin[2]+r.bounds[0][2]),boundsLocal:r.bounds,worldCorners:corners(...r.bounds,o),candidateOnly:true}));
 rooms.push(...localRooms);
 for(const p of o.portals??[]){assert.equal(p.authority,'unbound');portals.push({chunkId:c.chunkId,a:c.chunkId+'/'+p.a,b:c.chunkId+'/'+p.b,point:world(p.point,o),width:p.width,height:p.height,authority:'unbound',enabled:false});}
 for(const i of v.instances){const def=v.assets.find(a=>a.assetId===i.assetId),t=compose(o,i.transform);const inst={...i,instanceId:id+'.'+i.instanceId,domainId:c.domainId,chunkId:c.chunkId,transform:t};c.instances.push(inst);
  // Keep shared walls/floors unscoped: room membership is advisory, not a collision filter.
  const pts=corners(def.visual.bounds.min,def.visual.bounds.max,{worldOrigin:i.transform.position,rotation:i.transform.rotation});
  const hits=localRooms.filter(r=>pts.every(p=>p.every((v,j)=>v>=r.boundsLocal[0][j]+1e-5&&v<=r.boundsLocal[1][j]-1e-5)));
  placements.push({instanceId:inst.instanceId,assetId:i.assetId,chunkId:c.chunkId,domainId:c.domainId,strictInteriorRoom: hits.length===1?hits[0].id:null,collisionScope:'domain-shared',layerId:hits.length===1?hits[0].layerId:null});
 }
 const pts=corners(v.bounds.min,v.bounds.max,o);c.bounds={min:c.bounds.min.map((x,j)=>Math.min(x,...pts.map(p=>p[j]))),max:c.bounds.max.map((x,j)=>Math.max(x,...pts.map(p=>p[j])))};changed.add(c.chunkId);
}
for(const o of interior.overlays)append(o,o.manifest,o.pack,o.manifestSha256);
const u=by.get(upper.baseChunk),removed=u.instances.filter(i=>i.assetId===upper.omitAsset);assert.equal(removed.length,1);u.instances=u.instances.filter(i=>i.assetId!==upper.omitAsset);u.assets=u.assets.filter(a=>a.assetId!==upper.omitAsset);append(upper,upper.manifest,upper.pack,upper.manifestSha256);
for(const o of caps.placements){const a=caps.assets.find(x=>x.pack===o.assetPack);append(o,a.manifest,o.id,a.manifestSha256);}
for(const o of doors.instances){const c=by.get(o.chunkId),i=c.instances.find(i=>i.instanceId===o.instanceId);assert.deepEqual(i.transform,o.originalTransform);assert.equal(o.enabled,false);i.transform=o.closed;changed.add(c.chunkId);}
const all=chunks.flatMap(c=>c.instances);assert.equal(new Set(all.map(i=>i.instanceId)).size,all.length);assert.equal(all.filter(i=>i.assetId===upper.omitAsset).length,0);
assert(!all.some(i=>/f1-mine-apron-cap|f1-mine-rear-cap|r4-legacy-bridge-mine|r4-legacy-mouth-mine/.test(i.assetId)));
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')},comp=buildCompiledRegistry(chunks,opts),digest=sha(JSON.stringify(comp));assert.equal(sha(JSON.stringify(buildCompiledRegistry([...chunks].reverse(),opts))),digest);
function resource(uri,kind){const f=path.resolve('public'+uri);assert(f.startsWith(path.resolve('public/models')+path.sep));const b=fs.readFileSync(f);deps.set(uri,{uri,kind,sha256:sha(b),bytes:b.length});return b;}
for(const a of Object.values(comp.sharedAssets)){resource(a.collision.uri,'S');for(const l of a.visual.lods){const b=resource(l.uri,'V');if(l.uri.endsWith('.glb')){const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));for(const im of j.images??[]){if(im.uri&&!im.uri.startsWith('data:'))resource(path.posix.resolve(path.posix.dirname(l.uri),im.uri),'V');}}}}
const ix=new SupportIndex(),leases=new SupportResourceRegistry(ix,async u=>read('public'+u)),domains=[];
for(const domainId of new Set(chunks.map(c=>c.domainId))){let count=0;for(const c of chunks.filter(c=>c.domainId===domainId))for(const i of c.instances){const a=c.assets.find(a=>a.assetId===i.assetId);await leases.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});count++;}
 const capsTests=caps.placements.filter(o=>o.domainId===domainId).map(o=>({id:o.id,blocked:ix.bodyBlocked({east:o.worldOrigin[0],north:o.worldOrigin[1],standH:o.worldOrigin[2],supportHeight:o.worldOrigin[2],radius:.27,bodyHeight:1.8,domainId}),safe:!!ix.query({east:o.safeInsideWorld[0],north:o.safeInsideWorld[1],heightH:o.safeInsideWorld[2]+.03,maxDrop:.06,domainId})}));assert(capsTests.every(x=>x.blocked&&x.safe));const colliders=ix.size,released=leases.releaseDomain(domainId);assert.equal(released,count);assert.equal(ix.size,0);assert.equal(leases.activeLeaseCount,0);domains.push({domainId,instances:count,colliders,released,capsTests});}
const resources=[...deps.values()].sort((a,b)=>a.uri.localeCompare(b.uri));
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,completion:'PARTIAL_C_OWNED_CLOSED_AGGREGATE',referenceAB:ref,baseHash,compiledSha256:digest,counts:{chunks:chunks.length,assets:Object.keys(comp.sharedAssets).length,instances:all.length,changedChunks:changed.size,resources:resources.length,closedDoors:doors.instances.length,crystalCaps:caps.placements.length,overlayRooms:rooms.length,overlayPortals:portals.length},changedChunks:[...changed].sort(),domainReceipts:domains,roomMetadata:{rooms,portals,placements,scope:'advisory room/layer only; shared S remains domain-scoped, no portal authority'},resourceDigest:sha(JSON.stringify(resources)),sourceInputs:Object.fromEntries(['f1-interiors.json','f1-upper-ring.json','c03-crystal-closures.json','c05-doors.json','c10-context-bake-summary.json','c02-selection.json','c06-tread-minimal.json','c08-ramp-clearance.json'].map(p=>[p,hash(base+p)])),chunkDigests:chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),lighting:{selected:false,verified:bakes.results.map(x=>x.pack),reason:'runtime shader/quality pending'},externalHold:['D fixed homes: AB step/contact and exact combined replay','original R4 link cut/open and legacy activity authority','original ramps and cross-domain transfer','AB room/layer integration','C18-C20 host approval'],scope:'default closed C-owned assets only, no old wall replacement, no omitted-neighbor frontier caps, no D assets or ramp authority. Not complete C12 and not host-ready.'}));
