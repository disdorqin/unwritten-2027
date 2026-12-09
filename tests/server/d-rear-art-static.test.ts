import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRearArtStatic} from '../../src/server/rear-art-static';
import {loadQ1RearArt} from '../../src/client/engine/world/rear-art-intake';

test('fixed four-sector rear art reads canonical HTTP bytes and exact exclusive selection',async()=>{
 const h=createRearArtStatic('public/models');
 assert.equal(h.size,60);
 const seen=new Set<string>();
 const r=await loadQ1RearArt({fetchBytes:async uri=>{
  const path=new URL(uri,'http://127.0.0.1').pathname,entry=h.read(path);
  assert(entry,path);seen.add(path);return Uint8Array.from(entry.bytes).buffer;
 }});
 assert.equal(r.registry.chunks.length,1079);assert.equal(r.variants.size,1079);
 assert.equal(r.visualDependencies.size,33);
 for(const c of r.registry.chunks)assert.equal(c.domainId,'summit');
 for(const [uri,pins] of r.visualDependencies)for(const p of pins){
  const entry=h.read(uri);assert(entry);assert.equal(entry.bytes.length,p.bytes);assert.equal(entry.etag,'"'+p.sha256+'"');seen.add(uri);
 }
 for(const a of Object.values(r.registry.sharedAssets!)){
  const entry=h.read(a.collision.uri);assert(entry);assert.equal(a.collision.supportRequired,false);seen.add(a.collision.uri);
 }
 assert.equal(seen.size,h.size);
 assert.equal(h.read('/models/world-v4/legacy/q1/rear-art/unreviewed.glb'),undefined);
 assert.equal(h.read('/models/world-v4/legacy/q1/rear-art/../private.json'),undefined);
 console.log('D_REAR_ART_HTTP '+JSON.stringify({allowed:h.size,chunks:r.registry.chunks.length,exactPins:seen.size,visualOnly:true}));
});
