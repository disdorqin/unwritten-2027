import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadCandidateRegistry,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry.ts';
const base='/models/world-v4/underground/runtime/';
const digest=b=>createHash('sha256').update(b).digest('hex');
const get=async uri=>{const b=await readFile('public'+uri.split('?')[0]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
for(const [id,envelopeSha256,dependencySha256,count] of [
 ['c-p01-closed','5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce','0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8',76],
 ['c-full-closed-r2','9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8','6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91',899],
])test(id+' exact dependency index independently matches every real GLB/PNG pin',async()=>{
 const {envelope}=await loadCandidateRegistry({envelopeUri:base+id+'.envelope.json',envelopeSha256,selectionId:id},{fetchBytes:get});
 const pin={uri:base+id+'.visual-dependencies.json',sha256:dependencySha256};
 const index=await loadCandidateVisualDependencies(pin,envelope,{fetchBytes:get});
 assert.equal(index.size,count);
 const images=new Set();
 for(const [uri,pins] of index){
  const primary=pins[0],b=Buffer.from(await get(uri));
  assert.equal(primary.uri,uri);assert.equal(primary.bytes,b.length);assert.equal(primary.sha256,digest(b));
  const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  assert.ok(!(doc.buffers??[]).some(b=>b.uri),'external buffer');
  const actual=new Set((doc.images??[]).filter(i=>i.uri&&!i.uri.startsWith('data:')).map(i=>{
   const u=new URL(i.uri,'https://local.invalid'+uri);assert.equal(u.origin,'https://local.invalid');assert.equal(u.search+u.hash,'');return u.pathname;
  }));
  assert.deepEqual(new Set(pins.slice(1).map(p=>p.uri)),actual);
  for(const p of pins.slice(1))if(!images.has(p.uri)){
   images.add(p.uri);const png=Buffer.from(await get(p.uri));assert.equal(png.length,p.bytes);assert.equal(digest(png),p.sha256);
  }
 }
 assert.equal(images.size,envelope.resources.filter(p=>p.kind==='V'&&p.uri.endsWith('.png')).length);
 await assert.rejects(loadCandidateVisualDependencies({...pin,sha256:'0'.repeat(64)},envelope,{fetchBytes:get}),/hash mismatch/);
 await assert.rejects(loadCandidateVisualDependencies(pin,{...envelope,registrySha256:'0'.repeat(64)},{fetchBytes:get}),/selection mismatch/);
});
