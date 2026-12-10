import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';import {test} from 'node:test';import {MeshoptDecoder} from 'meshoptimizer';
import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
await MeshoptDecoder.ready;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),src=path.join(root,'assets-source/world-v4/underground'),pub=path.join(root,'public');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),f=u=>path.join(pub,u.replace(/^\//,''));
const d=read(path.join(src,'r5/delivery-index.json'));
function check(p,x){
 const raw=fs.readFileSync(p);
 const bytes=path.extname(p)==='.json'?exactPinnedJson(raw,x.sha256,x.bytes):raw;
 assert.equal(bytes.length,x.bytes,p);assert.equal(sha(bytes),x.sha256,p);
}
function proof(x){const p=path.join(root,x.path);check(p,x);return p}
function parse(b){assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
test('R4/R5 one closed selection, no authority, no duplicate assets or chunk IDs',()=>{
 assert.equal(d.mountAllowed,false);assert.equal(d.authority,'unbound');assert.equal(d.uniqueSelectedChunks,94);
 assert.deepEqual(d.groups.map(x=>x.chunks),[26,14,36,18]);assert.equal(d.records.length,94);
 assert.equal(new Set(d.records.map(x=>x.chunkId)).size,94);assert.equal(new Set(d.resources.map(x=>x.uri)).size,d.resources.length);
 assert.equal(d.crossRegionBroadPhase.testedChunkPairs,3172);assert.deepEqual(d.crossRegionBroadPhase.positiveAreaAndHeightConflicts,[]);
 for(const r of d.resources){check(f(r.uri),r)}
 assert.ok(d.dynamicCandidates.every(x=>x.authority==='unbound'));
});
for(const g of d.groups)test(g.group+' selected graph and protected side approach',()=>{
 const m=read(proof(g.assembly)),r=read(proof(g.index)),a=read(proof(g.legacyAdapter));
 assert.equal(m.authority,'unbound');assert.equal(a.authority,'unbound');assert.equal(m.chunks.length,g.chunks);assert.equal(r.reachableChunks,g.chunks);assert.deepEqual(r.oversizeChunks,[]);
 const ids=new Set(m.chunks.map(c=>c.chunkId)),adj=new Map([...ids].map(k=>[k,new Set()]));
 for(const e of r.edges){assert.ok(ids.has(e.a)&&ids.has(e.b));adj.get(e.a).add(e.b);adj.get(e.b).add(e.a);if(e.kind.startsWith('r5-recast')){assert.equal(e.failed,0);assert.ok(e.rays>0)}}
 const visited=new Set(),q=[r.entry];while(q.length){const k=q.pop();if(visited.has(k))continue;visited.add(k);q.push(...adj.get(k))}assert.equal(visited.size,ids.size);
 assert.ok(m.placements.some(p=>p.chunkId===a.replacement.chunkId&&p.pack===a.replacement.oldPack));assert.ok(!m.placements.some(p=>p.pack===a.replacement.newPack));
 assert.equal(a.oldSideSourceSamples.length,12);assert.ok(a.oldSideSourceSamples.every(p=>p.accepted));assert.equal(a.closedOriginalRays,9);assert.equal(a.openTrialRayAudit.failed,0);
 assert.ok(a.registryCandidate.withinUnsignedCm65535);const o=a.registryCandidate.existing.origin;assert.equal(a.registryCandidate.requiresCheckpointReencode,a.registryCandidate.candidateOrigin.some((v,i)=>v!==[o.east,o.north,o.height][i]));
 assert.deepEqual(a.placementScreen.at(-1).conflicts,[]);
 proof(g.oldClosedWall);proof(g.cutWallInspection);
 for(const p of g.conditionalAlternativePacks){const man=read(proof(p.manifest));proof(p.support);proof(p.recipe);assert.ok(!m.placements.some(x=>x.pack===p.pack));for(const asset of man.assets){for(const lod of asset.visual.lods)assert.ok(fs.statSync(f(lod.uri)).size>0);assert.ok(fs.statSync(f(asset.collision.uri)).size>0)}}
});
test('original analytic slopes and pinned donor house support are independent',()=>{
 assert.equal(d.analyticRampAlternatives.reduce((s,x)=>s+x.chunks,0),15);
 assert.equal(d.analyticRampAlternatives.reduce((s,x)=>s+x.audit.floorRays+x.audit.headroomRays,0),6108);
 for(const x of d.analyticRampAlternatives){proof(x.assembly);assert.equal(x.audit.failed,0);assert.ok(x.audit.maxFloorDeviationMeters<.000001);assert.ok(x.audit.minimumHeadroomMeters>3.29);x.support.forEach(proof)}
 const donor=read(proof(d.donorAdapter));assert.equal(donor.donorCommit,'347130b692850a2eddbf96604f6b12193d0b8faf');assert.equal(donor.homes.reduce((s,h)=>s+h.stairRays,0),216);d.donorSupport.forEach(proof);
 const rail=read(proof(d.railGraph));assert.equal(rail.connectedTiles,583);assert.equal(rail.duplicateTiles,0);assert.equal(rail.unmatchedPorts,0);
 proof(d.legacySurvey);proof(d.legacySideSurvey);
});
test('matched camera previews and UV2 bakes only on matching source',()=>{
 assert.equal(d.previews.length,10);assert.equal(d.bakes.length,4);
 for(const x of d.previews){const p=proof(x),r=read(p);assert.deepEqual(r.before.cameraEyeLocal,r.after.cameraEyeLocal);assert.deepEqual(r.before.cameraTargetLocal,r.after.cameraTargetLocal);assert.equal(sha(fs.readFileSync(path.join(path.dirname(p),'comparison.png'))),r.comparisonSha256);for(const [phase,key] of [['r4','before'],['r5','after']])assert.equal(sha(fs.readFileSync(path.join(path.dirname(p),phase+'.png'))),r[key].sha256)}
 for(const x of d.bakes){const r=read(proof(x.receipt)),[j]=parse(fs.readFileSync(proof(x.uv2)));proof(x.texture);assert.equal(r.texCoord,1);assert.ok(j.meshes.every(m=>m.primitives.every(p=>p.attributes.TEXCOORD_1!==undefined)))}
});
test('new selected HLOD and exact independent Meshopt decode',()=>{
 const [h,old,c]=d.optimization.map(x=>read(proof(x)));assert.equal(h.groups.length,46);assert.equal(h.cacheHits,46);assert.equal(h.cacheMisses,0);assert.equal(old.groups.length,100);
 assert.equal(c.stats.bufferViews,847);assert.equal(c.rows.length,46);
 const selected=new Set(d.records.map(x=>x.pack));
 for(const r of [...h.groups,...old.groups]){assert.ok(selected.has(r.scene));assert.equal(sha(fs.readFileSync(f(r.uri))),r.sha256)}
 for(const r of c.rows){const a=fs.readFileSync(f(r.sourceUri)),b=fs.readFileSync(f(r.uri));assert.equal(sha(a),r.sourceSha256);assert.equal(sha(b),r.sha256);const [orig,raw]=parse(a),[j,data]=parse(b);for(let i=0;i<j.bufferViews.length;i++){const v=j.bufferViews[i],e=v.extensions.EXT_meshopt_compression,o=orig.bufferViews[i];const out=new Uint8Array(v.byteLength);MeshoptDecoder.decodeGltfBuffer(out,e.count,e.byteStride,data.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);assert.ok(Buffer.from(out).equals(raw.subarray(o.byteOffset??0,(o.byteOffset??0)+o.byteLength)))}}
});
