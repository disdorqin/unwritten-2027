import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadJoinedUndergroundSelection,type UndergroundApertureGroup} from '../../src/client/engine/world/joined-underground-selection';
import {SupportIndex} from '../../src/client/engine/physics/support';
const get=async(uri:string,signal?:AbortSignal)=>{signal?.throwIfAborted();return new Uint8Array(readFileSync('public'+uri.split('?')[0])).buffer};
const groups=['mine','river','city','palace'] as const;
test('all 16 explicit underground owner compositions preserve 94 unique chunks and exact resource closures',async()=>{
 const base=await loadJoinedUndergroundSelection([],{fetchBytes:get});
 const all=await loadJoinedUndergroundSelection(groups,{fetchBytes:get});
 assert.deepEqual(all.counts,{chunks:94,instances:3584,assets:848,resources:1835});
 const owners=new Map(all.oldSources.map(s=>[s.group,s.ownerChunk]));
 for(let mask=0;mask<16;mask++){
  const selected=groups.filter((_,i)=>mask&(1<<i)),result=await loadJoinedUndergroundSelection([...selected].reverse(),{fetchBytes:get});
  assert.deepEqual(result.selection,selected);assert.equal(result.registry.chunks.length,94);
  assert.equal(new Set(result.registry.chunks.map(c=>c.chunkId)).size,94);
  const changed=result.registry.chunks.filter((c,i)=>JSON.stringify(c)!==JSON.stringify(base.registry.chunks[i])).map(c=>c.chunkId);
  assert.deepEqual(new Set(changed),new Set(selected.map(g=>owners.get(g))));
  assert.equal(result.oldSources.length,selected.length);assert.equal(result.authority,'none');assert.equal(result.entryAllowed,false);
  const used=new Set(result.registry.chunks.flatMap(c=>c.assetIds??[]));assert.equal(used.size,Object.keys(result.registry.sharedAssets!).length);
  const byUri=new Map(result.resources.map(p=>[p.uri,p]));assert.equal(byUri.size,result.counts.resources);
  for(const [uri,pins] of result.visualDependencies){assert.ok(pins.some(p=>p.uri===uri));for(const p of pins)assert.equal(byUri.get(p.uri)?.sha256,p.sha256)}
  const index=new SupportIndex(),releases=result.oldSources.map(s=>s.lease(index));assert.equal(index.diagnostics.analyticSurfaces,2*selected.length);
  for(const s of result.oldSources){const [east,north,height]=s.oldSafeFoot;assert.ok(index.query({east,north,heightH:height+.02,maxDrop:.04,domainId:s.domainId}));assert.equal(index.query({east,north,heightH:height+.02,maxDrop:.04,domainId:'west'}),null)}
  for(const release of releases.reverse())release();assert.equal(index.diagnostics.analyticSurfaces,0);
 }
 for(const p of all.resources){const b=Buffer.from(await get(p.uri));assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256)}
});
test('joined selection rejects duplicate group, bad old S pin and cancelled fetch',async()=>{
 await assert.rejects(loadJoinedUndergroundSelection(['city','city'],{fetchBytes:get}),/invalid joined/);
 const invalid=['crystal'] as unknown as UndergroundApertureGroup[];
 await assert.rejects(loadJoinedUndergroundSelection(invalid,{fetchBytes:get}),/invalid joined/);
 await assert.rejects(loadJoinedUndergroundSelection(['city'],{fetchBytes:async(uri,s)=>{const b=await get(uri,s);if(uri.includes('original-city-aperture-r2/support.json'))new Uint8Array(b)[0]^=1;return b}}),/hash mismatch/);
 const c=new AbortController();c.abort();await assert.rejects(loadJoinedUndergroundSelection(groups,{signal:c.signal,fetchBytes:get}),{name:'AbortError'});
});
