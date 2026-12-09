import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {test} from 'node:test';import {MeshoptDecoder} from 'meshoptimizer';
await MeshoptDecoder.ready;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),pub=path.join(root,'public'),src=path.join(root,'assets-source/world-v4/underground/hlod');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const file=u=>path.join(pub,u.replace(/^\//,''));
function parse(b){assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
const h=read(path.join(src,'catalog.json')),c=read(path.join(src,'meshopt-catalog.json'));
test('exact HLOD static geometry/material merge and protected dynamics',()=>{
 assert.ok(h.groups.length>=40);assert.ok(h.stats.after<h.stats.before*.3);
 for(const r of h.groups){
  assert.equal(r.candidateOnly,true);assert.ok(r.primitivesAfter<=r.primitivesBefore);
  const data=fs.readFileSync(file(r.uri));assert.equal(sha(data),r.sha256);
  const [j]=parse(data);assert.equal(j.meshes[0].primitives.length,r.primitivesAfter);
  const tris=j.meshes[0].primitives.reduce((n,p)=>n+j.accessors[p.indices].count/3,0);assert.equal(tris,r.triangles);
  const m=read(path.join(pub,'models/world-v4/underground/native-fusion',r.scene,r.scene+'.chunk.json'));
  for(const id of r.replaces){
   const inst=m.instances.find(x=>x.instanceId===id);assert.ok(inst);
   const a=m.assets.find(x=>x.assetId===inst.assetId);assert.ok(['fixed-static','repeated-static'].includes(a.kind));
   assert.ok(!/door|gate|water|lava|cage|ferry|locked-core/.test(r.region));
  }
  for(const im of j.images??[])assert.ok(fs.statSync(path.resolve(path.dirname(file(r.uri)),im.uri)).isFile());
 }
});
test('native LOD candidates preserve vertex buffers and pass independent surface sampling',()=>{
 const dir=path.join(root,'assets-source/world-v4/underground/native-vki');
 const catalog=read(path.join(dir,'lod-candidates.json')),audit=read(path.join(dir,'lod-audit.json'));
 assert.equal(catalog.rows.length,39);assert.equal(audit.selected,7);
 for(const r of catalog.rows){
  if(!r.uri)continue;
  const a=fs.readFileSync(file(r.sourceUri)),b=fs.readFileSync(file(r.uri));
  assert.equal(sha(a),r.sourceSha256);assert.equal(sha(b),r.sha256);
  const [orig,raw]=parse(a),[j,data]=parse(b);
  assert.ok(data.subarray(0,raw.length).equals(raw));
  assert.equal(j.meshes.reduce((n,m)=>n+m.primitives.reduce((x,p)=>x+j.accessors[p.indices].count/3,0),0),r.lodTriangles);
  assert.ok(r.sourceTriangles>r.lodTriangles&&r.reportedAbsoluteErrorMeters<=.025001);
  assert.ok(fs.statSync(file(r.collisionUri)).isFile());
  const s=audit.rows.find(x=>x.assetId===r.assetId);
  assert.ok(s.selectedForReview&&s.sourceToLod.maximumMeters<=.035&&s.lodToSource.maximumMeters<=.035);
 }
});
test('all EXT_meshopt buffers independently decode byte for byte',()=>{
 assert.equal(c.rows.length,h.groups.length);assert.ok(c.stats.compressedBytes<c.stats.rawBytes*.5);
 for(const r of c.rows){
  const a=fs.readFileSync(file(r.sourceUri)),b=fs.readFileSync(file(r.uri));assert.equal(sha(a),r.sourceSha256);assert.equal(sha(b),r.sha256);
  const [orig,raw]=parse(a),[j,data]=parse(b);
  assert.ok(j.extensionsRequired.includes('EXT_meshopt_compression'));
  for(let i=0;i<j.bufferViews.length;i++){
   const v=j.bufferViews[i],e=v.extensions.EXT_meshopt_compression,o=orig.bufferViews[i];
   const out=new Uint8Array(v.byteLength);MeshoptDecoder.decodeGltfBuffer(out,e.count,e.byteStride,data.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);
   assert.ok(Buffer.from(out).equals(raw.subarray(o.byteOffset??0,(o.byteOffset??0)+o.byteLength)));
  }
 }
});
