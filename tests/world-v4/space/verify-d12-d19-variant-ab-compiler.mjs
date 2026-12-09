/** Actual AB immutable compiler on exclusive D12/D19 variant snapshots.
 * No changes to selected D13, no runtime loader or authority.
 */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='a04409488f9677871e7025a0762c879e7c9d75cb',ab=path.resolve('../window-b'),B='assets-source/world-v4/review-d6-pre/',D='assets-source/world-v4/space/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const files=['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs'],abHashes={};
for(const f of files){const b=execFileSync('git',['show',AB+':'+f]);assert.equal(fs.readFileSync(path.join(ab,f),'utf8').replace(/\r\n/g,'\n'),b.toString('utf8'),f);abHashes[f]=createHash('sha256').update(b).digest('hex');}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(ab,files[3])).href),opts={assetRoot:process.cwd(),publicRoot:path.resolve('public/models'),sidecarRoot:process.cwd()};
const R=read(B+'registry-candidate.json'),a=read(B+'activities-candidate.json'),h=read(D+'d12-facility-hinge-v2/variant.json'),t=read(D+'d19-threshold-v2/variant.json');
assert(h.candidateOnly&&!h.mountAllowed&&t.candidateOnly&&!t.mountAllowed);
const sourceHashes={},checks=[];
function checked(p,h){assert.equal(sha(p),h,p);sourceHashes[p]=h;}
function gltfDef(a,kind,supportRequired){
 checked('public'+a.uri,a.sha256);checked(a.sidecar,a.sidecarSha256);const g=read('public'+a.uri),s=read(a.sidecar);
 assert.equal(s.assetId,a.assetId);assert.equal(s.source,a.uri);
 assert.equal(g.asset.version,'2.0');assert.equal(g.buffers.length,1);assert(g.buffers[0].uri.startsWith('data:application/octet-stream;base64,'));
 const buffer=Buffer.from(g.buffers[0].uri.split(',')[1],'base64');assert.equal(buffer.length,g.buffers[0].byteLength);
 assert(!g.images?.length);assert(g.bufferViews.every(v=>v.buffer===0&&(v.byteOffset??0)+v.byteLength<=buffer.length));
 const access=g.accessors[g.meshes[0].primitives[0].attributes.POSITION],lo=access.min,hi=access.max,bounds={min:[lo[0],-hi[2],lo[1]],max:[hi[0],-lo[2],hi[1]]};
 return {schemaVersion:1,assetId:a.assetId,owner:'D',revision:a.sha256.slice(0,16),kind,source:{path:a.uri,licenseId:'Project-authored',sourceRevision:a.sha256.slice(0,16)},visual:{lods:[{level:0,uri:a.uri}],bounds,materialFamily:'alien-industrial'},collision:{uri:a.sidecar,supportRequired},anchors:[],dependencies:[]};
}
const fixed=gltfDef(h.assets.find(a=>a.key==='fixed-hinge'),'fixed-static',false),moving=gltfDef(h.assets.find(a=>a.key==='moving-hinge'),'dynamic-interactive',false),threshold=gltfDef(t,'fixed-static',true);
const leafBase=R.assetDefinitions['uw.alien.shared-r2.entry-leaf'],leafSide=D+'d12-facility-aperture-v1/entry-leaf.support.json';
checked('public'+leafBase.visual.lods[0].uri,h.leafSourceSha256);checked(leafSide,'269d5abb2fc2ef9758042a14ca468a8fe9acd066eee00dcdfbec0e968581cd87');
const leaf={...leafBase,revision:sha(leafSide).slice(0,16),collision:{uri:leafSide,supportRequired:false}};
const ident=p=>({position:p,rotation:[0,0,0,1],scale:[1,1,1]});
function mkChunk(id,site,defs,placements){
 const instances=placements.map((x,i)=>({instanceId:x.id,assetId:x.asset.assetId,domainId:site,chunkId:id,transform:x.transform}));
 const pts=[];
 for(const x of placements){const {min,max}=x.asset.visual.bounds,t=x.transform,z=t.rotation[2],w=t.rotation[3],c=1-2*z*z,s=2*z*w;assert(t.rotation[0]===0&&t.rotation[1]===0);for(const e of [min[0],max[0]])for(const n of [min[1],max[1]])for(const h of [min[2],max[2]])pts.push([t.position[0]+c*e-s*n,t.position[1]+s*e+c*n,t.position[2]+h]);pts.push(t.position);}
 return {schemaVersion:1,chunkId:id,domainId:site,bounds:{min:[0,1,2].map(i=>Math.min(...pts.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...pts.map(p=>p[i])))},assets:defs,instances};
}
const kit=read(B+'d19-kit-candidate-x01.json').rows.find(x=>x.role==='expedition'),thrChunk=mkChunk('d19-x01-threshold-v2-candidate','candidate-x01',[threshold],[{id:'d19-x01-expedition:threshold-v2',asset:threshold,transform:ident(kit.gearPlacementENH)}]);
const snapshots={};
for(const mode of ['closed','open']){
 const chunks=[];
 for(const d of a.candidateLandings){
  const site=d.candidateDomain,n=site.slice(-3),r=read(B+'d12-'+n+'-facility-hinge-v2-controller-receipt.json');
  const id=d.package+':'+r.aperture,p=R.placements[id];assert.deepEqual(r.basePose,p.compiledTransform);assert.equal(p.assetId,leaf.assetId);
  const pose=mode==='closed'?r.closedPose:r.openPose;
  const chunk=mkChunk('d12-'+n+'-hinge-v2-candidate',site,[leaf,fixed,moving],[{id,asset:leaf,transform:pose},{id:id+':fixed-hinge',asset:fixed,transform:r.basePose},{id:id+':moving-hinge',asset:moving,transform:pose}]);
  assert.deepEqual(chunk.instances[0].transform,chunk.instances[2].transform);chunks.push(chunk);
 }
 chunks.push(thrChunk);
 const compiled=buildCompiledRegistry(chunks,opts);
 assert.equal(compiled.chunks.length,7);assert.equal(compiled.chunks.flatMap(c=>c.instances).length,19);assert.equal(Object.keys(compiled.sharedAssets).length,4);
 assert.deepEqual(buildCompiledRegistry([...chunks].reverse(),opts),compiled);
 for(const d of [leaf,fixed,moving,threshold]){
  const l=compiled.sharedAssets[d.assetId].visual.lods[0];assert.equal(l.sha256,sha('public'+l.uri));assert.equal(l.byteLength,fs.statSync('public'+l.uri).size);
 }
 // Old and revised same-ID leaf must never be mixed. Distinct chunk &
 // instance IDs remove duplicate-ID confounders; only resource revision
 // identity differs, so the real compiler must reject the conflict.
 const old=mkChunk('old-leaf-conflict-probe','candidate-x01',[leafBase],[{id:'old-leaf-conflict-probe',asset:leafBase,transform:ident([382,321.2,22])}]);
 assert.throws(()=>buildCompiledRegistry([...chunks,old],opts),/conflicting shared asset/);checks.push(mode+':old-revision-rejected');
 assert.throws(()=>buildCompiledRegistry([...chunks,chunks[0]],opts),/duplicate chunk id/);checks.push(mode+':duplicate-chunk-rejected');
 snapshots[mode]={digest:digest(compiled),sharedAssetDigests:compiled.sharedAssetDigests,chunks:compiled.chunks.map(c=>({chunkId:c.chunkId,domainId:c.domainId,assetIds:c.assetIds,instances:c.instances}))};
}
assert.deepEqual(snapshots.closed.sharedAssetDigests,snapshots.open.sharedAssetDigests);
assert.notEqual(snapshots.closed.digest,snapshots.open.digest);
console.log('D12_D19_COMPILED '+JSON.stringify({schema:'uw.d12-d19.variant-ab-compiler.v1',AB,abHashes,sourceHashes,definitions:[leaf,fixed,moving,threshold],snapshotChunks:7,snapshotPlacements:19,uniqueAssets:4,checks,snapshots,exclusiveAlternatives:true,defaultSelection:null,candidateOnly:true,mountAllowed:false,liveHost:false,scope:'actual AB compiler; embedded glTF buffers verified; no renderer, host, or full selection admission'}));
