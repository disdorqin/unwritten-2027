import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {test} from 'node:test';import {MeshoptDecoder} from 'meshoptimizer';
await MeshoptDecoder.ready;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),pub=path.join(root,'public'),src=path.join(root,'assets-source/world-v4/underground'),scale=path.join(src,'scale-r2');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const file=u=>{const p=path.resolve(pub,u.replace(/^\//,''));assert.ok(p.startsWith(pub+path.sep));return p};
const groups=['mine-r3-reviewed','river-r3','city-r3','palace-r3'];
const expected=[23,11,34,15],seams=[20,16,24,18];
function parse(b){assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
const hashed=new Map();
function hashFile(p){if(!hashed.has(p))hashed.set(p,sha(fs.readFileSync(p)));return hashed.get(p)}
for(let g=0;g<groups.length;g++)test('R3 selected '+groups[g]+' complete asset refs, composed physical edges and V/S/P/N sets',()=>{
 const d=path.join(scale,groups[g]),m=read(path.join(d,'assembly.json')),r=read(path.join(d,'review-index.json'));
 assert.equal(m.candidateOnly,true);assert.equal(m.authority,'unbound');assert.equal(r.records.length,expected[g]);assert.equal(r.reachableChunks,expected[g]);assert.equal(m.chunks.length,expected[g]);
 const chunks=new Map(m.chunks.map(c=>[c.chunkId,c])),records=new Map(r.records.map(c=>[c.chunkId,c])),resources=new Map(r.resources.map(a=>[a.uri,a]));
 assert.equal(records.size,expected[g]);assert.equal(resources.size,r.resources.length);
 for(const q of resources.values()){assert.equal(fs.statSync(file(q.uri)).size,q.bytes);assert.equal(hashFile(file(q.uri)),q.sha256)}
 const adj=new Map([...chunks.keys()].map(k=>[k,new Set()]));
 const actual=r.edges.filter(e=>e.kind==='actual-tested-seam');assert.equal(actual.length,seams[g]);
 for(const e of r.edges){
  assert.ok(chunks.has(e.a)&&chunks.has(e.b));adj.get(e.a).add(e.b);adj.get(e.b).add(e.a);
  if(e.kind==='actual-tested-seam'){
   assert.ok(Math.max(...e.localRouteGap)<=.075);assert.equal(e.verifiedCapsuleRadius,.27);assert.equal(e.verifiedHeight,1.8);assert.ok(e.rays>0);
   if(e.extendedPhysicalProof){assert.equal(e.extendedPhysicalProof.failed,0);assert.ok(e.nominalWidth<=1.5)}
  }else assert.ok(fs.statSync(path.join(src,e.receipt)).isFile());
 }
 const visited=new Set(),pending=[r.entry];while(pending.length){const k=pending.pop();if(visited.has(k))continue;visited.add(k);pending.push(...adj.get(k))}
 assert.equal(visited.size,chunks.size);
 for(const q of records.values()){
  assert.ok(chunks.has(q.chunkId));assert.equal(q.N.authority,'unbound');assert.ok(q.P.routes.every(p=>p.id!=='inside-inspection-only'));
  assert.ok(q.V.length&&q.S.length);assert.ok([...q.V,...q.S].every(u=>resources.has(u)));
  if(!q.canonicalPlacementSupport)assert.equal(q.chunkId,'uw.c.connected.annex');
 }
 for(const w of Object.values(r.worksets)){
  const rows=w.chunks.map(k=>records.get(k));assert.ok(rows.every(Boolean));
  for(const kind of ['V','S']){const files=new Set(rows.flatMap(x=>x[kind]));assert.equal(w[kind+'Files'],files.size);assert.equal(w[kind+'Bytes'],[...files].reduce((n,k)=>n+resources.get(k).bytes,0))}
 }
 assert.ok(r.worksets.current.chunks.every(k=>r.worksets.predicted.chunks.includes(k)));
 assert.equal(r.worksets.total.chunks.length,expected[g]);assert.ok(r.worksets.predicted.chunks.length<expected[g]);
 for(const p of r.previewReceipts){const f=path.join(src,p),meta=read(f),png=fs.readFileSync(f.replace(/\.json$/,'.png'));assert.equal(sha(png),meta.sha256);assert.equal(png.readUInt32BE(16),800);assert.equal(png.readUInt32BE(20),480);assert.ok(meta.actualImportedMeshes>0&&meta.previewOnlyFill)}
 if(g===2){assert.equal(actual.filter(x=>x.extendedPhysicalProof).length,12);assert.equal(r.externalDonor.assets.length,15);assert.equal(r.externalDonor.homes,2);assert.deepEqual(r.oversizeChunks,['uw.c.connected.city']);assert.equal(m.actualMixedBuildingCandidates,23)}
 else{assert.equal(r.externalDonor,null);assert.deepEqual(r.oversizeChunks,[])}
 assert.ok(r.dynamicCandidates.every(x=>x.authority==='unbound'));
});
test('R3 incremental structural batches and real meshopt decoded buffers',()=>{
 const dir=path.join(scale,'optimization'),h=read(path.join(dir,'catalog.json')),c=read(path.join(dir,'meshopt-catalog.json'));
 assert.equal(h.groups.length,131);assert.equal(h.stats.before,2265);assert.equal(h.stats.after,431);assert.equal(h.stats.triangles,263164);
 for(const g of groups){const x=read(path.join(dir,g+'.json'));assert.equal(x.cacheMisses,0);assert.equal(x.cacheHits,x.groups.length)}
 assert.equal(c.rows.length,131);assert.equal(c.stats.bufferViews,2438);
 for(const r of h.groups){
  assert.ok(r.region.startsWith('wall-')||['pillars','ceiling','floor','bank-revetment','dry-bridges'].includes(r.region));
  const m=read(path.join(pub,'models/world-v4/underground/native-fusion',r.scene,r.scene+'.chunk.json'));
  for(const id of r.replaces){const i=m.instances.find(x=>x.instanceId===id),a=m.assets.find(x=>x.assetId===i?.assetId);assert.ok(a&&['fixed-static','repeated-static'].includes(a.kind));assert.ok(a.assetId.includes('.shell.')||/rock|pillar/i.test(a.assetId))}
  const b=fs.readFileSync(file(r.uri)),[j]=parse(b);assert.equal(sha(b),r.sha256);assert.equal(j.meshes[0].primitives.length,r.primitivesAfter);assert.equal(j.meshes[0].primitives.reduce((n,p)=>n+j.accessors[p.indices].count/3,0),r.triangles);
  for(const i of j.images??[])assert.ok(fs.statSync(path.resolve(path.dirname(file(r.uri)),i.uri)).isFile());
 }
 for(const r of c.rows){
  const a=fs.readFileSync(file(r.sourceUri)),b=fs.readFileSync(file(r.uri));assert.equal(sha(a),r.sourceSha256);assert.equal(sha(b),r.sha256);
  const [orig,raw]=parse(a),[j,data]=parse(b);assert.ok(j.extensionsRequired.includes('EXT_meshopt_compression'));
  for(let i=0;i<j.bufferViews.length;i++){const v=j.bufferViews[i],e=v.extensions.EXT_meshopt_compression,o=orig.bufferViews[i];const out=new Uint8Array(v.byteLength);MeshoptDecoder.decodeGltfBuffer(out,e.count,e.byteStride,data.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);assert.ok(Buffer.from(out).equals(raw.subarray(o.byteOffset??0,(o.byteOffset??0)+o.byteLength)))}
 }
});
