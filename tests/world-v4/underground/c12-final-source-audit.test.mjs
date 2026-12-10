import {closedReceiptBytes,closedReceiptHash} from '../../../tools/asset-pipeline/import-source/closed-receipt-pin.mjs';
/** Latest source geometry re-extraction + exact selection checks.
 * No model generation, original wall edits, or permission changes. */
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {Ray,Vector3,Box3} from 'three';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p)),digest=x=>sha(JSON.stringify(x));
const AB='cd57638c935c2177b8af5a4ad0ef1467fa4d30cf',blob=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:32*1024*1024}),vec=p=>new Vector3(...p);
test('four original source cutouts re-extracted from real builders, closed rays and immutable replacement bytes',()=>{
 const jobs=[['underground-c08-seam-source.ts','c08-seam'],['underground-c08-palace-source.ts','c08-palace-seam'],['underground-c08-mine-source.ts','c08-mine-seam']];
 const results=[];
 for(const [script,prefix] of jobs){
  const frozen=read(base+prefix+'-source.json'),raw=execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/'+script],{encoding:'utf8',maxBuffer:32*1024*1024}),actual=JSON.parse(raw);
  assert.deepEqual(actual,frozen,'real detached source geometry drift '+prefix);
  for(const s of actual.sources)assert.equal(sha(blob(AB,s.path)),s.sha256,'AB old source changed '+s.path);
  const revision=read(base+prefix+'-revision.json');
  for(const g of revision.groups){
   const old=g.group==='mine'?actual:actual.groups.find(x=>x.id===g.group),tri= g.group==='mine'?old.wall.filter(t=>g.sourcePatch.selectors.some(s=>s.triangleIndex===t.triangleIndex)).map(t=>t.p):[];
   const boxes=g.group==='mine'?[]:old.records.filter(r=>g.sourcePatch.selectors.some(s=>s.sourceId===r.sourceId&&s.triangleSha256===r.triangleSha256)).map(r=>r.bounds);
   const start=g.oldLocalRoute[0],end=g.oldLocalRoute[1],direction=vec(end).sub(vec(start));direction.z=0;direction.normalize();const lateral=new Vector3(-direction.y,direction.x,0);
   let blocked=0;for(const x of [-.25,0,.25])for(const h of [.32,.95,1.65]){
    const origin=vec(start).addScaledVector(lateral,x).add(new Vector3(0,0,h)),ray=new Ray(origin,direction);
    const hit=tri.some(t=>{const p=ray.intersectTriangle(...t.map(vec),false,new Vector3());return p&&p.distanceTo(origin)<5;})||boxes.some(b=>{const p=ray.intersectBox(new Box3(vec(b.min),vec(b.max)),new Vector3());return p&&p.distanceTo(origin)<5;});
    if(hit)blocked++;
   }
   assert.equal(blocked,9,g.group+' old closed source wall');assert(g.sourcePatch.oldDefaultClosed&&!g.mountAllowed);
   let resources=0;for(const m of [g.sourcePatch,g.connector,g.mouthManifest]){assert.equal(closedReceiptHash(m.manifest,m.manifestSha256),m.manifestSha256);for(const [u,x] of Object.entries(m.dependencies)){assert.equal(closedReceiptHash('public'+u,x.sha256),x.sha256);assert.equal(closedReceiptBytes('public'+u,x.sha256).length,x.bytes);resources++;}}
   results.push({group:g.group,sourceSelectors:g.sourcePatch.selectors.length,originalClosedRays:blocked,actualDependencyChecks:resources,originalSourceSha256:hash(base+prefix+'-source.json'),openHistoricalRays:g.openTriangleAudit.rays,openHistoricalFailed:g.openTriangleAudit.failed});
  }
 }
 assert.equal(results.length,4);console.log('C12_SOURCE_FINAL '+JSON.stringify({referenceAB:AB,results,originalWallsClosed:true,mountAllowed:false}));
});
const packet=mode=>JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/underground-c12-closed-aggregate.mjs','--selection-packet='+mode],{encoding:'utf8',maxBuffer:64*1024*1024}));
test('actual 94 chunks closed selection, 21 closed door poses and exact four-owner alternatives',()=>{
 const closed=packet('closed-r2'),open=packet('four-open-review-only'),doors=read(base+'c05-doors.json'),freeze=read(base+'c-final-selection-freeze.json'),old=new Map(closed.chunks.map(c=>[c.chunkId,c])),fresh=new Map(open.chunks.map(c=>[c.chunkId,c]));
 assert.equal(old.size,94);assert.equal(fresh.size,94);assert(!closed.mountAllowed&&!open.mountAllowed);
 const changed=[...old.keys()].filter(id=>digest(old.get(id))!==digest(fresh.get(id)));assert.equal(changed.length,4);assert.deepEqual([...changed].sort(),freeze.apertures.map(x=>x.ownerChunk).sort());
 const checked=[];for(const d of doors.instances){assert(!d.enabled);for(const m of [old,fresh]){const c=m.get(d.chunkId),i=c.instances.find(x=>x.instanceId===d.instanceId),a=c.assets.find(x=>x.assetId===i.assetId);assert.deepEqual(i.transform,d.closed);const p=doors.prototypes.find(x=>x.assetId===a.assetId);assert(p);assert.equal(hash('public'+p.sourceUri),p.sourceSha256);assert(p.best.closedBlocked===p.best.rayCount&&p.best.openClear===p.best.rayCount);}checked.push(d.instanceId);}
 for(const a of freeze.apertures){assert.equal(digest(old.get(a.ownerChunk)),a.oldHash);assert.equal(digest(fresh.get(a.ownerChunk)),a.newHash);assert(a.links.every(l=>!l.enabled&&l.authority==='unbound'));}
 console.log('C12_SELECTION_FINAL '+JSON.stringify({closedChunks:old.size,openChunks:fresh.size,unchangedChunks:90,replacedOwners:changed,closedDoors:checked.length,closedHash:closed.compiledSha256,openHash:open.compiledSha256,mountAllowed:false}));
});
