/** C independent exact AB provider consumption of new fixed D V2 hardware,
 * plus actual two-source minimal tread counterexample. No host mutation. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='de7e5ceb704d3a8ec1d0e9c845d1c37c4e89db2a',D='76798e63c64b17f2f971f188543473f507b629c1',base='assets-source/world-v4/underground/c6-pre/',dp='assets-source/world-v4/review-d6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),blob=(r,p)=>execFileSync('git',['show',r+':'+p],{maxBuffer:32*1024*1024});
const pin=path.resolve('.evidence/c6-shared-pinned',AB),files=['src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/player/walk-sim.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/schema.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
for(const f of files){const b=blob(AB,f),p=path.join(pin,f);if(!fs.existsSync(p)){fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);}assert.equal(sha(fs.readFileSync(p)),sha(b));}
if(!fs.existsSync(path.join(pin,'package.json')))fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const [{SupportIndex},{parseCollisionSidecar,toSupportColliders},{LocalWalkSim,STEP_HEIGHT,BODY_RADIUS}]=await Promise.all(files.slice(0,3).map(p=>import(pathToFileURL(path.join(pin,p)).href)));
const r=read(base+'registry-candidate.json'),v=JSON.parse(blob(D,dp+'d02-fixed-donor-closure-v2.json')),mesh=read(base+'c06-donor-v2-final.json'),domainId='underground/warrior-city';assert(v.selectionDigest===mesh.selectionDigest&&!v.mountAllowed);
const yaw=q=>2*Math.atan2(q[2],q[3]),qz=a=>[0,0,Math.sin(a/2),Math.cos(a/2)],place=(t,p)=>{const a=yaw(t.rotation),[x,y,z]=p;return [x*Math.cos(a)-y*Math.sin(a)+t.position[0],x*Math.sin(a)+y*Math.cos(a)+t.position[1],z+t.position[2]];},compose=(a,b)=>({position:place(a,b.position),rotation:qz(yaw(a.rotation)+yaw(b.rotation)),scale:b.scale});
test('six D V2 actual fixed and moving hardware sidecars in latest AB S index',()=>{
 const ix=new SupportIndex(),ids=new Set(),doors=[];
 function add(raw,id,t){const s=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),id,t,{domainId}),all=[...s.floors,...s.blockers];for(const c of all){assert(!ids.has(c.id));ix.insert(c);ids.add(c.id);}return all.map(c=>c.id);}
 function remove(list){for(const i of list){assert(ix.remove(i));assert(ids.delete(i));}}
 const annex=r.registryPayload.chunks.find(c=>c.chunkId==='uw.c.connected.annex'),defs=new Map(annex.assets.map(a=>[a.assetId,a]));
 for(const i of annex.instances)add(read('public'+defs.get(i.assetId).collision.uri),i.instanceId,i.transform);
 for(const h of r.donor.homes){
  add(read('public'+h.sidecar),h.id+'-fixed',h.outerTransformOnly);
  // The original actual furniture AND window bounds, not invented clearances.
  for(const c of h.components.filter(c=>/-prop\d+$|-window\d+$/.test(c.instanceId))){const [min,max]=c.actualRenderBounds,id='c06.source.'+c.instanceId;add({schemaVersion:2,assetId:id,source:'pinned actual source component bounds',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[{min,max}]},c.instanceId,h.outerTransformOnly);}
  for(const d of v.doors.filter(d=>d.home===h.id)){
   const closed=compose(h.outerTransformOnly,d.closedTransform),open={...closed,rotation:qz(yaw(closed.rotation)+d.openDeltaRadians)},fixed=add(d.fixedJambCollision,d.id+'/jamb',compose(h.outerTransformOnly,d.fixedJambTransform)),moving=add(d.leafCollision,d.id+'/leaf',closed);
   assert.equal(fixed.length,9);assert.equal(moving.length,4);doors.push({d,h,closed,open,fixed,moving});}
 }
 const rows=[];for(const e of doors){const d=e.d,raw=JSON.parse(blob(v.geometryCommit,dp+d.originalReceipt)),[a,b]=raw.bodyRoute.endsENH.map(p=>place(e.h.outerTransformOnly,p)),points=Array.from({length:53},(_,i)=>a.map((x,k)=>x+(b[k]-x)*i/52));
  function probe(p){const [east,north,heightH]=p,q={east,north,radius:.27,standH:heightH,supportHeight:heightH,bodyHeight:1.8,domainId},s=ix.query({east,north,heightH:heightH+.1,maxDrop:.2,domainId});return {blocked:ix.bodyBlocked(q),moving:ix.bodyBlockingColliders(q).some(x=>e.moving.includes(x.id)),support:!!s&&Math.abs(s.topH-heightH)<.1};}
  const closed=points.map(probe);assert(closed[26].moving,d.id+' center closed not blocked');
  remove(e.moving);e.moving=add(d.leafCollision,d.id+'/leaf',e.open);const open=points.map(probe);assert(open.every(x=>!x.blocked&&x.support),d.id+' V2 open route blocked');assert(e.fixed.every(i=>ids.has(i)),'fixed hinge removed with moving leaf');
  remove(e.moving);e.moving=add(d.leafCollision,d.id+'/leaf',e.closed);assert(probe(points[26]).moving,'reclose failure');
  rows.push({id:d.id,closedBlocked:closed.filter(x=>x.blocked).length,openClear:open.length,openSupport:open.filter(x=>x.support).length,fixedRetained:9,moving:4});
 }
 const before=ix.size;remove([...ids]);assert.equal(ix.size,0);console.log('C06_V2_PROVIDER '+JSON.stringify({referenceAB:AB,referenceD:D,selectionDigest:v.selectionDigest,providerHashes:Object.fromEntries(files.map(p=>[p,sha(blob(AB,p))])),colliders:before,rows,zeroResidual:true,candidateOnly:true,mountAllowed:false}));
});
test('latest AB actual rotated tread contact minimal replay, no geometric enlargement',()=>{
 const prior=read(base+'c06-tread-minimal.json'),rows=[];
 for(const old of prior.rows){const h=r.donor.homes.find(h=>h.id===old.house),raw=read('public'+h.sidecar),s=toSupportColliders(parseCollisionSidecar(raw,h.assetId),h.id+'-fixed',h.outerTransformOnly,{domainId}),ix=new SupportIndex(),floor=s.floors[0],tread=s.floors[9];assert.deepEqual(floor,old.floor);assert.deepEqual(tread,old.tread);ix.insert(floor);ix.insert(tread);
  const sim=new LocalWalkSim(old.start,ix);sim.setDomainId(domainId);const d=Math.hypot(old.goal[0]-old.start.east,old.goal[1]-old.start.north);
  for(let i=0;i<12;i++)sim.update(1/60,{forward:(old.goal[1]-old.start.north)/d,right:(old.goal[0]-old.start.east)/d,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
  const [east,north]=old.next,probes=[[0,0],[-BODY_RADIUS,0],[BODY_RADIUS,0],[0,-BODY_RADIUS],[0,BODY_RADIUS]].map(([e,n])=>ix.query({east:east+e,north:north+n,heightH:old.start.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId}));
  rows.push({house:old.house,sourceSha256:sha(fs.readFileSync('public'+h.sidecar)),heightM:tread.topH-floor.topH,nearestContactM:old.nearestTreadDistance,radius:BODY_RADIUS,allFiveProbesLower:probes.every(p=>p?.topH===floor.topH),blockedFrames:sim.blockedCount,actualMovementM:Math.hypot(sim.pose.east-old.start.east,sim.pose.north-old.start.north)});
 }
 console.log('C06_TREAD_LATEST '+JSON.stringify({referenceAB:AB,rows,candidateOnly:true,mountAllowed:false,scope:'actual minimal source-only controller check; do not widen or delete correct tread'}));
 assert(rows.every(x=>x.blockedFrames===12&&x.actualMovementM===0&&x.allFiveProbesLower),'controller behavior changed: retarget full replay');
});
