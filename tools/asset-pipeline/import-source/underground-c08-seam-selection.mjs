/** Actual AB shared S/controller, isolated old seam witness only.
 * No production old wall cut, domain registration or gameplay state. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root='assets-source/world-v4/underground/',base=root+'c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p)),ref='caa220eb2794cc06699cd6d2dac843193d0ac15f',pin=path.resolve('.evidence/c6-shared-pinned',ref);
const paths=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','src/client/engine/player/walk-sim.ts','src/client/engine/physics/source-bsp.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:sha(b)}});
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const imp=i=>import(pathToFileURL(path.join(pin,paths[i])).href),{buildCompiledRegistry}=await imp(0),{SupportResourceRegistry}=await imp(4),{SupportIndex}=await imp(5),{parseCollisionSidecar,toSupportColliders}=await imp(6),{LocalWalkSim,WALK_METRES_PER_SECOND}=await imp(8);
const mineMode=process.argv.includes('--mine'),prefix=mineMode?'c08-mine-seam':process.argv.includes('--palace')?'c08-palace-seam':'c08-seam',revision=read(base+prefix+'-revision.json'),rawSource=read(base+prefix+'-source.json'),source=mineMode?{groups:[{id:'mine',...rawSource}]}:rawSource,reg=read(base+'registry-candidate.json');assert.equal(hash(base+prefix+'-source.json'),revision.sourceReceiptSha256);assert.equal(hash(base+'registry-candidate.json'),'0e0996eed7c713b7cc46a39944cac965ed976cf560bccc58be890d84c050d7c7');
const allAssets=new Map(reg.registryPayload.chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a])));
const coord=(f,p)=>f.rotation.map((r,i)=>r.reduce((s,v,j)=>s+v*p[j],f.translation[i])),yaw=q=>2*Math.atan2(q[2],q[3]),qz=t=>[0,0,Math.sin(t/2),Math.cos(t/2)],rot=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]],pose=(f,off=[0,0,0])=>({position:coord(f,off),rotation:qz(Math.atan2(f.rotation[1][0],f.rotation[0][0])),scale:[1,1,1]}),compose=(p,t)=>({position:rot(t.position,yaw(p.rotation)).map((v,i)=>v+p.position[i]),rotation:qz(yaw(p.rotation)+yaw(t.rotation)),scale:t.scale});
const boundsTransform=(b,t)=>{const p=[b.min[0],b.max[0]].flatMap(e=>[b.min[1],b.max[1]].flatMap(n=>[b.min[2],b.max[2]].map(h=>rot([e,n,h],yaw(t.rotation)).map((v,i)=>v+t.position[i]))));return {min:[0,1,2].map(i=>Math.min(...p.map(v=>v[i]))),max:[0,1,2].map(i=>Math.max(...p.map(v=>v[i])))};};
const pack=p=>'public/models/world-v4/underground/native-fusion/'+p+'/'+p+'.chunk.json';
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
function walk(ix,domainId,pts){const [e,n,h]=pts[0],s=new LocalWalkSim({east:e,north:n,height:h},ix);s.setDomainId(domainId);let frames=0,stuck=0,maxHeightError=0;for(const t of pts.slice(1)){const lim=Math.ceil(Math.hypot(t[0]-s.pose.east,t[1]-s.pose.north)/(WALK_METRES_PER_SECOND/60))+80;for(let k=0;k<lim;k++){const p=s.pose,d=Math.hypot(t[0]-p.east,t[1]-p.north);if(d<.005)break;const rate=Math.min(1,d/(WALK_METRES_PER_SECOND/60));s.update(1/60,{...blank,right:(t[0]-p.east)/d*rate,forward:(t[1]-p.north)/d*rate});frames++;maxHeightError=Math.max(maxHeightError,Math.abs(s.pose.height-t[2]));stuck=Math.hypot(p.east-s.pose.east,p.north-s.pose.north)<1e-7?stuck+1:0;if(stuck>=12)break;}
 if(Math.hypot(t[0]-s.pose.east,t[1]-s.pose.north)>.005||maxHeightError>.05)return {pass:false,frames,blocked:s.blockedCount,goal:t,final:s.pose,maxHeightError};}
 return {pass:s.pose.grounded,frames,blocked:s.blockedCount,final:s.pose,maxHeightError};}
const results=[];
for(const g of revision.groups){
 const a=read(root+'r4/legacy-bridge/'+g.group+'/adapter.json'),old=reg.registryPayload.chunks.find(c=>c.chunkId===a.replacement.chunkId),src=source.groups.find(s=>s.id===g.group),domainId=g.domainId;assert(old&&src);
 const opened=structuredClone(old);opened.assets=[];opened.instances=[];opened.bounds=null;
 const resource=new Map(),manifestRefs=[],overrides=new Map();
 function addResource(uri,kind){let f=path.resolve('public'+uri);assert(f.startsWith(path.resolve('public/models')+path.sep));let b=fs.readFileSync(f);resource.set(uri,{uri,kind,sha256:sha(b),bytes:b.length});return b;}
 function append(p,t,expected){if(expected)assert.equal(hash(p),expected);manifestRefs.push({path:p,sha256:hash(p)});let m=read(p),assets=m.assets.map(a=>{const prior=allAssets.get(a.assetId);if(prior){assert.deepEqual(a.visual,prior.visual);return prior;}const raw=read('public'+a.collision.uri);assert.equal(raw.schemaVersion,2);assert.deepEqual(raw.frame,{space:'instance-local',axes:'THREE'});return a;});
 for(const def of assets){const exists=opened.assets.find(a=>a.assetId===def.assetId);if(exists)assert.deepEqual(exists,def);else opened.assets.push(def);}
 for(const i of m.instances)opened.instances.push({...i,instanceId:opened.chunkId+'.'+i.instanceId,chunkId:opened.chunkId,domainId,transform:compose(t,i.transform)});
 const b=boundsTransform(m.bounds,t);opened.bounds=opened.bounds?{min:opened.bounds.min.map((v,i)=>Math.min(v,b.min[i])),max:opened.bounds.max.map((v,i)=>Math.max(v,b.max[i]))}:b;
 }
 append(g.mouthManifest.manifest,pose(a.localToWorld,a.replacement.localOffset),g.mouthManifest.manifestSha256);
 append(g.sourcePatch.manifest,pose(g.oldFrame,g.sourcePatch.oldOrigin),g.sourcePatch.manifestSha256);
 if(g.connector.reuse)append(g.connector.manifest,pose(a.segments[0].world),g.connector.manifestSha256);else append(g.connector.manifest,pose(g.oldFrame,g.connector.oldOrigin),g.connector.manifestSha256);
 assert(!opened.assets.some(a=>a.assetId.includes('.'+g.existingNewMouth.oldPack+'.')));assert(!opened.assets.some(a=>g.group==='city'&&a.assetId.includes('.r4-legacy-bridge-city-0.')));
 const compiled=buildCompiledRegistry([opened],opts),closedCompiled=buildCompiledRegistry([old],opts);assert.notEqual(sha(JSON.stringify(compiled)),sha(JSON.stringify(closedCompiled)));
 for(const a of opened.assets){addResource(a.collision.uri,'S');for(const l of a.visual.lods){const b=addResource(l.uri,'V');const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));for(const im of j.images??[])if(im.uri&&!im.uri.startsWith('data:'))addResource(path.posix.resolve(path.posix.dirname(l.uri),im.uri),'V');}}
 // Old floor only in diagnostic fixture, not in compiled asset selection:
 // exact canonical passage floor H0 with documented visual top -.02/-.001.
 const ix=new SupportIndex(),leases=new SupportResourceRegistry(ix,async u=>read('public'+u));
 const oldPose=pose(g.oldFrame),toBox=(lo,hi)=>({min:[lo[0],lo[2],-hi[1]],max:[hi[0],hi[2],-lo[1]]}),addWitness=(id,floors,colliders)=>{let v={schemaVersion:2,assetId:id,source:'detached canonical source witness only',frame:{space:'instance-local',axes:'THREE'},floors,colliders};let b=toSupportColliders(parseCollisionSidecar(v,id),id,oldPose,{domainId});for(let x of [...b.floors,...b.blockers])ix.insert(x);return [...b.floors,...b.blockers].map(x=>x.id);};
 const f=g.group==='mine'?[...new Map(src.floors.map(s=>[JSON.stringify([s.lo,s.hi]),toBox([s.lo[0],s.lo[1],s.lo[2]-.22],s.hi)])).values()]:g.group==='palace'?src.retainedFloors.map(s=>toBox(s.bounds.min,[s.bounds.max[0],s.bounds.max[1],-2.4])):[g.group==='river'?toBox([48,134,-.32],[55,146.04,0]):toBox([0,-30,-.981],[180,30,0])];
 const closedBoxes=g.group==='mine'?g.sourcePatch.closedWitnessBoxes:src.selected.filter(s=>g.group!=='palace'||s.solid).map(s=>s.bounds);
 const floorIds=addWitness('old-floor-'+g.group,f,[]),closedIds=addWitness('old-closed-'+g.group,[],closedBoxes.map(s=>toBox(s.min,s.max)));
 const closedRoute=walk(ix,domainId,g.worldRoute.slice(0,2)); // on river second point E55, wall stops; city second point N38
 assert(!closedRoute.pass&&closedRoute.blocked>0,JSON.stringify(closedRoute));
 for(const id of closedIds)ix.remove(id);
 for(const i of opened.instances){const a=opened.assets.find(a=>a.assetId===i.assetId);await leases.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,domainId,chunkId:i.chunkId,instanceId:i.instanceId,transform:i.transform});}
 const openRoute=walk(ix,domainId,g.worldRoute);assert(openRoute.pass,JSON.stringify(openRoute));
 const active=leases.activeLeaseCount,released=leases.releaseDomain(domainId);assert.equal(released,active);for(const id of floorIds)ix.remove(id);assert.equal(ix.size,0);assert.equal(leases.activeLeaseCount,0);
 results.push({group:g.group,ownerChunk:old.chunkId,closed:{compiledSha256:sha(JSON.stringify(closedCompiled)),originalChunkHash:sha(JSON.stringify(old)),route:closedRoute,default:true},open:{compiledSha256:sha(JSON.stringify(compiled)),chunkSha256:sha(JSON.stringify(opened)),manifestRefs,instances:opened.instances.length,assets:opened.assets.length,resources:[...resource.values()].sort((a,b)=>a.uri.localeCompare(b.uri)),sidecarsReadDirectlyFromDisk:true,route:openRoute,released},scope:'old source witness floor and original selected closed boxes only, exact candidate V/S leases; no old host cut or authority'});
}
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,revisionSha256:hash(base+prefix+'-revision.json'),results}));
