/* D-P01 read-only candidate assembly. The first piece remains 112 actual
 * placements; the academy revision is selected only in the full sky closure.
 * No runtime mount, new gameplay domain or authority. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const root=process.cwd(),B='assets-source/world-v4/review-d6-pre/',AB='3e7240865b4d22e98dca2e177e7461d2a2aff27c';
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const frozen=read(B+'registry-candidate.json'),piece=read(B+'r6-first-piece-sky.json'),admission=read(B+'r6-first-piece-admission.json');
const variant=read('assets-source/world-v4/sky/d04-academy-leaves/variant.json'),replacement=read(variant.replacement);
assert(frozen.candidateOnly&&!frozen.mountAllowed&&piece.candidateOnly&&!piece.mountAllowed);
assert.equal(sha(variant.exclusiveWith),variant.sourceChunkSha256);
const sky=frozen.registryPayload.chunks.filter(c=>c.domainId==='sky'),original=sky.find(c=>c.chunkId===replacement.chunkId);
assert(original&&!piece.chunks.includes(replacement.chunkId));
const revised=structuredClone(original);
for(const a of variant.assets){
 const src=replacement.assets.find(x=>x.assetId===a.assetId),i=replacement.instances.find(x=>x.assetId===a.assetId);
 assert(src&&i&&sha('public'+src.visual.lods[0].uri)===a.source.sha256);
 const {stateBinding,...closed}=i;
 const inst={...closed,transform:{...i.transform,rotation:[0,0,1,6.123233995736766e-17]}};
 if(a.source.side==='jamb'){revised.assets.push(src);revised.instances.push(inst);}
 else{
  const oldId='uw.sky.academy.door-'+a.source.side;
  const j=revised.assets.findIndex(x=>x.assetId===oldId),k=revised.instances.findIndex(x=>x.instanceId===i.instanceId);
  assert(j>=0&&k>=0);assert(frozen.dynamic.find(x=>x.instanceId===i.instanceId).enabled===false);
  revised.assets[j]=src;revised.instances[k]=inst;
 }
}
const selected=sky.map(c=>c.chunkId===revised.chunkId?revised:c);
assert.equal(selected.length,160);assert.equal(selected.reduce((n,c)=>n+c.instances.length,0),1211);
const first=selected.filter(c=>piece.chunks.includes(c.chunkId));
assert.equal(first.length,2);assert.deepEqual(first.flatMap(c=>c.instances.map(i=>i.instanceId)).sort(),piece.resourceClosure.placementIds);
assert.equal(first.flatMap(c=>c.instances).length,112);
const ids=new Set(selected.flatMap(c=>c.instances.map(i=>i.instanceId)));assert.equal(ids.size,1211);
assert(!selected.flatMap(c=>c.assets).some(a=>['uw.sky.academy.door-left','uw.sky.academy.door-right'].includes(a.assetId)));
const cache=path.join(root,'.evidence/d06-ab-contract',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){
 const b=execFileSync('git',['show',AB+':'+f]),p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(cache,'tools/asset-pipeline/export-legacy/compile-legacy-world.mjs')).href);
const opt={assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root};
const compiled=buildCompiledRegistry(selected,opt);
assert.equal(compiled.chunks.length,160);
assert.throws(()=>buildCompiledRegistry([...selected,original],opt),/duplicate chunk/);
for(const id of piece.resourceClosure.closedDynamicIds){assert(frozen.dynamic.find(x=>x.instanceId===id)?.enabled===false,id);}
assert(admission.allOriginalPortalStatesPreserved&&admission.originalStarportReference.id==='original-starport-S1');
const sources=[B+'registry-candidate.json',B+'r6-first-piece-sky.json',B+'r6-first-piece-admission.json',B+'d03-core-link-receipt.json',B+'d04-function-route-receipt.json',B+'d05-sky-frame-candidate.json',B+'d05-sky-frame-receipt.json','assets-source/world-v4/sky/d04-academy-leaves/variant.json',variant.replacement];
const summary={AB,candidateOnly:true,mountAllowed:false,skyChunks:compiled.chunks.length,skyPlacements:ids.size,skyUniqueAssets:Object.keys(compiled.sharedAssets).length,firstPiecePlacements:112,firstPieceClosedDynamics:piece.resourceClosure.closedDynamicIds.length,firstPieceRooms:piece.houses.map(h=>({id:h.id,levels:h.roomsByFloor})),firstPieceChunks:piece.chunks,uniqueOriginalEntry:admission.originalStarportReference.id,sourceHashes:Object.fromEntries(sources.map(p=>[p,sha(p)])),compiledDigest:createHash('sha256').update(JSON.stringify(compiled)).digest('hex'),originalFrontierPolicy:piece.unmountedBoundaryPolicy,frontierAuthority:'unbound; AB must enforce closed frontier on actual mounted provider before first entry',scope:'stable content selection and actual compiler; whole sky replacement remains atomic, 112-placement first piece diagnostic only'};
export {selected,summary};
if(!process.argv.includes('--compose-d13'))console.log('D06_PACKAGE '+JSON.stringify(summary));
