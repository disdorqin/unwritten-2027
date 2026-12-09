/** C-P01: one nine-chunk closed selection, with the two real frontier caps
 * attached to their owning chunks. Compile using pinned AB; never mount. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const r=read(base+'registry-candidate.json'),first=read(base+'first-item-mine-camp.json'),caps=read(base+'f1-frontier-caps.json'),ref=execFileSync('git',['rev-parse',process.argv[2]??'094699806'],{encoding:'utf8'}).trim();
const pin=path.resolve('.evidence/c6-shared-pinned',ref),paths=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:sha(b)}});
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const imp=i=>import(pathToFileURL(path.join(pin,paths[i])).href);
const {buildCompiledRegistry}=await imp(0),{SupportResourceRegistry}=await imp(4),{SupportIndex}=await imp(5);
assert.equal(hash(base+'registry-candidate.json'),first.registryRef.sha256);assert.equal(caps.sourceRegistrySha256,first.registryRef.sha256);
const owners=['uw.c.connected.mine-m1','uw.c.connected.r4-return-station-rear-linked'];
function boundsTransform(b,t){const [,,z,w]=t.rotation,c=w*w-z*z,s=2*z*w,pts=[];for(const e of [b.min[0],b.max[0]])for(const n of [b.min[1],b.max[1]])for(const h of [b.min[2],b.max[2]])pts.push([c*e-s*n+t.position[0],s*e+c*n+t.position[1],h+t.position[2]]);return {min:[0,1,2].map(i=>Math.min(...pts.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...pts.map(p=>p[i])))};}
function union(a,b){return {min:a.min.map((x,i)=>Math.min(x,b.min[i])),max:a.max.map((x,i)=>Math.max(x,b.max[i]))};}
export function choose(selectedIds,mode='closed-isolated'){
 assert.equal(mode,'closed-isolated','open side-wall/bridge selection requires a separate approved fixture');
 const ids=new Set(selectedIds);assert.equal(ids.size,9);assert.deepEqual([...ids].sort(),[...first.selection.chunkIds].sort());
 const chunks=structuredClone(r.registryPayload.chunks.filter(c=>ids.has(c.chunkId)));
 for(let j=0;j<caps.caps.length;j++){
  const cap=caps.caps[j];assert(!ids.has(cap.omittedNeighbour),'cap cannot coexist with neighbour');assert.equal(hash(cap.manifest),cap.manifestSha256);
  const m=read(cap.manifest),owner=chunks.find(c=>c.chunkId===owners[j]),transform={position:cap.worldOrigin,rotation:cap.rotation,scale:[1,1,1]};
  owner.assets.push(...m.assets);owner.instances.push(...m.instances.map(i=>({...i,chunkId:owner.chunkId,domainId:owner.domainId,transform})));
  owner.bounds=union(owner.bounds,boundsTransform(m.bounds,transform));
 }return chunks;
}
const chunks=choose(first.selection.chunkIds),opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const comp=buildCompiledRegistry(chunks,opts);assert.equal(comp.chunks.length,9);
const rev=buildCompiledRegistry([...chunks].reverse(),opts);assert.equal(sha(JSON.stringify(comp)),sha(JSON.stringify(rev)));
assert.throws(()=>choose(first.selection.chunkIds,'open-side-mouth'));
assert.throws(()=>choose([...first.selection.chunkIds,caps.caps[0].omittedNeighbour]));
const deps=new Map(r.resourceDependencies.map(x=>[x.uri,x]));
for(const cap of caps.caps)for(const [uri,d] of Object.entries(cap.resourceDependencies))deps.set(uri,{uri,...d});
const selected=new Set([...first.selection.visualUris,...first.selection.supportUris]);for(const cap of caps.caps)for(const uri of Object.keys(cap.resourceDependencies))selected.add(uri);
const resources=[...selected].sort().map(uri=>{const x=deps.get(uri);assert.ok(x,uri);assert.equal(hash('public'+uri),x.sha256);assert.equal(fs.statSync('public'+uri).size,x.bytes);return x;});
const support=new SupportIndex(),fetches=new Set(),leaseRegistry=new SupportResourceRegistry(support,async uri=>{fetches.add(uri);return read('public'+uri)}),leases=[];
for(const c of chunks){const map=new Map(c.assets.map(a=>[a.assetId,a]));for(const i of c.instances){const a=map.get(i.assetId);leases.push(await leaseRegistry.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId:c.domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform}));}}
const domainId='underground/mine',floor=p=>support.query({east:p[0],north:p[1],heightH:p[2]+.03,maxDrop:.06,domainId}),blocked=p=>support.bodyBlocked({east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8,domainId,supportHeight:p[2]});
for(const cap of caps.caps){assert.ok(floor(cap.safeInteriorAnchor));assert(!blocked(cap.safeInteriorAnchor));assert(blocked(cap.worldOrigin));}
let samples=0;for(const q of first.offline.routes)for(let k=1;k<q.points.length;k++){const a=q.points[k-1],b=q.points[k],ct=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.25);for(let j=0;j<=ct;j++){const p=a.map((v,i)=>v+(b[i]-v)*j/ct);assert.ok(floor(p));assert(!blocked(p));samples++;}}
const count=support.size;const released=leaseRegistry.releaseDomain(domainId);assert.equal(support.size,0);assert.equal(leaseRegistry.activeLeaseCount,0);
const counts={chunks:chunks.length,assets:Object.keys(comp.sharedAssets).length,instances:chunks.reduce((n,c)=>n+c.instances.length,0),colliders:count,leases:leases.length,released,sidecarFetches:fetches.size,visualFetches:0,routeSamples:samples};
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,taskId:'C11',baseRegistry:first.registryRef,baseFirstItem:{path:base+'first-item-mine-camp.json',sha256:hash(base+'first-item-mine-camp.json')},caps:{path:base+'f1-frontier-caps.json',sha256:hash(base+'f1-frontier-caps.json')},AB:{ref,sources},selection:{mode:'closed-isolated',chunkIds:first.selection.chunkIds,capOwners:owners,excludedNeighbours:caps.caps.map(c=>c.omittedNeighbour),chunkDigests:chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),compiledSha256:sha(JSON.stringify(comp)),deterministicReverseOrder:true,resources},counts,closedFrontiers:caps.caps.map(c=>({pack:c.pack,worldOrigin:c.worldOrigin,safeInteriorAnchor:c.safeInteriorAnchor,blocked:true,meshRays:c.closedMeshPassed})),rooms:first.rooms,portals:first.portals,activities:first.activities,dynamic:first.dynamic,entryAndReturn:first.entryAndReturn,blockedModes:['open-side-mouth','mount-with-omitted-neighbour','real-host-without-approval'],scope:'closed candidate only; nine original chunks plus two cap asset groups; actual AB compiler and S-only lease roundtrip; old wall closed, no formal host/wire approval, no enabled authority'}));
