import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLegacyCraterStridePort,isLegacyPackedCrater} from '../../src/client/engine/assets/legacy-crater-attribute-stride';

test('the released crater vertices reinterleave without dropping packed normals or colors',async()=>{
 for(const path of ['/models/world-v4/legacy/q1/crater/q1-crater.0.0.lod0.glb',
  '/models/world-v4/legacy/original-upper-tile-r1/q1-crater.0.-1.lod1.glb',
  '/models/world-v4/legacy/original-crater-workshop-split-r1/split-0.-1.lod0.glb',
 '/models/world-v4/legacy/original-crater-workshop-split-r2/split-0.0.lod0.glb',
 '/models/world-v4/legacy/original-crater-workshop-split-r3/split-0.0.lod0.glb']){
  assert(isLegacyPackedCrater(path));
  const glb=readFileSync('public'+path),length=glb.readUInt32LE(12),bin=glb.subarray(length+28);
  const g=JSON.parse(glb.subarray(20,length+20).toString()),p=createLegacyCraterStridePort();
  // Match PC: create view operations before its synchronous global hook.
  const readers=g.bufferViews.map((v:any)=>new Promise<Uint8Array|null>((resolve,reject)=>
   p.bufferView.processAsync(v,[Promise.resolve(bin)],(error,data)=>error?reject(error):resolve(data??null))));
  p.global.preprocess(g);
  const views=await Promise.all(readers),a=g.meshes[0].primitives[0].attributes;
  assert.equal(views[g.accessors[a.POSITION].bufferView],null);
  for(const [semantic,alpha] of [['NORMAL',0],['COLOR_0',255]] as const){
   const {bufferView,count}=g.accessors[a[semantic]],v=g.bufferViews[bufferView],out=views[bufferView];
   assert.equal(v.byteStride,4);assert.equal(out.byteStride,4);assert.equal(out.length,count*4);
   const offset=v.byteOffset??0;
   for(let i=0;i<count;i++){
    assert.equal(out[i*4],bin[offset+i*3]);
    assert.equal(out[i*4+1],bin[offset+i*3+1]);
    assert.equal(out[i*4+2],bin[offset+i*3+2]);
    assert.equal(out[i*4+3],alpha);
   }
  }
 }
 assert.equal(isLegacyPackedCrater('/models/world-v4/alien/q1-crater.0.0.lod0.glb'),false);
});
