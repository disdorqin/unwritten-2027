import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadQ1RearArt} from '../../src/client/engine/world/rear-art-intake';

test('four rear sectors retain their ordered near/far identity under bounded concurrent intake',async()=>{
 const uris:string[]=[];let inflight=0,peak=0;
 const {registry,variants}=await loadQ1RearArt({fetchBytes:async uri=>{
  uris.push(uri.split('?')[0]!);peak=Math.max(peak,++inflight);
  try{return Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer}finally{--inflight}
 }});
 assert.equal(peak,2);assert.equal(uris.length,16);
 for(const [i,sector] of ['south','west','east','central'].entries())
  assert.deepEqual(uris.slice(i*4,i*4+2).map(u=>u.split('/').pop()),[sector+'.envelope.json',sector+'.far.envelope.json']);
 assert.equal(new Set(registry.chunks.map(c=>c.chunkId)).size,registry.chunks.length);
 assert.ok(variants.size>0);
 for(const c of registry.chunks){const v=variants.get(c.chunkId)!;assert.equal(c.domainId,'summit');assert.ok(v.near.length+v.far.length>0)}
});
