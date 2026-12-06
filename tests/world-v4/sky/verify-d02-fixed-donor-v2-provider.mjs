/** Actual AB collision parser/index, fixed C assembly, no host or authority. */
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const AB='54f8be10f3454387cbd2aaf87a2a87f5ffc92873',base='assets-source/world-v4/review-d6-pre/',cpath='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex'),blob=(r,p)=>execFileSync('git',['show',r+':'+p],{maxBuffer:32*1024*1024}),v=read(base+'d02-fixed-donor-closure-v2.json'),C=v.pinnedC;
const ab=path.resolve('../window-b'),files=['src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts'];const providerHashes={};
for(const p of files){const b=blob(AB,p);assert.equal(fs.readFileSync(path.join(ab,p),'utf8').replace(/\r\n/g,'\n'),b.toString('utf8'));providerHashes[p]=sha(b);}
const [{SupportIndex},{parseCollisionSidecar,toSupportColliders}]=await Promise.all(files.map(p=>import(pathToFileURL(path.join(ab,p)).href)));
const reg=JSON.parse(blob(C,cpath+'registry-candidate.json')),idx=new SupportIndex(),domainId='underground/warrior-city',all=new Set(),doors=new Map();
const yaw=q=>2*Math.atan2(q[2],q[3]),qz=a=>[0,0,Math.sin(a/2),Math.cos(a/2)],rot=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a),p[2]],place=(t,p)=>rot(p,yaw(t.rotation)).map((x,i)=>x+t.position[i]),compose=(a,b)=>({position:place(a,b.position),rotation:qz(yaw(a.rotation)+yaw(b.rotation)),scale:b.scale});
function add(raw,id,t){const s=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),id,t,{domainId});const ids=[];for(const c of [...s.floors,...s.blockers]){assert(!all.has(c.id));idx.insert({...c,domainId});all.add(c.id);ids.push(c.id);}return ids;}
function remove(ids){for(const id of ids){assert(idx.remove(id));assert(all.delete(id));}}
const annex=reg.registryPayload.chunks.find(c=>c.chunkId==='uw.c.connected.annex'),defs=new Map(annex.assets.map(a=>[a.assetId,a]));
for(const i of annex.instances)add(JSON.parse(blob(C,'public'+defs.get(i.assetId).collision.uri)),i.instanceId,i.transform);
for(const h of reg.donor.homes){
 add(JSON.parse(blob(C,'public'+h.sidecar)),h.id+'-fixed',h.outerTransformOnly);
 for(const c of h.components.filter(c=>/-prop\d+$/.test(c.instanceId))){
  const [min,max]=c.actualRenderBounds,id='c06.furniture.'+c.instanceId;
  add({schemaVersion:2,assetId:id,source:'pinned C placed furniture bounds',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[{min,max}]},c.instanceId,h.outerTransformOnly);
 }
 for(const d of v.doors.filter(d=>d.home===h.id)){
  const closed=compose(h.outerTransformOnly,d.closedTransform),opened={...closed,rotation:qz(yaw(closed.rotation)+d.openDeltaRadians)};
  const fixed=add(d.fixedJambCollision,d.id+'-jamb',compose(h.outerTransformOnly,d.fixedJambTransform));
  const moving=add(d.leafCollision,d.id+'-leaf',closed);
  doors.set(d.id,{d,h,closed,opened,fixed,moving});
 }
}
const rows=[];
for(const [id,e] of doors){
 const old=read(base+e.d.originalReceipt),p0=place(e.h.outerTransformOnly,old.bodyRoute.endsENH[0]),p1=place(e.h.outerTransformOnly,old.bodyRoute.endsENH[1]);
 const points=Array.from({length:53},(_,i)=>p0.map((x,k)=>x+(p1[k]-x)*i/52));
 function sample(p){const [east,north,h]=p,hit=idx.query({east,north,heightH:h+.1,maxDrop:.2,domainId});const q={east,north,radius:.27,standH:h,supportHeight:h,bodyHeight:1.8,domainId};return {hit,blockers:idx.bodyBlockingColliders(q).map(c=>c.id),blocked:idx.bodyBlocked(q)};}
 const closed=points.map(sample);
 assert(closed[26].blockers.some(s=>e.moving.includes(s)),id+' not blocked by actual closed leaf at center');
 remove(e.moving);e.moving=add(e.d.leafCollision,id+'-leaf',e.opened);
 const opened=points.map(sample),openBlocked=opened.map((s,i)=>({i,blockers:s.blockers})).filter(s=>s.blockers.length);
 const supports=opened.filter(s=>s.hit&&Math.abs(s.hit.topH-p0[2])<=.1).length;
 rows.push({id,closedCenter:true,closedBlocked:closed.filter(s=>s.blocked).length,openClear:opened.filter(s=>!s.blocked).length,supports,openBlocked,fixedBoxes:e.fixed.length,movingBoxes:e.moving.length});
 remove(e.moving);e.moving=add(e.d.leafCollision,id+'-leaf',e.closed);
}
const count=idx.size;remove([...all]);assert.equal(idx.size,0);
console.log('D02_V2_PROVIDER '+JSON.stringify({AB,C,selectionDigest:v.selectionDigest,providerHashes,colliders:count,rows,zeroResidual:true,candidateOnly:true,mountAllowed:false,scope:'actual AB parser and index, all original C shell/annex/furniture blockers plus 6 new leaves and fixed hardware; no host or state authorization'}));
assert(rows.every(r=>r.openClear===53&&r.supports===53),JSON.stringify(rows));
