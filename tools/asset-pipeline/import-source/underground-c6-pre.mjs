/** Offline compiler: C R5 -> pinned AB world-v4 candidate. Never mount.
 * The original GLBs and recipes are not changed. The envelope intentionally
 * is not a top-level CompiledRegistry, so accidental loader.index rejects it. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const root=process.cwd(),src=path.join(root,'assets-source/world-v4/underground'),pub=path.join(root,'public'),out=path.join(src,'c6-pre'),sideDir=path.join(pub,'models/world-v4/underground/c6-pre/collision');
const AB='f0aa740eabd77991d51b613e224a573737a2ae59',D='347130b692850a2eddbf96604f6b12193d0b8faf';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),json=o=>JSON.stringify(o,null,2)+'\n',clone=o=>structuredClone(o);
function write(p,o){fs.mkdirSync(path.dirname(p),{recursive:true});const b=json(o);if(!fs.existsSync(p)||fs.readFileSync(p,'utf8')!==b)fs.writeFileSync(p,b);return ref(p)}
const rel=p=>path.relative(root,p).split(path.sep).join('/'),uri=p=>'/'+path.relative(pub,p).split(path.sep).join('/');
function ref(p){const b=fs.readFileSync(p);return {path:rel(p),sha256:sha(b),bytes:b.length}}
function file(u){assert.ok(u.startsWith('/models/world-v4/')&&!u.includes('..')&&!u.includes('\\'),u);const p=path.resolve(pub,u.slice(1));assert.ok(p.startsWith(pub+path.sep)&&fs.existsSync(p),u);return p}
const blob=(rev,p)=>execFileSync('git',['show',rev+':'+p],{maxBuffer:32*1024*1024});
const btree=path.resolve(root,'.evidence/c6-pre-ab-pinned',AB); // isolated, never write B worktree
const abPaths=['src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support.ts','src/client/engine/world/domain-loader.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs'];
const pinned=abPaths.map(p=>{const bytes=blob(AB,p),dest=path.join(btree,p);fs.mkdirSync(path.dirname(dest),{recursive:true});if(!fs.existsSync(dest))fs.writeFileSync(dest,bytes);assert.equal(sha(fs.readFileSync(dest)),sha(bytes),'isolated AB source differs: '+p);return {path:p,sha256:sha(bytes)}});
write(path.join(btree,'package.json'),{type:'module'});
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(btree,abPaths[0])).href);
const {SupportIndex}=await import(pathToFileURL(path.join(btree,abPaths[1])).href);
const {validateWorld,validateChunk}=await import(pathToFileURL(path.join(btree,abPaths[5])).href);
const {quatToRender}=await import(pathToFileURL(path.join(btree,abPaths[4])).href);
const delivery=read(path.join(src,'r5/delivery-index.json'));
assert.equal(delivery.mountAllowed,false);
const mapPoint=(t,p)=>t.rotation.map((r,i)=>r.reduce((s,x,j)=>s+x*p[j],t.translation[i]));
const boxCorners=b=>[b.min[0],b.max[0]].flatMap(e=>[b.min[1],b.max[1]].flatMap(n=>[b.min[2],b.max[2]].map(h=>[e,n,h])));
const bounds=pts=>({min:[0,1,2].map(i=>Math.min(...pts.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...pts.map(p=>p[i])))});
const bmap=(t,b)=>bounds(boxCorners(b).map(p=>mapPoint(t,p)));
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const outerQ=t=>{const v=Math.atan2(t.rotation[1][0],t.rotation[0][0])/2;return [0,0,Math.sin(v),Math.cos(v)]};
const near=(a,b,eps=1e-6)=>{assert.equal(a.length,b.length);a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<=eps,JSON.stringify([a,b])))};
const xyzToEn=b=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
function boxPlacement(b,t){const q=t.rotation,a=2*Math.atan2(q[2],q[3]),c=Math.cos(a),s=Math.sin(a);return boxCorners(xyzToEn(b)).map(p=>[t.position[0]+c*p[0]*t.scale[0]-s*p[1]*t.scale[1],t.position[1]+s*p[0]*t.scale[0]+c*p[1]*t.scale[1],t.position[2]+p[2]*t.scale[2]])}
function checkCollider(raw,inst,res){assert.equal(res.truncated,false);for(const [key,rows] of [['floors',res.floors],['colliders',res.blockers]]){assert.equal(raw[key].length,rows.length);for(let i=0;i<rows.length;i++){const expected=bounds(boxPlacement(raw[key][i],inst.transform)),c=rows[i];near([c.footprint.west,c.footprint.south,c.bottomH],expected.min);near([c.footprint.east,c.footprint.north,c.topH],expected.max);assert.equal(c.polygon.length,4)}}}
function worldTransform(t,raw,oldRenderScale){return {position:mapPoint(t,raw.position),rotation:mul(outerQ(t),raw.rotation),scale:oldRenderScale?[raw.scale[0],raw.scale[2],raw.scale[1]]:raw.scale}}
const unique=new Map(),colliders=new Set(),chunks=[],regions=[],stats={instances:0,scaleCorrected:0,floors:0,blockers:0,emptySidecars:0,blockerOnly:0,sharedAssetReferences:0};
const allIds=new Set(),dynamic=[],prototypes={},world={schemaVersion:1,worldId:'uw.c.c6-pre.review',domains:[]};
for(const g of delivery.groups){
 const a=read(path.join(root,g.legacyAdapter.path)),m=read(path.join(root,g.assembly.path)),r=read(path.join(root,g.index.path)),t=a.localToWorld;
 const dom=a.oldDomain;const declared={domainId:dom,legacyDomainId:dom,chunks:[]};world.domains.push(declared);
 const region={group:g.group,domainId:dom,oldDomainOrigin:a.registryCandidate.existing.origin,proposedDomainOrigin:a.registryCandidate.candidateOrigin,proposedDomainSize:a.registryCandidate.candidateSize,requiresCheckpointReencode:a.registryCandidate.requiresCheckpointReencode,assemblyToWorld:t,oldFoot:a.oldFoot,oldWorld:a.oldWorld,source:g.assembly,sourceIndex:g.index,closedWall:a.closedOriginalRays===9,conditionalSideWing:g.legacyAdapter,rooms:[],portals:[],current:r.worksets.current,predicted:r.worksets.predicted,total:r.worksets.total};
 for(const p of t.controls)near(mapPoint(t,p.local),p.world);
 for(const c0 of m.chunks){
  const c=clone(c0);c.bounds=bmap(t,c0.bounds);const placed=m.placements.find(p=>p.chunkId===c.chunkId);assert.ok(placed);
  declared.chunks.push(c.chunkId);const assetMap=new Map();
  for(const asset of c.assets){
   const old=clone(asset),p=file(asset.collision.uri),raw=read(p);assert.equal(raw.schemaVersion,1);assert.equal(raw.assetId,asset.assetId);
   // C's emitted sidecar source geometry is prototype-local THREE. Do not
   // pass historical v1 to AB's legacy world-space compatibility branch.
   const adapted={...raw,schemaVersion:2,frame:{space:'instance-local',axes:'THREE'}};
   const sig=sha(json(adapted)),dest=path.join(sideDir,sig+'.json');
   if(unique.has(asset.assetId)){const q=unique.get(asset.assetId);assert.equal(q.originalDefinition,sha(json(old)));assert.equal(q.sidecarHash,sig);stats.sharedAssetReferences++}
   else{const evidence=write(dest,adapted);unique.set(asset.assetId,{assetId:asset.assetId,originalDefinition:sha(json(old)),source:ref(p),sidecar:evidence,sidecarHash:sig,visual:asset.visual,kind:asset.kind});
    if(!raw.floors.length&&!raw.colliders.length)stats.emptySidecars++;
    if(!raw.floors.length&&raw.colliders.length)stats.blockerOnly++;
   }
   asset.collision.uri=uri(dest);asset.revision=sha(json([old.revision,sig])).slice(0,16);
   assert.equal(asset.collision.supportRequired,raw.floors.length>0);
   asset.visual.lods.forEach(l=>file(l.uri));assetMap.set(asset.assetId,{asset,raw,adapted});
  }
  for(let k=0;k<c.instances.length;k++){
   const i=c.instances[k],prior=c0.instances[k],{asset,raw,adapted}=assetMap.get(i.assetId);assert.ok(!allIds.has(i.instanceId));allIds.add(i.instanceId);
   assert.ok(!i.stateBinding);i.transform=worldTransform(t,prior.transform,true);
   if(prior.transform.scale[1]!==prior.transform.scale[2])stats.scaleCorrected++;
   // Render-axis scale matches the exact old offline mesh placement.
   near([i.transform.scale[0],i.transform.scale[2],i.transform.scale[1]],prior.transform.scale);
   near(quatToRender(i.transform.rotation),quatToRender(mul(outerQ(t),prior.transform.rotation)));
   const side=parseCollisionSidecar(adapted,asset.assetId),res=toSupportColliders(side,i.instanceId,i.transform);checkCollider(raw,i,res);
   for(const v of [...res.floors,...res.blockers]){assert.ok(!colliders.has(v.id));colliders.add(v.id)}
   stats.floors+=res.floors.length;stats.blockers+=res.blockers.length;stats.instances++;
   if(['dynamic-interactive','continuous-visual'].includes(asset.kind))dynamic.push({instanceId:i.instanceId,assetId:i.assetId,chunkId:c.chunkId,kind:asset.kind,worldTransform:i.transform,closedCollisionBoxes:res.blockers.length,floorBoxes:res.floors.length,authority:'unbound'});
  }
  const rep=validateChunk(c);assert.ok(rep.ok,JSON.stringify(rep.errors));
  chunks.push(c);const rr=r.records.find(x=>x.chunkId===c.chunkId);
  region.rooms.push({chunkId:c.chunkId,pack:placed.pack,bounds:c.bounds,rooms:rr.P.rooms.map(x=>({...x,worldBounds:bmap(t,{min:x.bounds[0],max:x.bounds[1]})})),routes:rr.P.routes.map(x=>({...x,worldPoints:x.points.map(p=>mapPoint(t,p))})),anchors:Object.fromEntries(Object.entries(rr.N.anchors).map(([k,p])=>[k,mapPoint(t,p)])),V:rr.V,S:rr.S,authority:'unbound'});
 }
 region.portals=m.portals.map(p=>({...p,worldPoint:mapPoint(t,p.point),authority:'unbound'}));region.reviewEdges=r.edges;
 regions.push(region);
}
assert.equal(chunks.length,94);assert.equal(dynamic.length,46);assert.equal(stats.instances,3500);
const report=validateWorld(world,chunks);assert.ok(report.ok,JSON.stringify(report.errors));
const compiled={schemaVersion:1,domainId:'underground-content-review',chunks:chunks.map(c=>({...c,assets:c.assets.map(({assetId,kind,revision,visual,collision,anchors})=>({assetId,kind,revision,visual,collision,anchors}))}))};
// Donor overlay is a separate REQUIRED dependency, not an invented visual
// placeholder and not a second application of a house placement.
const city=regions.find(r=>r.group==='city'),t=city.assemblyToWorld;
const original=read(path.join(src,'scale-r2/city-r5/assembly.json'));
const donorAssets=original.externalDonor.assets.map(a=>{const b=clone(a);return {...b,pinnedLods:a.visual.lods.map(l=>{const p='public'+l.uri,v=blob(D,p);return {uri:l.uri,sha256:sha(v),bytes:v.length,availableInC:fs.existsSync(path.join(root,p))}})}});
const donor=[];
for(const h of ['house-220','house-246']){
 const p=path.join(src,'r4/donor-adapter',h+'.json'),r=read(p),id='uw.c.c6-pre.donor-support.'+h;
 const side={schemaVersion:2,assetId:id,source:'pinned D already-placed city assembly-local support; no second house placement',frame:{space:'instance-local',axes:'THREE'},floors:r.canonicalFloorBoxes,colliders:r.canonicalWallBoxes};
 assert.equal(r.orientedWallPrisms.length,0);const f=path.join(sideDir,sha(json(side))+'.json');write(f,side);
 const transform={position:t.translation,rotation:outerQ(t),scale:[1,1,1]},inst={instanceId:id,transform};
 const res=toSupportColliders(parseCollisionSidecar(side,id),id,transform);checkCollider(side,inst,res);
 const components=[...r.components,...r.dynamicLeaves].map(c=>({...c,worldTransform:worldTransform(t,c.transform,false)}));
 donor.push({id:h,source:ref(p),sidecar:uri(f),assetId:id,outerTransformOnly:transform,floors:res.floors.length,blockers:res.blockers.length,components,requiresIndependentSupportProvider:true,mountAllowed:false,reason:'AB S-only attachment and donor resource availability/door state need integration; no visual AABB or duplicate house placement'});
}
const entry=chunks.find(c=>c.chunkId==='uw.c.connected.mine-camp-link');assert.ok(entry);
const index=new SupportIndex();const entryAssets=new Map(entry.assets.map(a=>[a.assetId,a]));
for(const i of entry.instances){const a=entryAssets.get(i.assetId),r=toSupportColliders(parseCollisionSidecar(read(file(a.collision.uri)),a.assetId),i.instanceId,i.transform);for(const x of [...r.floors,...r.blockers])index.insert(x)}
const room=regions[0].rooms.find(r=>r.chunkId===entry.chunkId),route=room.routes[0].worldPoints;
const feet=[];for(let k=1;k<route.length;k++){const a=route[k-1],b=route[k],n=Math.ceil(Math.hypot(...a.map((v,i)=>v-b[i]))/.1);for(let j=0;j<=n;j++){const p=a.map((v,i)=>v+(b[i]-v)*j/n),hit=index.query({east:p[0],north:p[1],heightH:p[2]+.01,maxDrop:.03});assert.ok(hit&&Math.abs(hit.topH-p[2])<.001,JSON.stringify(p));assert.equal(index.bodyBlocked({east:p[0],north:p[1],radius:.27,standH:p[2],bodyHeight:1.8}),false);feet.push(p)}}
const ramps=delivery.analyticRampAlternatives.map(x=>({source:x.assembly,support:x.support,reason:'AB v2 boxes are yaw-only with constant topH; exact mesh/analytic provider required, not horizontal approximation',mountAllowed:false}));
const payload={candidateOnly:true,mountAllowed:false,referenceAB:AB,pinnedAB:pinned,sourceDelivery:ref(path.join(src,'r5/delivery-index.json')),world,registryPayload:compiled,sourceManifest:chunks.map(c=>({chunkId:c.chunkId,assets:c.assets.map(a=>({assetId:a.assetId,source:a.source,dependencies:a.dependencies,visualBounds:a.visual.bounds}))})),stats:{...stats,uniqueAssets:unique.size,placementColliders:colliders.size,validationWarnings:report.warnings},regions,dynamic,donor:{sourceCommit:D,assets:donorAssets,homes:donor,mountAllowed:false},ramps,resourceDependencies:delivery.resources,optimization:delivery.optimization,bakes:delivery.bakes,closedAlternativePolicy:'only closed R5 assemblies; original side-wall cut/mouth/bridge and original slope provider alternatives not in registry',blockers:['AB loader does not enforce candidate envelope; no unwrap/mount before R6','legacy compiler forbids shared asset IDs globally and absolute public URIs; per-chunk schema and loader accept both; reconcile compiler without duplicating meshes','AB exact analytic slope and independent S-only attachment needed','D pinned GLBs not present in C tree, require exact content at integration; no duplicate donor binary','world-domain origin expansion and checkpoint compatibility need approval','dynamic door/transport state and old protected story authority not installed','AB streaming active-domain gating and blocked partial-S behavior need G1/G2 proof']};
write(path.join(out,'registry-candidate.json'),payload);write(path.join(out,'sidecar-index.json'),{candidateOnly:true,mountAllowed:false,assets:[...unique.values()].sort((a,b)=>a.assetId.localeCompare(b.assetId))});
write(path.join(out,'minimal-entry.json'),{candidateOnly:true,mountAllowed:false,scope:'isolated original C corridor only; not an authorized world entry or transfer',chunkId:entry.chunkId,registryPayload:{schemaVersion:1,domainId:entry.domainId,chunks:[entry]},routeWorld:route,actualABSupportSamples:feet.length,source:'AB pinned SupportIndex and sidecar v2; no renderer/server'});
console.log('C6_PRE',JSON.stringify({...stats,unique:unique.size,chunks:chunks.length,dynamic:dynamic.length,donorFloors:donor.reduce((n,h)=>n+h.floors,0),donorWalls:donor.reduce((n,h)=>n+h.blockers,0),entrySamples:feet.length,warnings:report.warnings.length}));
