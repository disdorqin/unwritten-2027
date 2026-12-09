/** Publish a distinct candidate for the exact verified P01 HLOD parents.
 * Reuse frozen offline assets, independently decode every buffer view again.
 * No collision, geometry, material or accepted-pin mutation. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {MeshoptDecoder} from 'meshoptimizer';
await MeshoptDecoder.ready;
const dir='public/models/world-v4/underground/runtime/',rawPath=dir+'c-p01-closed.hlod-verified.json';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const rawBytes=fs.readFileSync(rawPath);assert.equal(sha(rawBytes),'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e');
const raw=read(rawPath),catalog=read('assets-source/world-v4/underground/hlod/meshopt-catalog.json');
function parse(b){assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
const groups=[];let views=0,decodedBytes=0;
for(const g of raw.groups){
 const row=catalog.rows.find(r=>r.sourceUri===g.uri);assert(row&&row.sourceSha256===g.sha256&&row.rawBytes===g.bytes&&row.exactDecoded&&row.bytes<g.bytes);
 const before=fs.readFileSync('public'+g.uri),after=fs.readFileSync('public'+row.uri);
 assert.equal(sha(before),g.sha256);assert.equal(sha(after),row.sha256);assert.equal(after.length,row.bytes);
 const [a,ab]=parse(before),[b,bb]=parse(after);
 assert.ok(b.extensionsRequired.includes('EXT_meshopt_compression'));assert.equal(a.bufferViews.length,b.bufferViews.length);
 for(let i=0;i<a.bufferViews.length;i++){
  const av=a.bufferViews[i],bv=b.bufferViews[i],ext=bv.extensions.EXT_meshopt_compression;
  assert.equal(bv.byteLength,av.byteLength);
  const output=new Uint8Array(bv.byteLength);
  MeshoptDecoder.decodeGltfBuffer(output,ext.count,ext.byteStride,bb.subarray(ext.byteOffset,ext.byteOffset+ext.byteLength),ext.mode,ext.filter);
  assert.ok(Buffer.from(output).equals(ab.subarray(av.byteOffset??0,(av.byteOffset??0)+av.byteLength)));
  const copy=structuredClone(bv);copy.buffer=0;delete copy.extensions.EXT_meshopt_compression;if(!Object.keys(copy.extensions).length)delete copy.extensions;
  assert.deepEqual(copy,av);views++;decodedBytes+=output.byteLength;
 }
 const strip=j=>{const x=structuredClone(j);delete x.buffers;delete x.bufferViews;for(const k of ['extensionsUsed','extensionsRequired']){if(x[k]){x[k]=x[k].filter(e=>e!=='EXT_meshopt_compression');if(!x[k].length)delete x[k]}}return x};
 assert.deepEqual(strip(a),strip(b),'compressed metadata changed');
 groups.push({...g,uri:row.uri,sha256:row.sha256,bytes:row.bytes,encoding:'EXT_meshopt_compression',uncompressed:{uri:g.uri,sha256:g.sha256,bytes:g.bytes}});
}
const manifest={...raw,groups,uncompressedCompanionSha256:sha(rawBytes),decoder:{name:'meshoptimizer',version:'0.22.0',license:'MIT'},decodedBufferViews:views,decodedBytes};
const out=JSON.stringify(manifest)+'\n';fs.writeFileSync(dir+'c-p01-closed.hlod-meshopt.json',out);
console.log(JSON.stringify({sha256:sha(out),bytes:Buffer.byteLength(out),groups:groups.length,rawBytes:raw.groups.reduce((n,g)=>n+g.bytes,0),compressedBytes:groups.reduce((n,g)=>n+g.bytes,0),views,decodedBytes}));
