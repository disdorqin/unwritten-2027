import {closedReceiptHash,withClosedReceiptResources,printClosedReceipt} from './closed-receipt-pin.mjs';
/** C02 explicit OFFLINE closed/open selection. Reuse pinned R4 GLBs, old wall remains
 * untouched. The 12m bridge belongs to the SAME nine-chunk selection owner.
 * This does not perform the old source-wall cut or provide a real entrance. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root='assets-source/world-v4/underground/',base=root+'c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const packetArg=process.argv.find(a=>a.startsWith('--selection-packet=')),r2=process.argv.includes('--source-aperture-r2')||!!packetArg,seam=r2?read(base+'c08-mine-seam-revision.json').groups[0]:null,seamSelection=r2?read(base+'c08-mine-seam-selection.json').results[0]:null,seamSource=r2?read(base+'c08-mine-seam-source.json'):null;
const reg=read(base+'registry-candidate.json'),first=read(base+'first-item-mine-camp.json'),caps=read(base+'f1-frontier-caps.json'),adapterPath=root+'r4/legacy-bridge/mine/adapter.json',adapter=read(adapterPath),ref=r2?'caa220eb2794cc06699cd6d2dac843193d0ac15f':'1bfc9764cef2a6a4c180a1b2202d2cd39c8f7132';
const pin=path.resolve('.evidence/c6-shared-pinned',ref),paths=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','src/client/engine/player/walk-sim.ts'];
if(r2)paths.push('src/client/engine/physics/source-bsp.ts');
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:sha(b)}});
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const imp=i=>import(pathToFileURL(path.join(pin,paths[i])).href),{buildCompiledRegistry}=await imp(0),{SupportResourceRegistry}=await imp(4),{SupportIndex}=await imp(5),{LocalWalkSim,WALK_METRES_PER_SECOND,STEP_HEIGHT}=await imp(8);
assert.equal(closedReceiptHash(base+'registry-candidate.json',first.registryRef.sha256),first.registryRef.sha256);
const domainId='underground/mine',ownerId=adapter.replacement.chunkId,old=adapter.replacement.oldPack,mouth=adapter.replacement.newPack,bridge=adapter.segments[0].pack;
const originalAssets=new Map(reg.registryPayload.chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a])));
const coords=(frame,p)=>frame.rotation.map((row,i)=>row.reduce((s,v,j)=>s+v*p[j],frame.translation[i]));
const yaw=(q)=>2*Math.atan2(q[2],q[3]),qz=(t)=>[0,0,Math.sin(t/2),Math.cos(t/2)],rotate=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]];
const pose=(frame,offset=[0,0,0])=>({position:coords(frame,offset),rotation:qz(Math.atan2(frame.rotation[1][0],frame.rotation[0][0])),scale:[1,1,1]});
const compose=(parent,child)=>({position:rotate(child.position,yaw(parent.rotation)).map((x,i)=>x+parent.position[i]),rotation:qz(yaw(parent.rotation)+yaw(child.rotation)),scale:child.scale});
function boundsTransform(b,t){const pts=[];for(const e of [b.min[0],b.max[0]])for(const n of [b.min[1],b.max[1]])for(const h of [b.min[2],b.max[2]])pts.push(rotate([e,n,h],yaw(t.rotation)).map((v,i)=>v+t.position[i]));return {min:[0,1,2].map(i=>Math.min(...pts.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...pts.map(p=>p[i])))};}
const union=(a,b)=>({min:a.min.map((x,i)=>Math.min(x,b.min[i])),max:a.max.map((x,i)=>Math.max(x,b.max[i]))});
const packPath=p=>'public/models/world-v4/underground/native-fusion/'+p+'/'+p+'.chunk.json';
const newSidecars=[];
function append(owner,m,t,convert=false){
 const assets=m.assets.map(a=>{if(convert==='verified-v2'){const s=read('public'+a.collision.uri);assert.equal(s.schemaVersion,2);assert.deepEqual(s.frame,{space:'instance-local',axes:'THREE'});return a;}if(!convert)return a;const prior=originalAssets.get(a.assetId),raw=read('public'+a.collision.uri);
  if(prior){assert.deepEqual(a.visual,prior.visual);const s=read('public'+prior.collision.uri);assert.deepEqual(raw.floors,s.floors);assert.deepEqual(raw.colliders,s.colliders);return prior;}
  const uri=a.collision.uri.replace(/\.json$/,'.c02-v2.json'),s=read('public'+uri);assert.deepEqual(s,JSON.parse(JSON.stringify({...raw,schemaVersion:2,frame:{space:'instance-local',axes:'THREE'}})));
  newSidecars.push({assetId:a.assetId,source:a.collision.uri,sourceSha256:hash('public'+a.collision.uri),uri,sha256:hash('public'+uri)});
  return {...a,revision:sha(JSON.stringify([a.revision,hash('public'+uri)])).slice(0,16),collision:{...a.collision,uri}};
 });
 const byId=new Map(owner.assets.map(a=>[a.assetId,a]));for(const a of assets){if(byId.has(a.assetId))assert.deepEqual(byId.get(a.assetId),a);else{owner.assets.push(a);byId.set(a.assetId,a);}}
 owner.instances.push(...m.instances.map(i=>({...i,instanceId:convert?owner.chunkId+'.'+i.instanceId:i.instanceId,chunkId:owner.chunkId,domainId,transform:compose(t,i.transform)})));
 const bounds=boundsTransform(m.bounds,t);owner.bounds=owner.bounds?union(owner.bounds,bounds):bounds;
}
function choose(mode,ids=first.selection.chunkIds){
 assert(['closed-isolated','open-review-only'].includes(mode),'unknown selection mode');assert.deepEqual([...ids].sort(),[...first.selection.chunkIds].sort());
 const chunks=structuredClone(reg.registryPayload.chunks.filter(c=>ids.includes(c.chunkId))),owner=chunks.find(c=>c.chunkId===ownerId);assert(owner);
 if(mode==='open-review-only'){owner.assets=[];owner.instances=[];owner.bounds=null;
  if(r2){for(const [m,t] of [[seam.mouthManifest,pose(adapter.localToWorld,adapter.replacement.localOffset)],[seam.sourcePatch,pose(seam.oldFrame,seam.sourcePatch.oldOrigin)],[seam.connector,pose(adapter.segments[0].world)]]){assert.equal(closedReceiptHash(m.manifest,m.manifestSha256),m.manifestSha256);append(owner,read(m.manifest),t,'verified-v2');}assert.equal(sha(JSON.stringify(owner)),seamSelection.open.chunkSha256);}
  else{append(owner,read(packPath(mouth)),pose(adapter.localToWorld,adapter.replacement.localOffset),true);append(owner,read(packPath(bridge)),pose(adapter.segments[0].world),true);}}
 assert.equal(owner.assets.some(a=>a.assetId.includes('c08-mine-source-jamb-r2')),r2&&mode==='open-review-only');
 for(let j=0;j<caps.caps.length;j++){const c=caps.caps[j];assert(!ids.includes(c.omittedNeighbour));assert.equal(closedReceiptHash(c.manifest,c.manifestSha256),c.manifestSha256);append(chunks.find(x=>x.chunkId===(j===0?'uw.c.connected.mine-m1':ownerId)),read(c.manifest),{position:c.worldOrigin,rotation:c.rotation,scale:[1,1,1]});}
 assert.equal(chunks.length,9);const oldPresent=owner.assets.some(a=>a.assetId.includes('.'+old+'.')),newPresent=owner.assets.some(a=>a.assetId.includes('.'+mouth+'.')),bridgePresent=owner.assets.some(a=>a.assetId.includes('.'+bridge+'.'));
 assert.deepEqual([oldPresent,newPresent,bridgePresent],mode==='closed-isolated'?[true,false,false]:[false,true,true]);return chunks;
}
assert.throws(()=>choose('production'));assert.throws(()=>choose('open-review-only',[...first.selection.chunkIds,caps.caps[0].omittedNeighbour]));
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},dt=1/60,dist=(p,b)=>Math.hypot(p.east-b[0],p.north-b[1]);
function walk(ix,pts){const [e,n,h]=pts[0],sim=new LocalWalkSim({east:e,north:n,height:h},ix);sim.setDomainId(domainId);let frames=0;
 for(let k=1;k<pts.length;k++){const target=pts[k];let stuck=0,limit=Math.ceil(dist(sim.pose,target)/(WALK_METRES_PER_SECOND*dt))+75;
  for(let j=0;j<limit;j++){const old=sim.pose,d=dist(old,target);if(d<.005)break;const rate=Math.min(1,d/(WALK_METRES_PER_SECOND*dt));sim.update(dt,{...blank,right:(target[0]-old.east)/d*rate,forward:(target[1]-old.north)/d*rate});frames++;stuck=dist(sim.pose,[old.east,old.north])<1e-7?stuck+1:0;if(stuck>=12)break;}
  if(dist(sim.pose,target)>.005||Math.abs(sim.pose.height-target[2])>STEP_HEIGHT+.001)return {pass:false,frames,segment:k,goal:target,final:sim.pose};
 }for(let i=0;i<20;i++){sim.update(dt,blank);frames++;}
 return {pass:dist(sim.pose,pts.at(-1))<.005&&Math.abs(sim.pose.height-pts.at(-1)[2])<.05&&sim.pose.grounded,frames,final:sim.pose,...(r2?{blocked:sim.blockedCount}:{})};
}
function resources(comp,root=opts.publicRoot){const map=new Map();function add(uri,kind){assert(uri.startsWith('/models/'));const f=path.resolve(root,uri.slice('/models/'.length));assert(f.startsWith(root+path.sep));const b=fs.readFileSync(f);map.set(uri,{uri,kind,sha256:sha(b),bytes:b.length});return b;}
 for(const a of Object.values(comp.sharedAssets)){add(a.collision.uri,'S');for(const l of a.visual.lods){const b=add(l.uri,'V');if(!l.uri.endsWith('.glb'))continue;const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));for(const im of j.images??[]){if(im.uri&&!im.uri.startsWith('data:'))add(path.posix.resolve(path.posix.dirname(l.uri),im.uri),'V');}}}
 return [...map.values()].sort((a,b)=>a.uri.localeCompare(b.uri));
}
// Pure handoff: reconstruct exact already-tested selection without replaying.
if(packetArg){
 const mode=packetArg.split('=')[1];assert(['closed-isolated','open-review-only'].includes(mode));
 const frozen=read(base+'c02-selection-source-aperture-r2.json').results.find(x=>x.mode===mode),chunks=choose(mode);
 const {comp,rs}=withClosedReceiptResources(frozen.resourceManifest,roots=>{const comp=buildCompiledRegistry(chunks,roots);return {comp,rs:resources(comp,roots.publicRoot)};});
 assert.equal(sha(JSON.stringify(comp)),frozen.compiledSha256);assert.deepEqual(chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),frozen.chunkDigests);assert.equal(sha(JSON.stringify(rs)),frozen.resourceDigest);
 await printClosedReceipt({candidateOnly:true,mountAllowed:false,mode,referenceAB:ref,receiptSha256:hash(base+'c02-selection-source-aperture-r2.json'),compiledSha256:frozen.compiledSha256,resourceDigest:frozen.resourceDigest,chunks,resources:rs});process.exit(0);
}
const results=[];
for(const mode of ['closed-isolated','open-review-only']){
 const chunks=choose(mode),comp=buildCompiledRegistry(chunks,opts),dig=sha(JSON.stringify(comp));assert.equal(sha(JSON.stringify(buildCompiledRegistry([...chunks].reverse(),opts))),dig);
 const ix=new SupportIndex(),registry=new SupportResourceRegistry(ix,async u=>read('public'+u));let leases=0;
 for(const c of chunks){const map=new Map(c.assets.map(a=>[a.assetId,a]));for(const i of c.instances){const a=map.get(i.assetId);await registry.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});leases++;}}
 const floor=p=>ix.query({east:p[0],north:p[1],heightH:p[2]+.03,maxDrop:.06,domainId}),blocked=p=>ix.bodyBlocked({east:p[0],north:p[1],standH:p[2],supportHeight:p[2],radius:.27,bodyHeight:1.8,domainId});
 for(const c of caps.caps){assert(floor(c.safeInteriorAnchor));assert(!blocked(c.safeInteriorAnchor));assert(blocked(c.worldOrigin));}
 const W=p=>coords(adapter.localToWorld,p),B=p=>coords(adapter.segments[0].world,p);
 const bridgeStart=B([0,.65,0]),bridgeEnd=B([0,11.35,0]);assert.equal(!!floor(bridgeStart),mode==='open-review-only');
 const points=[...(r2?[seam.worldRoute[0]]:[]),bridgeStart,bridgeEnd,...[[96.35,54,0],[92,54.6,0],[92,40,0],[88,38.65,0],[88,31.6,0],[88,28,0],[89,28,0],[89,10.5,0],[39.7,10.5,0],[.6,10.5,0]].map(W)];
 let witnessIds=[],closedSeam=null;
 if(r2){
  const {parseCollisionSidecar,toSupportColliders}=await imp(6),toBox=(lo,hi)=>({min:[lo[0],lo[2],-hi[1]],max:[hi[0],hi[2],-lo[1]]}),floors=[...new Map(seamSource.floors.map(s=>[JSON.stringify([s.lo,s.hi]),toBox([s.lo[0],s.lo[1],s.lo[2]-.22],s.hi)])).values()],colliders=mode==='closed-isolated'?seam.sourcePatch.closedWitnessBoxes.map(s=>toBox(s.min,s.max)):[],id='c02-old-source-witness',v={schemaVersion:2,assetId:id,source:'bounded detached original canonical floor and closed wall witness',frame:{space:'instance-local',axes:'THREE'},floors,colliders},b=toSupportColliders(parseCollisionSidecar(v,id),id,pose(seam.oldFrame),{domainId});
  for(const x of [...b.floors,...b.blockers]){ix.insert(x);witnessIds.push(x.id);}
  if(mode==='closed-isolated'){closedSeam=walk(ix,seam.worldRoute.slice(0,2));assert(!closedSeam.pass);}
 }
 const replay=mode==='open-review-only'?walk(ix,[...points,...points.slice(0,-1).reverse()]):null;if(replay){assert.equal(replay.pass,true);if(r2)assert.equal(replay.blocked,0);}
 for(const id of witnessIds)ix.remove(id);
 const gate=W([88,47,0]);assert(blocked(gate));const colliders=ix.size,released=registry.releaseDomain(domainId);assert.equal(ix.size,0);assert.equal(registry.activeLeaseCount,0);
 const rs=resources(comp);results.push({mode,compiledSha256:dig,chunkDigests:chunks.map(c=>({id:c.chunkId,sha256:sha(JSON.stringify(c))})),counts:{chunks:chunks.length,assets:Object.keys(comp.sharedAssets).length,instances:leases,colliders,released,resources:rs.length},resourceDigest:sha(JSON.stringify(rs)),resourceManifest:rs,bridgeStart,bridgeEnd,closedGateBlocked:true,frontiersClosed:2,...(r2?{sourceApertureR2:true,closedSeam}:{}),route:replay?{points:[...points,...points.slice(0,-1).reverse()],...replay}:null});
}
const receipt={candidateOnly:true,mountAllowed:false,...(r2?{sourceAperture:{revisionSha256:hash(base+'c08-mine-seam-revision.json'),selectionSha256:hash(base+'c08-mine-seam-selection.json'),defaultClosedReceiptSha256:hash(base+'c02-selection.json'),sourceHostUnchanged:true}}:{}),referenceAB:ref,sources,baseRegistry:first.registryRef,adapter:{path:adapterPath,sha256:hash(adapterPath),cut:adapter.cut,oldWallClosedByDefault:true,closedRays:adapter.closedOriginalRays,openTrial:adapter.openTrialRayAudit,oldWallReviewGlb:{closed:hash(root+'r4/legacy-bridge/mine/old-wall-closed-review.glb'),cut:hash(root+'r4/legacy-bridge/mine/old-wall-cut-review.glb')}},newSidecars,results,scope:'Closed is the only default. Open is an isolated offline geometry selection; old wall cut review meshes are NOT mounted, no new shaft authority. Original crouch/water path requires old host, same return owner. Two omitted neighbours capped in both modes.'};
if(r2){const oldReceipt=read(base+'c02-selection.json');assert.equal(results[0].compiledSha256,oldReceipt.results[0].compiledSha256);assert.equal(results[1].counts.instances,oldReceipt.results[1].counts.instances+1);fs.writeFileSync(base+'c02-selection-source-aperture-r2.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(results.map(({mode,counts,route,closedSeam})=>({mode,counts,route:route&&{pass:route.pass,frames:route.frames,blocked:route.blocked,final:route.final,distanceM:route.points.slice(1).reduce((n,p,i)=>n+Math.hypot(...p.map((v,j)=>v-route.points[i][j])),0)},closedSeam}))));}else console.log(JSON.stringify(receipt));
