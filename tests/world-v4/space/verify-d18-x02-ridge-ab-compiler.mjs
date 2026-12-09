/** Actual AB compiler on one independent X02 infrastructure candidate.
 * Preserve frozen original D13 registry and all original C17 identities. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='e27bf2600969478284f836ed1b270f9c739dfa95',ab=path.resolve('../window-b'),B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d18-x02-ridge-walkway-v1/variant.json';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const files=['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs'],abHashes={};
for(const f of files){const b=execFileSync('git',['show',AB+':'+f]);assert.equal(fs.readFileSync(path.join(ab,f),'utf8').replace(/\r\n/g,'\n'),b.toString('utf8'),f);abHashes[f]=createHash('sha256').update(b).digest('hex');}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(ab,files[3])).href),opts={assetRoot:process.cwd(),publicRoot:path.resolve('public/models'),sidecarRoot:process.cwd()};
const v=read(V),g=read('public'+v.uri),s=read(v.sidecar),design=read(v.design),geo=read(B+'d18-x02-ridge-controller-geometry-receipt.json');
assert(v.candidateOnly&&!v.mountAllowed&&v.defaultSelection===null&&geo.status==='PASS');
const sourceHashes={[V]:sha(V),['public'+v.uri]:sha('public'+v.uri),[v.sidecar]:sha(v.sidecar),[v.design]:sha(v.design)};
assert.equal(sourceHashes['public'+v.uri],v.sha256);assert.equal(sourceHashes[v.sidecar],v.sidecarSha256);assert.equal(sourceHashes[v.design],v.designSha256);
assert.equal(s.assetId,v.assetId);assert.equal(s.source,v.uri);assert.deepEqual(s.surfaces,design.surfaces);assert.deepEqual(s.colliders,design.blockers);
assert.equal(g.asset.version,'2.0');assert.equal(g.buffers.length,1);const buffer=Buffer.from(g.buffers[0].uri.split(',')[1],'base64');assert.equal(buffer.length,g.buffers[0].byteLength);
assert(g.bufferViews.every(x=>x.buffer===0&&(x.byteOffset??0)+x.byteLength<=buffer.length));
const positions=g.meshes.flatMap(m=>m.primitives.map(p=>g.accessors[p.attributes.POSITION]));
const lo=[0,1,2].map(i=>Math.min(...positions.map(a=>a.min[i]))),hi=[0,1,2].map(i=>Math.max(...positions.map(a=>a.max[i])));
const bounds={min:[lo[0],-hi[2],lo[1]],max:[hi[0],-lo[2],hi[1]]};
const def={schemaVersion:1,assetId:v.assetId,owner:'D',revision:v.sha256.slice(0,16),kind:'fixed-static',source:{path:v.uri,licenseId:'Project-authored',sourceRevision:v.sha256.slice(0,16)},visual:{lods:[{level:0,uri:v.uri}],bounds,materialFamily:'alien-industrial'},collision:{uri:v.sidecar,supportRequired:true},anchors:[],dependencies:[]};
const chunkId='d18-x02-ridge-walkway-v1-candidate',domainId='candidate-x02',instanceId='d18-x02-ridge-walkway-v1';
const chunk={schemaVersion:1,chunkId,domainId,bounds:{min:bounds.min.map((x,i)=>x+v.transform.position[i]),max:bounds.max.map((x,i)=>x+v.transform.position[i])},assets:[def],instances:[{instanceId,assetId:v.assetId,domainId,chunkId,transform:v.transform}]};
const compiled=buildCompiledRegistry([chunk],opts),asset=compiled.sharedAssets[v.assetId],lod=asset.visual.lods[0];
assert.equal(compiled.chunks.length,1);assert.equal(compiled.chunks[0].instances.length,1);assert.equal(Object.keys(compiled.sharedAssets).length,1);
assert.equal(lod.sha256,v.sha256);assert.equal(lod.byteLength,fs.statSync('public'+v.uri).size);assert.deepEqual(buildCompiledRegistry([chunk],opts),compiled);
const other={...chunk,chunkId:chunkId+'-conflict',assets:[{...def,revision:'other-revision'}],instances:[{...chunk.instances[0],chunkId:chunkId+'-conflict',instanceId:instanceId+'-other'}]};
assert.throws(()=>buildCompiledRegistry([chunk,other],opts),/conflicting shared asset/);
assert.throws(()=>buildCompiledRegistry([chunk,chunk],opts),/duplicate chunk id/);
const old=read(B+'registry-candidate.json');assert(!old.assetDefinitions[v.assetId]);assert(!old.placements[instanceId]);
console.log('D18_X02_COMPILED '+JSON.stringify({schema:'uw.d18.x02.ridge-compiler.v1',AB,abHashes,sourceHashes,definition:def,chunk,compiledDigest:digest(compiled),sharedAssetDigests:compiled.sharedAssetDigests,sourceGeometryReceiptSha256:sha(B+'d18-x02-ridge-controller-geometry-receipt.json'),oldRegistrySha256:sha(B+'registry-candidate.json'),oldSelectionUnchanged:true,duplicateRejected:true,conflictRejected:true,candidateOnly:true,mountAllowed:false,defaultSelection:null,liveHost:false}));
