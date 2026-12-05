/** Actual AB collision parser and S-only lease for independent berth
 * revision. Does not install a runtime scene or replace frozen registry. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='b7e0deda18370e27de8e8ef3fdd315958951d9df',root=process.cwd(),B='assets-source/world-v4/space/d19-expedition-berth/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(B+'variant.json');assert(v.candidateOnly&&!v.mountAllowed);assert.equal(sha('public'+v.uri),v.sha256);assert.equal(sha('public'+v.sourceUri),v.sourceSha256);
const cache=path.join(root,'.evidence/d19-berth-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['-C','../window-b','show',AB+':'+f]));
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts'),{buildCompiledRegistry}=await imp('tools/asset-pipeline/export-legacy/compile-legacy-world.mjs');
const r=read('assets-source/world-v4/review-d6-pre/registry-candidate.json'),p=r.placements[v.replaceOnly],original=r.registryPayload.chunks.find(c=>c.instances.some(i=>i.instanceId===v.replaceOnly)),chunk=structuredClone(original),i=chunk.instances.find(i=>i.instanceId===v.replaceOnly),old=chunk.assets.find(a=>a.assetId===i.assetId);
const asset={...old,assetId:v.assetId,revision:v.sha256.slice(0,16),visual:{...old.visual,bounds:v.boundsENH,lods:[{level:0,uri:v.uri}]},collision:{uri:v.sidecar,supportRequired:true},source:{...old.source,sourceRevision:'D19 berth source vertex revision'}};
chunk.assets.push(asset);i.assetId=asset.assetId;
const selected=buildCompiledRegistry([chunk],{assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root});assert.equal(selected.chunks.length,1);assert.throws(()=>buildCompiledRegistry([original,chunk],{assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root}),/duplicate chunk/);
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async uri=>read(uri)),domainId='weiyang-hub',roomId='expedition-berth';
const spec={assetId:v.assetId,revision:asset.revision,uri:v.sidecar,domainId,roomId,instanceId:v.replaceOnly,chunkId:'d19-berth-candidate',transform:p.compiledTransform};
const l=await reg.acquire(spec);let support=0,blocked=0,voids=0;
for(let n=426.05;n<=433.70;n+=.05)for(const e of [274-.28,274,274+.28,275.02]){
 const q={east:e,north:n,heightH:-5.95,maxDrop:.10,domainId,roomId};
 const hit=index.query(q);assert(hit&&Math.abs(hit.topH+6)<1e-6,JSON.stringify(q));support++;
 assert(!index.bodyBlocked({east:e,north:n,standH:-6,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:-6}));
 assert.equal(index.query({...q,roomId:'other-berth'}),null);
}
for(const e of [274-1.56,274+1.56])for(let n=426.1;n<433.70;n+=.1){assert(index.bodyBlocked({east:e,north:n,standH:-6,radius:.28,bodyHeight:1.8,domainId,roomId}));blocked++;}
for(const e of [274,270,278])for(let n=434.0;n<463;n+=.25){assert.equal(index.query({east:e,north:n,heightH:-5.95,maxDrop:.1,domainId,roomId}),null);voids++;}
await assert.rejects(()=>reg.acquire(spec),/already exists/);assert(l.release());assert.equal(index.size,0);assert.equal(reg.activeLeaseCount,0);
console.log('D19_BERTH_PROVIDER '+JSON.stringify({AB,actualAssetSha256:v.sha256,compiledChunks:selected.chunks.length,oldNewDuplicateRejected:true,deckSupportSamples:support,railBlocks:blocked,centralVoidDenials:voids,wrongRoomDenied:true,zeroResidual:true,candidateOnly:true,mountAllowed:false}));
