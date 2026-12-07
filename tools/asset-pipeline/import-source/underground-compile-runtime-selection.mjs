/** Build actual candidate runtime registries from the reviewed frozen selection.
 * The original review receipts remain immutable. Closed P01 is approved for
 * isolated preparation only; full closed R2 is index/preparation material, not
 * an instruction to activate domains or to authorize entry. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {buildCompiledRegistry} from '../export-legacy/compile-legacy-world.mjs';
const base='assets-source/world-v4/underground/c6-pre/',out='public/models/world-v4/underground/runtime/',uri='/models/world-v4/underground/runtime/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=x=>crypto.createHash('sha256').update(x).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const mode=process.argv[2]??'closed-isolated',freeze=read(base+'c-final-selection-freeze.json'),selected=freeze.selectionModes.find(x=>x.mode===mode);
assert(['closed-isolated','closed-r2'].includes(mode)&&selected,'open review selections not authorized by this build');
const packet=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/underground-'+selected.script+'.mjs',...selected.args],{encoding:'utf8',maxBuffer:128*1024*1024}));
assert.equal(packet.resourceDigest,selected.resourceDigest);
assert.equal(packet.compiledSha256,selected.oldCompiledSha256);
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const canonical=buildCompiledRegistry(packet.chunks,opts);assert.equal(sha(JSON.stringify(canonical)),selected.ABCompiledSha256);
const registry=buildCompiledRegistry(packet.chunks,{...opts,includeCollisionIntegrity:true});
assert.equal(registry.chunks.length,selected.counts.chunks);assert.equal(Object.keys(registry.sharedAssets).length,selected.counts.assets);
assert.equal(registry.chunks.reduce((n,c)=>n+c.instances.length,0),selected.counts.instances);
const resources=new Map(packet.resources.map(r=>[r.uri,r]));
for(const asset of Object.values(registry.sharedAssets)){
 const s=resources.get(asset.collision.uri);assert(s&&s.kind==='S'&&s.sha256===asset.collision.sha256&&s.bytes===asset.collision.byteLength);
 for(const l of asset.visual.lods){const v=resources.get(l.uri);assert(v&&v.kind==='V'&&v.sha256===l.sha256&&v.bytes===l.byteLength);}
 assert(asset.source.licenseId&&asset.source.sourceRevision);
}
const label=mode==='closed-isolated'?'c-p01-closed':'c-full-closed-r2',registryName=label+'.registry.json',registryBytes=JSON.stringify(registry)+'\n';
const first=read(base+'first-item-mine-camp.json'),caps=read(base+'c11-first-item.json');
const envelope={schemaVersion:1,selectionId:label,mode,candidateOnly:true,authority:'none',
 scope:mode==='closed-isolated'?'isolated-preparation':'indexed-review-only',entryAllowed:false,
 originalHostUnchanged:true,sourceFreezeSha256:hash(base+'c-final-selection-freeze.json'),
 frozenCompiledSha256:selected.ABCompiledSha256,frozenResourceDigest:selected.resourceDigest,
 registryUri:uri+registryName,registrySha256:sha(registryBytes),registryBytes:Buffer.byteLength(registryBytes),
 chunkIds:registry.chunks.map(c=>c.chunkId),domains:[...new Set(registry.chunks.map(c=>c.domainId))].sort(),counts:selected.counts,
 originalEntry:first.entryAndReturn.originalEntry,inspectionAnchor:first.entryAndReturn.candidateInspectionEntry,inspectionOnly:true,
 closedFrontiers:mode==='closed-isolated'?caps.closedFrontiers.map(c=>({worldOrigin:c.worldOrigin,safeInteriorAnchor:c.safeInteriorAnchor})):[],
 originalReturnAuthority:first.entryAndReturn.originalReturnAuthority.policy,
 openApertures:false,resources:packet.resources};
fs.mkdirSync(out,{recursive:true});
const envelopeBytes=JSON.stringify(envelope)+'\n';
fs.writeFileSync(out+registryName,registryBytes);fs.writeFileSync(out+label+'.envelope.json',envelopeBytes);
console.log('C_RUNTIME_REGISTRY '+JSON.stringify({selection:label,registryUri:envelope.registryUri,registrySha256:envelope.registrySha256,registryBytes:envelope.registryBytes,envelopeUri:uri+label+'.envelope.json',envelopeSha256:sha(envelopeBytes),counts:envelope.counts,scope:envelope.scope,entryAllowed:false}));
