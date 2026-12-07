/** Cross-branch donor receipt verification, exact original bytes, no binary duplication. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const base='assets-source/world-v4/underground/c6-pre',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),r=read(base+'/registry-candidate.json'),D='347130b692850a2eddbf96604f6b12193d0b8faf',DReceipt='175abf33c632a6d64f7f83ecbfd2af6377df3988',rp='assets-source/world-v4/review-d6-pre/c6-b02-fixed-donor.json';
const blob=(rev,p)=>execFileSync('git',['show',rev+':'+p],{maxBuffer:64*1024*1024}),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),receiptBytes=blob(DReceipt,rp),d=JSON.parse(receiptBytes);
assert.equal(d.sourceCommit,D);assert.equal(r.donor.sourceCommit,D);assert.equal(d.mountAllowed,false);assert.equal(d.CReference,'d10b57491');
const files=new Map();
function verify(x){if(files.has(x.path)){assert.equal(files.get(x.path).sha256,x.sha256);return}assert.equal(x.gitRef,D);const b=blob(D,x.path),delivered=blob(DReceipt,x.path);assert.equal(sha(b),x.sha256);assert.equal(b.length,x.bytes);assert.ok(b.equals(delivered),'D delivery differs: '+x.path);files.set(x.path,{path:x.path,sha256:x.sha256,bytes:x.bytes,gitRef:D,receiptCommit:DReceipt})}
for(const n of [...d.notices,d.sourceNotice])verify(n);
assert.deepEqual(Object.keys(d.assets).sort(),r.donor.assets.map(a=>a.assetId).sort());
for(const a of r.donor.assets){const da=d.assets[a.assetId],{pinnedLods,...definition}=a;assert.deepEqual(definition,da.definition);verify(da.localSupport);for(const l of da.lods){verify(l);const old=pinnedLods.find(x=>x.uri===l.uri);assert.equal(old.sha256,l.sha256);assert.equal(old.bytes,l.bytes)}}
const AB='3a6cb13298a1783c75a0ff8ee4f727d5c9f3d1d0',pin=path.resolve('.evidence/c6-walk-pinned',AB),{SupportIndex}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/support.ts')).href),{parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/collision-sidecar.ts')).href);
const homes=[],doors=[],scaleRepairs=[];
const city=r.regions.find(g=>g.group==='city'),t=city.assemblyToWorld,map=p=>t.rotation.map((v,i)=>v.reduce((n,x,j)=>n+x*p[j],t.translation[i]));
const near=(a,b)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-6);
for(const h of r.donor.homes){const dh=d.homes.find(x=>x.id===h.id);assert.ok(dh);
 for(const f of dh.files)verify(f);
 assert.deepEqual(dh.CAlreadyPlacedSupport.outerTransformOnly,h.outerTransformOnly);
 assert.equal(dh.CAlreadyPlacedSupport.source.sha256,h.source.sha256);
 assert.equal(sha(fs.readFileSync(h.source.path)),h.source.sha256);
 assert.equal(h.floors,27);assert.equal(h.requiresIndependentSupportProvider,true);
 const raw=read('public'+h.sidecar),resolved=toSupportColliders(parseCollisionSidecar(raw,h.assetId),h.assetId,h.outerTransformOnly);
 assert.equal(resolved.floors.length,h.floors);assert.equal(resolved.blockers.length,h.blockers);
 const ix=new SupportIndex(),scoped=[...resolved.floors,...resolved.blockers].map(x=>({...x,domainId:'underground/warrior-city',roomId:'annex/'+h.id}));for(const x of scoped)ix.insert(x);
 let sampled=0;for(const f of resolved.floors){const p=f.polygon.reduce((s,v)=>[s[0]+v[0]/4,s[1]+v[1]/4],[0,0]);const q={east:p[0],north:p[1],heightH:f.topH+.01,maxDrop:.03,domainId:'underground/warrior-city',roomId:'annex/'+h.id};assert.ok(ix.query(q));assert.equal(ix.query({...q,domainId:'underground/mine'}),null);sampled++}
 for(const x of scoped)assert.equal(ix.remove(x.id),true);assert.equal(ix.size,0);
 const source=read(h.source.path);assert.equal(source.sourceSupportSha256,dh.files.find(x=>x.path.endsWith('/support.json')).sha256);
 for(const c of h.components){assert.equal(c.sourceCommit,D);near(c.worldTransform.position,map(c.transform.position));assert.deepEqual(c.worldTransform.scale,[c.transform.scale[0],c.transform.scale[2],c.transform.scale[1]]);
 if(c.transform.scale[1]!==c.transform.scale[2])scaleRepairs.push({instanceId:c.instanceId,renderScale:c.transform.scale,enhScale:c.worldTransform.scale});
 }
 for(const door of dh.doors){verify(door.file);const c=h.components.find(x=>x.sourceStateBinding===door.definition.stateBinding);assert.ok(c);assert.equal(c.assetId,door.definition.assetId);near(c.worldTransform.position,map(c.transform.position));
 doors.push({id:c.instanceId,sourceId:door.definition.instanceId,assetId:c.assetId,sourceStateBinding:c.sourceStateBinding,sourceFixedSpec:door.fixedDoorSpec,worldHinge:c.worldTransform.position,closedWorldTransform:c.worldTransform,openDeltaRadians:door.fixedDoorSpec.openYaw-door.fixedDoorSpec.closedYaw,closedLeafAssemblyRenderBounds:c.closedLeafBounds,enabled:false,authority:'unbound; source D state identity is not registered in city',requiresSweep:'original donor only; preserve closed, verify actual clearance and original state authorization before binding'});
 }
 homes.push({id:h.id,assetId:h.assetId,sourceSupport:dh.files.find(x=>x.path.endsWith('/support.json')),outerTransformOnly:h.outerTransformOnly,alreadyPlacedS:h.sidecar,floors:h.floors,blockers:h.blockers,publicScopedInsertQueryRemoveSamples:sampled,sourceDoorCount:dh.doors.length,sourceStairProof:source.audit});
}
assert.equal(doors.length,6);assert.equal(homes.reduce((n,h)=>n+h.floors,0),54);assert.equal(homes.reduce((n,h)=>n+h.blockers,0),51);
const result={candidateOnly:true,mountAllowed:false,sourceCommit:D,DReceiptCommit:DReceipt,DReceiptPath:rp,DReceiptSha256:sha(receiptBytes),publicReference:AB,counts:d.counts,verifiedFiles:[...files.values()].sort((a,b)=>a.path.localeCompare(b.path)),homes,doors,scaleRepairs,notices:d.notices,policy:'Use exact D git object and shared original resource URI. No binary copy or R5 replacement. C placed S already includes house transform; outer assembly transform only. Source D render XYZ scale normalized to ENH once; old D source door yaw is a delta, not a new permission.',remaining:'AB unified S-only loader lease / per-placement door registration and live clearance not yet verified. Original floor/door sweep limitations remain. Direct public index insert/remove is fixture only.'};
fs.writeFileSync(base+'/donor-fixed-receipt.json',JSON.stringify(result,null,2)+'\n');console.log('DONOR_FIXED',files.size,d.counts,'renderScaleCorrections',scaleRepairs.length);
