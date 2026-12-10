import {closedReceiptHash,withClosedReceiptResources,printClosedReceipt} from './closed-receipt-pin.mjs';
/** C12 incremental closed review only. No host or authority; donor/ramps remain external. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const packetArg=process.argv.find(x=>x.startsWith('--selection-packet=')),packetMode=packetArg?.split('=')[1];if(packetArg)assert(['closed-r2','four-open-review-only'].includes(packetMode));
const ref=(process.argv.includes('--seams-r2')||packetMode==='four-open-review-only')?'caa220eb2794cc06699cd6d2dac843193d0ac15f':'1bfc9764cef2a6a4c180a1b2202d2cd39c8f7132',pin=path.resolve('.evidence/c6-shared-pinned',ref);
const imports=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs',...(!packetArg?['src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts']:[])];
if(packetArg){for(const p of [...imports,'src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts']){
 const f=path.join(pin,p),bytes=execFileSync('git',['show',ref+':'+p]);if(!fs.existsSync(f)){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);}assert.equal(hash(f),sha(bytes));
}if(!fs.existsSync(path.join(pin,'package.json')))fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');}
for(const p of imports)assert.equal(hash(path.join(pin,p)),sha(execFileSync('git',['show',ref+':'+p])));
const [{buildCompiledRegistry},supportRegistry,supportIndex]=await Promise.all(imports.map(p=>import(pathToFileURL(path.join(pin,p)).href)));const SupportResourceRegistry=supportRegistry?.SupportResourceRegistry,SupportIndex=supportIndex?.SupportIndex;
const baseHash='0e0996eed7c713b7cc46a39944cac965ed976cf560bccc58be890d84c050d7c7';
assert.equal(closedReceiptHash(base+'registry-candidate.json',baseHash),baseHash);
const reg=read(base+'registry-candidate.json'),chunks=structuredClone(reg.registryPayload.chunks),by=new Map(chunks.map(c=>[c.chunkId,c]));assert.equal(by.size,94);
const interior=read(base+'f1-interiors.json'),upper=read(base+'f1-upper-ring.json'),caps=read(base+'c03-crystal-closures.json'),doors=read(base+'c05-doors.json'),bakes=read(base+'c10-context-bake-summary.json');
const yaw=q=>2*Math.atan2(q[2],q[3]),qz=t=>[0,0,Math.sin(t/2),Math.cos(t/2)],rotate=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]];
const world=(p,o)=>rotate(p,yaw(o.rotation)).map((v,i)=>v+o.worldOrigin[i]);
function compose(o,t){assert.deepEqual(t.scale,[1,1,1]);return {position:world(t.position,o),rotation:qz(yaw(o.rotation)+yaw(t.rotation)),scale:t.scale};}
function corners(lo,hi,o){return [lo[0],hi[0]].flatMap(x=>[lo[1],hi[1]].flatMap(y=>[lo[2],hi[2]].map(z=>world([x,y,z],o))));}
const changed=new Set(),rooms=[],portals=[],placements=[],deps=new Map();
function append(o,m,id,expectedHash){
 assert.equal(closedReceiptHash(m,expectedHash),expectedHash);const c=by.get(o.baseChunk??o.ownerChunk),v=read(m);assert(c);assert.equal(c.domainId,o.domainId);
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
// R2 is an explicit candidate alternative; preserve the prior default output.
const r2=process.argv.includes('--light-r2')||!!packetArg,lightBindings=[],lightFixtures=[],parent=read(base+'c12-closed-aggregate.json');
if(r2){
 for(const c of chunks)assert.equal(sha(JSON.stringify(c)),parent.chunkDigests.find(x=>x.id===c.chunkId).sha256);
 const check=read(base+'c10-light-revision-check.json'),summary=read(base+'c10-light-revision-summary.json');
 assert(check.routes.every(x=>x.pass&&x.blocked===0));
 const gallery=read(summary.results.find(x=>x.pack==='f1-upper-wall-loop-lit-r2').receipt);
 const ids=new Set(chunks.flatMap(c=>c.instances.map(i=>i.instanceId)));
 for(const f of gallery.fixturePlacements){
  const a=u.assets.find(a=>a.assetId===f.assetId),t={position:world(f.localTransform.position,upper),rotation:upper.rotation,scale:f.localTransform.scale};
  assert(a&&a.revision===f.revision&&hash('public'+a.collision.uri)===f.collisionSha256&&hash('public'+a.visual.lods[0].uri)===f.sourceSha256);
  assert(!ids.has(f.instanceId));ids.add(f.instanceId);
  assert.deepEqual(t.position,check.fixtures.find(x=>x.instanceId===f.instanceId).worldPosition);
  const radius=Math.max(...a.visual.bounds.max.slice(0,2))*t.scale[0]*Math.SQRT2;
  assert(t.position[0]-radius>=u.bounds.min[0]&&t.position[0]+radius<=u.bounds.max[0]&&t.position[1]-radius>=u.bounds.min[1]&&t.position[1]+radius<=u.bounds.max[1]&&t.position[2]>=u.bounds.min[2]&&t.position[2]+a.visual.bounds.max[2]*t.scale[2]<=u.bounds.max[2]);
  const i={instanceId:f.instanceId,assetId:f.assetId,domainId:u.domainId,chunkId:u.chunkId,transform:t};u.instances.push(i);lightFixtures.push(i);
 }
 for(const s of check.summary){
  const o=s.id==='gallery'?upper:interior.overlays.find(x=>x.pack==='f1-west-warehouse-rooms'),c=by.get(o.baseChunk),a=c.assets.find(a=>a.assetId===s.sourceAssetId);
  assert(a&&hash('public'+s.uv2Uri)===s.uv2Sha256&&hash('public'+s.textureUri)===s.textureSha256);
  const matching=c.instances.filter(i=>i.assetId===s.sourceAssetId);assert.equal(matching.length,1);
  lightBindings.push({chunkId:c.chunkId,instanceId:matching[0].instanceId,sourceAssetId:s.sourceAssetId,sourceRevision:a.revision,sourceUri:a.visual.lods[0].uri,sourceSha256:hash('public'+a.visual.lods[0].uri),uv2Uri:s.uv2Uri,uv2Sha256:s.uv2Sha256,textureUri:s.textureUri,textureSha256:s.textureSha256,linearScale:s.linearScale,lamps:s.lamps.map(l=>({...l,worldPosition:world(l.position,o)})),mutuallyExclusiveWith:'base lightmap and original lamp group',runtimeEnabled:false});
 }
 assert.equal(lightFixtures.length,4);assert.equal(lightBindings.length,2);
}
const seams=process.argv.includes('--seams-r2')||packetMode==='four-open-review-only',allSeams=process.argv.includes('--mine-seam-r2')||packetMode==='four-open-review-only';assert(!seams||r2,'seams require exact R2 light base');assert(!allSeams||seams,'mine requires three verified seams');
const previousSeams=allSeams?read(base+'c12-seams-r2-aggregate.json'):null;
const seamAlternatives=seams?(await import('./underground-c12-seam-delta.mjs')).seamDelta(chunks,reg,allSeams):[];
if(seams){for(const o of seamAlternatives){const i=chunks.findIndex(c=>c.chunkId===o.ownerChunk);assert(i>=0);chunks[i]=o.chunk;by.set(o.ownerChunk,o.chunk);changed.add(o.ownerChunk);}}
const all=chunks.flatMap(c=>c.instances);assert.equal(new Set(all.map(i=>i.instanceId)).size,all.length);assert.equal(all.filter(i=>i.assetId===upper.omitAsset).length,0);
assert(!all.some(i=>/f1-mine-apron-cap|f1-mine-rear-cap/.test(i.assetId)));for(const token of ['r4-legacy-bridge-mine','r4-legacy-mouth-mine','c08-mine-source-jamb-r2'])assert.equal(all.some(i=>i.assetId.includes(token)),allSeams);
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')},comp=buildCompiledRegistry(chunks,opts),digest=sha(JSON.stringify(comp));assert.equal(sha(JSON.stringify(buildCompiledRegistry([...chunks].reverse(),opts))),digest);
function resource(uri,kind){const f=path.resolve('public'+uri);assert(f.startsWith(path.resolve('public/models')+path.sep));const b=fs.readFileSync(f);deps.set(uri,{uri,kind,sha256:sha(b),bytes:b.length});return b;}
for(const a of Object.values(comp.sharedAssets)){resource(a.collision.uri,'S');for(const l of a.visual.lods){const b=resource(l.uri,'V');if(l.uri.endsWith('.glb')){const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));for(const im of j.images??[]){if(im.uri&&!im.uri.startsWith('data:'))resource(path.posix.resolve(path.posix.dirname(l.uri),im.uri),'V');}}}}
if(packetArg){
 const receiptName=allSeams?'c12-four-seams-r2-aggregate.json':'c12-closed-aggregate-light-r2.json',frozen=read(base+receiptName);
 const textPins=new Map(read(base+'c12-frozen-text-resources.json').map(row=>[row.uri,row]));
 const resources=[...deps.values()].sort((a,b)=>a.uri.localeCompare(b.uri)).map(row=>textPins.get(row.uri)??row);
 const exact=withClosedReceiptResources(resources,roots=>sha(JSON.stringify(buildCompiledRegistry(chunks,roots))));
 assert.equal(exact,frozen.compiledSha256);assert.deepEqual(chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),frozen.chunkDigests);assert.equal(sha(JSON.stringify(resources)),frozen.resourceDigest);
 await printClosedReceipt({candidateOnly:true,mountAllowed:false,mode:packetMode,referenceAB:ref,receiptSha256:hash(base+receiptName),compiledSha256:exact,resourceDigest:frozen.resourceDigest,chunks,resources,sourceApertures:seamAlternatives.map(({chunk,...o})=>o)});process.exit(0);
}
const ix=new SupportIndex(),leases=new SupportResourceRegistry(ix,async u=>read('public'+u)),domains=[];
const seamReplays=[];
if(allSeams){const mineOwner=seamAlternatives.find(x=>x.group==='mine').ownerChunk;for(const c of chunks.filter(c=>c.chunkId!==mineOwner))assert.equal(sha(JSON.stringify(c)),previousSeams.chunkDigests.find(x=>x.id===c.chunkId).sha256);for(const x of previousSeams.seamDelta.combinedDomainReplays)seamReplays.push({...x,reusedUnchangedDomain:true});}
let seamReplay;
if(seams){const f=await import('./underground-c12-seam-replay.mjs');seamReplay=await f.createReplay(pin,ref);}
for(const domainId of new Set(chunks.map(c=>c.domainId))){let count=0;for(const c of chunks.filter(c=>c.domainId===domainId))for(const i of c.instances){const a=c.assets.find(a=>a.assetId===i.assetId);await leases.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});count++;}
 if(seams){for(const o of seamAlternatives.filter(o=>o.chunk.domainId===domainId&&(!allSeams||o.group==='mine')))seamReplays.push(await seamReplay(ix,o));}
 const capsTests=caps.placements.filter(o=>o.domainId===domainId).map(o=>({id:o.id,blocked:ix.bodyBlocked({east:o.worldOrigin[0],north:o.worldOrigin[1],standH:o.worldOrigin[2],supportHeight:o.worldOrigin[2],radius:.27,bodyHeight:1.8,domainId}),safe:!!ix.query({east:o.safeInsideWorld[0],north:o.safeInsideWorld[1],heightH:o.safeInsideWorld[2]+.03,maxDrop:.06,domainId})}));assert(capsTests.every(x=>x.blocked&&x.safe));const colliders=ix.size,released=leases.releaseDomain(domainId);assert.equal(released,count);assert.equal(ix.size,0);assert.equal(leases.activeLeaseCount,0);domains.push({domainId,instances:count,colliders,released,capsTests});}
const resources=[...deps.values()].sort((a,b)=>a.uri.localeCompare(b.uri));
const lightDelta=r2?{parentReceiptSha256:hash(base+'c12-closed-aggregate.json'),parentCompiledSha256:parent.compiledSha256,fixtures:lightFixtures,bindings:lightBindings,optionalResources:lightBindings.flatMap(b=>[b.uv2Uri,b.textureUri]).map(uri=>({uri,sha256:hash('public'+uri),bytes:fs.statSync('public'+uri).size})),runtimeEnabled:false}:null;
if(r2&&!seams){assert.equal(all.length,parent.counts.instances+4);assert.equal(Object.keys(comp.sharedAssets).length,parent.counts.assets);assert.equal(resources.length,parent.counts.resources);assert.equal(sha(JSON.stringify(resources)),parent.resourceDigest);assert.equal(domains.reduce((s,d)=>s+d.colliders,0),parent.domainReceipts.reduce((s,d)=>s+d.colliders,0)+4);for(const c of chunks.filter(c=>c!==u))assert.equal(sha(JSON.stringify(c)),parent.chunkDigests.find(x=>x.id===c.chunkId).sha256);}
if(seams){const p=read(base+'c12-closed-aggregate-light-r2.json'),replace=new Set(seamAlternatives.map(o=>o.ownerChunk));assert.equal(all.length,p.counts.instances+seamAlternatives.reduce((s,o)=>s+o.newInstances-o.oldInstances,0));for(const c of chunks.filter(c=>!replace.has(c.chunkId)))assert.equal(sha(JSON.stringify(c)),p.chunkDigests.find(x=>x.id===c.chunkId).sha256);}
const receipt={candidateOnly:true,mountAllowed:false,completion:allSeams?'FOUR_APERTURE_COMBINED_OFFLINE_REVIEW':seams?'THREE_APERTURE_COMBINED_OFFLINE_REVIEW':'PARTIAL_C_OWNED_CLOSED_AGGREGATE',referenceAB:ref,baseHash,compiledSha256:digest,counts:{chunks:chunks.length,assets:Object.keys(comp.sharedAssets).length,instances:all.length,changedChunks:changed.size,resources:resources.length,closedDoors:doors.instances.length,crystalCaps:caps.placements.length,overlayRooms:rooms.length,overlayPortals:portals.length},changedChunks:[...changed].sort(),domainReceipts:domains,roomMetadata:{rooms,portals,placements,scope:'advisory room/layer only; shared S remains domain-scoped, no portal authority'},resourceDigest:sha(JSON.stringify(resources)),sourceInputs:Object.fromEntries(['f1-interiors.json','f1-upper-ring.json','c03-crystal-closures.json','c05-doors.json','c10-context-bake-summary.json','c02-selection.json','c06-tread-minimal.json','c08-ramp-clearance.json'].map(p=>[p,hash(base+p)])),chunkDigests:chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),lighting:{selected:false,verified:bakes.results.map(x=>x.pack),reason:'runtime shader/quality pending',...(r2?{r2Candidate:lightDelta}:{})},...(seams?{seamDelta:{defaultClosedReceiptSha256:hash(base+'c12-closed-aggregate-light-r2.json'),defaultClosedCompiledSha256:read(base+'c12-closed-aggregate-light-r2.json').compiledSha256,mode:'open-review-only',mountAllowed:false,combinedDomainReplays:seamReplays,...(allSeams?{previousThreeSeamReceiptSha256:hash(base+'c12-seams-r2-aggregate.json'),unchangedThreeDomainReplaysReused:true,mineFirstItemReceiptSha256:hash(base+'c02-selection-source-aperture-r2.json')}:{}),replacements:seamAlternatives.map(({chunk,sourceSelectors,sourceReplacement,resourceRefs,...o})=>({...o,sourceSelectorCount:sourceSelectors.length,sourceReplacementCount:sourceReplacement.length,resourceCount:resourceRefs.length})),scope:'compiled only; do not open source host, do not add a second owner chunk'}}:{}),externalHold:['D fixed homes: AB step/contact and exact combined replay','original R4 link cut/open and legacy activity authority','original ramps and cross-domain transfer','AB room/layer integration','C18-C20 host approval'],scope:allSeams?'C-owned R2 + four open-review alternative owners, exact source contracts; no original host mutation, D donor or ramp authority. Not complete C12 or host-ready.':seams?'C-owned R2 + three open-review alternative owner chunks, no old host V/S mutation, no mine open, D donor or ramp authority. Not complete C12 or host-ready.':'default closed C-owned assets only, no old wall replacement, no omitted-neighbor frontier caps, no D assets or ramp authority. Not complete C12 and not host-ready.'};
if(process.argv.includes('--write-seam-receipt')){assert(seams);fs.writeFileSync(base+(allSeams?'c12-four-seams-r2-aggregate.json':'c12-seams-r2-aggregate.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({counts:receipt.counts,compiledSha256:receipt.compiledSha256,replays:seamReplays.map(({sources,...r})=>r)}));}else console.log(JSON.stringify(receipt));
