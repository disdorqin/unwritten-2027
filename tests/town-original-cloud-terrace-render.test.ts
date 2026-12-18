import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Group} from 'three';
import {mountCloudTerraceArt} from '../tools/voxel-tavern/town-blockout/main-summit-cloud-terrace-art';
import {retireOriginalCloudTerracePreview} from '../src/client/engine/world/original-cloud-terrace-scene';
import type {CompiledRegistry} from '../src/client/engine/world/domain-loader';
import {originalCloudTerrace as pin,originalCloudTerraceBlocks as blocks} from '../src/shared/original-cloud-terrace-pin';

test('the original deck reuses the unmodified B visual, preserving instance colors and three authored lamps',()=>{
 const b=readFileSync('public'+pin.uri);
 assert.deepEqual(b,readFileSync('assets-source/world-v4/legacy/glb/uw.mountain.main-summit.cloud-terrace-art.01.glb'));
 assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
 const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
 assert.equal(j.extensions.KHR_lights_punctual.lights.length,3);
 assert.equal(j.nodes.filter((n:any)=>n.extensions?.EXT_mesh_gpu_instancing?.attributes?._COLOR_0!==undefined).length,3);
 assert.ok(j.nodes.some((n:any)=>n.name==='cloud-terrace-printed-chinese-inscription'));
 assert.deepEqual(pin.position,j.nodes[j.scenes[0].nodes[0]].matrix.slice(12,15).map((x:number,i:number)=>-x+[300,0,-676][i]!));
});
test('cloud terrace collision preserves the native predicate, including the open ring and approach',t=>{
 const old=mountCloudTerraceArt(new Group());t.after(old.dispose);
 let comparisons=0,blocked=0;
 for(let e=287;e<=314;e+=.25)for(let n=654;n<=663;n+=.23)for(const h of [345.8,347,347.7,348.4,349.5,351.3])for(const r of [.12,.27,.55]){
  const actual=blocks(e,n,h,r,1.8);
  assert.equal(actual,old.blocked(e-300,n-676,h,r,1.8),JSON.stringify({e,n,h,r}));
  comparisons++;if(actual)blocked++;
 }
 assert.ok(blocked>0&&comparisons>70_000);
 assert.equal(blocks(292,661,347,.27,1.8),false);
 assert.equal(blocks(289,661,347,.27,1.8),true);
 assert.equal(blocks(300,665,347,.27,1.8),false);
 assert.equal(blocks(306,659,347,.27,1.8),false);
});

test('formal ownership retires only the two known uncompilable demo placements',()=>{
 const r=JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json','utf8')) as CompiledRegistry;
 const old=r.chunks.find(c=>c.chunkId==='main-summit');assert.equal(old?.instances.length,2);
 const pruned=retireOriginalCloudTerracePreview(r);
 assert.deepEqual(pruned.chunks,r.chunks.filter(c=>c!==old));assert.equal(r.chunks.includes(old!),true);
 const changed=structuredClone(r),asset=changed.sharedAssets?.['uw.mountain.main-summit.wing-rack.01']!;
 asset.collision.uri='new-reviewed-collision.json';
 assert.equal(retireOriginalCloudTerracePreview(changed),changed);
});
