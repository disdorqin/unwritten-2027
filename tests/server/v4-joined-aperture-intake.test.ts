import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createCJoinedPinnedJson} from '../../src/server/c-joined-pinned-json.mjs';
import {loadJoinedUndergroundSelection} from '../../src/client/engine/world/joined-underground-selection';
import {SupportIndex} from '../../src/client/engine/physics/support';
const groups=['mine','river','city','palace'] as const;
test('isolated host canonical pins reproduce every joined composition and actual resource digest',async()=>{
 const pins=createCJoinedPinnedJson('public/models');
 assert.equal(pins.size,907);
 const get=async(uri:string,signal?:AbortSignal)=>{
  signal?.throwIfAborted();const path=uri.split('?')[0]!;
  return new Uint8Array(pins.get(path)??readFileSync('public'+path)).buffer;
 };
 const full=await loadJoinedUndergroundSelection(groups,{fetchBytes:get});
 assert.deepEqual(full.counts,{chunks:94,instances:3584,assets:848,resources:1835});
 for(let mask=0;mask<16;mask++){
  const wanted=groups.filter((_,i)=>mask&(1<<i));
  const selected=await loadJoinedUndergroundSelection(wanted,{fetchBytes:get});
  assert.deepEqual(selected.selection,wanted);
  assert.equal(selected.authority,'none');assert.equal(selected.entryAllowed,false);
  assert.equal(new Set(selected.registry.chunks.map(c=>c.chunkId)).size,94);
  const index=new SupportIndex();
  const releases=selected.oldSources.map(s=>s.lease(index));
  try {
   assert.equal(index.diagnostics.analyticSurfaces,2*wanted.length);
   for(const s of selected.oldSources){
    const [east,north,height]=s.oldSafeFoot;
    assert.ok(index.query({east,north,heightH:height+.02,maxDrop:.04,domainId:s.domainId}));
    assert.equal(index.query({east,north,heightH:height+.02,maxDrop:.04,domainId:'west'}),null);
   }
  }finally{for(const release of releases.reverse())release();}
  assert.equal(index.diagnostics.analyticSurfaces,0);
 }
 for(const p of full.resources){
  const b=Buffer.from(await get(p.uri));assert.equal(b.length,p.bytes,p.uri);
  assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256,p.uri);
 }
 await assert.rejects(loadJoinedUndergroundSelection(groups,{fetchBytes:async(uri,signal)=>{
  const bytes=await get(uri,signal);
  if(uri.includes('original-city-aperture-r2/support.json'))new Uint8Array(bytes)[0]^=1;
  return bytes;
 }}),/hash mismatch/);
 console.log('D_JOINED_PINNED_INTAKE',JSON.stringify({jsonPins:pins.size,compositions:16,...full.counts,authority:'none',entryAllowed:false}));
});
