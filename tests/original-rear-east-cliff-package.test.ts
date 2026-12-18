import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import pin from '../src/shared/world-v4/original-rear-east-cliff-pins.json' with {type:'json'};
import {loadOriginalRearEastCliff,nearOriginalRearEastCliff} from '../src/client/engine/world/original-rear-entry';
import {parseCollisionSidecar,toSupportColliders} from '../src/client/engine/physics/collision-sidecar';

test('the old E08 mount is the exact V/S pair and never grants a summit entry',async()=>{
 const bytes=await Promise.all(pin.pins.map(item=>readFile('public'+item.uri)));
 for(const [i,p] of pin.pins.entries()){
  assert.equal(bytes[i].length,p.bytes);
  assert.equal(createHash('sha256').update(bytes[i]).digest('hex'),p.sha256);
 }
 const selection=await loadOriginalRearEastCliff({fetchBytes:async uri=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer});
 const {registry}=selection,{transform,instanceId,assetId}=registry.chunks[0].instances[0];
 assert.equal(registry.domainId,'summit');
 assert.equal(JSON.parse(bytes[0].toString()).entryAllowed,false);
 assert(nearOriginalRearEastCliff({east:900,north:1800,height:550}));
 assert(!nearOriginalRearEastCliff({east:300,north:667,height:347}));
 const glb=JSON.parse(bytes[2].subarray(20,20+bytes[2].readUInt32LE(12)).toString().trim());
 const attrs=glb.nodes[0].extensions.EXT_mesh_gpu_instancing.attributes;
 assert.equal(glb.accessors[attrs.TRANSLATION].count,54);
 assert.equal(glb.accessors[attrs._COLOR_0].count,54);
 assert.equal(glb.meshes[0].primitives.length,1);
 assert.equal(glb.samplers[0].magFilter,9728);
 const s=toSupportColliders(parseCollisionSidecar(JSON.parse(bytes[3].toString()),assetId),instanceId,transform,{domainId:'summit'});
 assert.equal(s.truncated,false);assert.equal(s.blockers.length,54);assert.equal(s.floors.length,30);
 await assert.rejects(loadOriginalRearEastCliff({fetchBytes:async uri=>{
  const b=Uint8Array.from(await readFile('public'+uri.split('?')[0]));b[8]^=1;return b.buffer;
 }}),/hash mismatch/);
});
