/** Install only the fixed reviewed generated artifacts. The original
 * donor and the already accepted upper-shaft collision stay immutable. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const run='run-243ce0840c974e428b2a9e5a5aa05ebd',dir=resolve('.evidence/managed-temp',run),review=readFileSync(resolve(dir,'0-workshop-split-review.json'));
assert.equal(sha(review),'b7fd74ad9b8990df3d021205e9ba5f42ac3925af492f3959f45525be8b5e23ae');
const r=JSON.parse(review);assert.equal(r.matched,3744);assert.equal(r.missing+r.ambiguous,0);
const base='/models/world-v4/legacy/original-crater-workshop-split-r1/',dest=resolve('public'+base);
const registry=JSON.parse(readFileSync('public/models/world-v4/legacy/c/crater-r1/registry.json','utf8')),upper=JSON.parse(readFileSync('public/models/world-v4/legacy/original-upper-tile-r1/manifest.json','utf8'));
const writes=[],cells=[];let i=0;
for(const row of r.splits){
 const original=row.cell==='q1-crater/0:-1'?upper.asset:registry.sharedAssets[row.assetId];assert(original);assert.deepEqual(original.collision,row.collision);
 const lods=row.lods.map(l=>{
  const old=original.visual.lods.find(p=>p.level===l.level);assert.deepEqual(l.source,{uri:old.uri,sha256:old.sha256,bytes:old.byteLength});
  const b=readFileSync(resolve(dir,(++i)+'-'+l.file));assert.equal(b.length,l.bytes);assert.equal(sha(b),l.sha256);assert(b.length<=old.byteLength);
  assert.equal(basename(l.file),l.file);writes.push({file:resolve(dest,l.file),bytes:b});
  return {level:l.level,uri:base+l.file,sha256:l.sha256,byteLength:l.bytes};
 });
 const asset={...original,revision:sha(Buffer.from(JSON.stringify(lods))).slice(0,16),visual:{...original.visual,lods}};
 cells.push({chunkId:'original-west/'+row.cell,assetId:row.assetId,originalRevision:original.revision,asset,assetDigest:sha(Buffer.from(JSON.stringify(asset)+'\n')),pins:lods.map(l=>({uri:l.uri,sha256:l.sha256,bytes:l.byteLength}))});
}
const manifest=Buffer.from(JSON.stringify({schema:1,authority:'none',cells})+'\n');
writes.push({file:resolve(dest,'manifest.json'),bytes:manifest});
for(const w of writes)if(existsSync(w.file))assert(readFileSync(w.file).equals(w.bytes),'would overwrite different resource '+w.file);
mkdirSync(dest,{recursive:true});for(const w of writes)if(!existsSync(w.file))writeFileSync(w.file,w.bytes,{flag:'wx'});
console.log(JSON.stringify({manifest:{uri:base+'manifest.json',sha256:sha(manifest),bytes:manifest.length},pins:cells.flatMap(c=>c.pins),cells:cells.length,bytes:writes.reduce((n,w)=>n+w.bytes.length,0)}));
