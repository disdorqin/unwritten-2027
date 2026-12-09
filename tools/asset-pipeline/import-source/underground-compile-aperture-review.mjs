/** Isolated preparation of four exact alternative owners. No old wall is
 * cut here. The default closed registry/envelope remain immutable.
 * Runtime consumers must select one revision before indexing and retain
 * all old source/entry authority until separately certified. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {buildCompiledRegistry} from '../export-legacy/compile-legacy-world.mjs';
const base='assets-source/world-v4/underground/c6-pre/',out='public/models/world-v4/underground/runtime/',uri='/models/world-v4/underground/runtime/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const freeze=read(base+'c-final-selection-freeze.json'),closed=read(out+'c-full-closed-r2.registry.json'),envelope=read(out+'c-full-closed-r2.envelope.json');
assert.equal(hash(out+'c-full-closed-r2.registry.json'),envelope.registrySha256);
assert.equal(hash(base+'c-final-selection-freeze.json'),envelope.sourceFreezeSha256);
const selected=freeze.selectionModes.find(x=>x.mode==='four-open-review-only');
const packet=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/underground-'+selected.script+'.mjs',...selected.args],{encoding:'utf8',maxBuffer:128*1024*1024}));
assert.equal(packet.resourceDigest,selected.resourceDigest);assert.equal(packet.compiledSha256,selected.oldCompiledSha256);assert.equal(packet.receiptSha256,selected.reviewReceiptSha256);
assert.equal(packet.mountAllowed,false);assert.equal(packet.candidateOnly,true);
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
assert.equal(sha(JSON.stringify(buildCompiledRegistry(packet.chunks,opts))),selected.ABCompiledSha256);
const open=buildCompiledRegistry(packet.chunks,{...opts,includeCollisionIntegrity:true}),rows=[],pinMap=new Map(packet.resources.map(p=>[p.uri,p]));
assert.equal(open.chunks.length,closed.chunks.length);assert.equal(open.chunks.reduce((n,c)=>n+c.instances.length,0),3584);
const owners=new Set(packet.sourceApertures.map(a=>a.ownerChunk));assert.equal(owners.size,4);
for(const c of open.chunks.filter(c=>!owners.has(c.chunkId)))assert.deepEqual(c,closed.chunks.find(x=>x.chunkId===c.chunkId));
for(const a of packet.sourceApertures){
 const raw=packet.chunks.find(c=>c.chunkId===a.ownerChunk),old=closed.chunks.find(c=>c.chunkId===a.ownerChunk);
 assert.equal(sha(JSON.stringify(raw)),a.newHash);assert.equal(a.mountAllowed,false);assert.equal(a.defaultClosed,true);assert.equal(a.requiresAtomicOldVAndSReplacement,true);
 const variant=buildCompiledRegistry([raw],{...opts,includeCollisionIntegrity:true});
 assert.equal(variant.chunks.length,1);assert.equal(variant.chunks[0].instances.length,a.newInstances);
 const resources=new Map(),visualDependencies=new Map(),add=(u,kind)=>{
  const pin=pinMap.get(u);assert(pin&&pin.kind===kind);const b=fs.readFileSync('public'+u);assert.equal(sha(b),pin.sha256);assert.equal(b.length,pin.bytes);resources.set(u,pin);return b;
 };
 for(const d of Object.values(variant.sharedAssets)){
  assert(d.source.licenseId&&d.source.sourceRevision);add(d.collision.uri,'S');
  for(const l of d.visual.lods){
   const b=add(l.uri,'V'),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));assert(!(j.buffers??[]).some(b=>b.uri));
   const dependencies=new Set([l.uri]);
   for(const im of j.images??[])if(im.uri&&!im.uri.startsWith('data:')){const u=path.posix.resolve(path.posix.dirname(l.uri),im.uri);assert(u.endsWith('.png'));add(u,'V');dependencies.add(u)}
   visualDependencies.set(l.uri,[...dependencies].sort());
  }
 }
 // The exact compiled old owner itself is embedded for structural comparison
 // (not a hash of JSON reserialization in the browser).
 const id='c-aperture-'+a.group+'-review',file=id+'.registry.json',b=JSON.stringify(variant)+'\n';
 const meta={schemaVersion:1,selectionId:id,candidateOnly:true,authority:'none',scope:'isolated-aperture-review',entryAllowed:false,openApertures:true,
  baseSelectionId:envelope.selectionId,baseRegistrySha256:envelope.registrySha256,sourceFreezeSha256:envelope.sourceFreezeSha256,
  frozenResourceDigest:selected.resourceDigest,frozenOwnerOldHash:a.oldHash,frozenOwnerNewHash:a.newHash,ownerChunk:a.ownerChunk,domainId:raw.domainId,group:a.group,
  oldOwner:old,registryUri:uri+file,registrySha256:sha(b),registryBytes:Buffer.byteLength(b),chunkIds:[a.ownerChunk],domains:[raw.domainId],
  counts:{chunks:1,instances:a.newInstances,assets:Object.keys(variant.sharedAssets).length,resources:resources.size},
  resources:[...resources.values()].sort((a,b)=>a.uri<b.uri?-1:a.uri>b.uri?1:0),
  visualDependencies:[...visualDependencies].sort(([a],[b])=>a<b?-1:a>b?1:0),sourceSelectors:a.sourceSelectors,sourceReplacement:a.sourceReplacement,sourceRevisionSha256:a.sourceRevisionSha256,selectionSha256:a.selectionSha256,sources:a.sources,links:a.links,worldRoute:a.worldRoute,
  oldSourceUnchanged:true,requiresAtomicOldVAndSReplacement:true,defaultClosed:true};
 const data=JSON.stringify(meta)+'\n';if(process.argv.includes('--emit')){fs.writeFileSync(out+file,b);fs.writeFileSync(out+id+'.envelope.json',data)}
 rows.push({group:a.group,id,ownerChunk:a.ownerChunk,domainId:raw.domainId,instances:meta.counts.instances,assets:meta.counts.assets,resources:meta.counts.resources,registrySha256:meta.registrySha256,envelopeSha256:sha(data),envelopeUri:uri+id+'.envelope.json'});
}
console.log(JSON.stringify({authority:'none',entryAllowed:false,baseRegistrySha256:envelope.registrySha256,rows}));
