import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {readInstanceRgb,interleaveInstanceRgb} from '../../src/client/engine/assets/legacy-instance-color';
test('all original street color rows retain exact active TRS prefix without extra instances',()=>{
 const b=readFileSync('assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb');
 const length=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+length).toString()),bin=b.subarray(28+length);
 let groups=0,active=0,capacityTail=0;
 for(const node of g.nodes){
  const attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes;if(attrs?._COLOR_0===undefined)continue;
  const a=g.accessors[attrs._COLOR_0],v=g.bufferViews[a.bufferView],n=g.accessors[attrs.TRANSLATION].count;
  assert.equal(n,g.accessors[attrs.ROTATION].count);assert.equal(n,g.accessors[attrs.SCALE].count);assert(a.count>=n);
  const rgb=readInstanceRgb(a,bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength),v.byteStride).slice(0,n*3);
  assert.equal(rgb.length,n*3);
  const transforms=new Float32Array(n*16);for(let i=0;i<n;i++){transforms[i*16]=1;transforms[i*16+5]=1;transforms[i*16+10]=1;transforms[i*16+15]=1;transforms[i*16+12]=i;}
  const packed=interleaveInstanceRgb(transforms,rgb);for(let i=0;i<n;i++){
   assert.deepEqual(packed.subarray(i*20,i*20+16),transforms.subarray(i*16,i*16+16));assert.deepEqual(packed.subarray(i*20+16,i*20+19),rgb.subarray(i*3,i*3+3));assert.equal(packed[i*20+19],1);
  }
  groups++;active+=n;capacityTail+=a.count-n;
 }
 assert.equal(groups,57);assert.equal(active,59132);assert.equal(capacityTail,33);
 console.log('ORIGINAL_STREET_RGB '+JSON.stringify({groups,active,capacityTail,additionalGpuBytes:active*16}));
});
test('invalid source bounds or transform pairing fail closed',()=>{
 assert.throws(()=>readInstanceRgb({type:'VEC3',componentType:5126,count:2},new Uint8Array(12)));
 assert.throws(()=>interleaveInstanceRgb(new Float32Array(16),new Float32Array(6)));
});
