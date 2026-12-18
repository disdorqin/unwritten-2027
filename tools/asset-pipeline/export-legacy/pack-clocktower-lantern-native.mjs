import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const pin=JSON.parse(readFileSync('src/shared/original-clocktower-east-lanterns-pin.json','utf8'));
const bytes=readFileSync('public'+pin.uri);
assert.equal(bytes.length,pin.bytes);
assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
const length=bytes.readUInt32LE(12),bin=28+length;
const json=JSON.parse(bytes.subarray(20,20+length));
assert.equal(json.meshes.length,2);
assert(json.nodes.every(n=>!n.matrix&&!n.rotation&&!n.translation&&!n.scale));
function stream(index,type,component,size){
 const a=json.accessors[index],v=json.bufferViews[a.bufferView];
 assert.equal(a.type,type);assert.equal(a.componentType,component);assert((v.byteStride??size)===size&&!a.sparse);
 const start=bin+(a.byteOffset??0)+(v.byteOffset??0),end=start+a.count*size;
 assert(end<=bytes.length);
 return bytes.subarray(start,end).toString('base64');
}
const parts=json.meshes.map((mesh,index)=>{
 assert.equal(mesh.primitives.length,1);
 const p=mesh.primitives[0],attributes=p.attributes;
 assert.equal(p.mode,4);
 assert.equal(!!json.materials[p.material].extensions?.KHR_materials_unlit,index===1);
 return {position:stream(attributes.POSITION,'VEC3',5126,12),
  normal:stream(attributes.NORMAL,'VEC3',5126,12),
  linearRgb:stream(attributes.COLOR_0,'VEC3',5126,12),
  indices:stream(p.indices,'SCALAR',5123,2),unlit:index===1};
});
const output=JSON.stringify({sourceSha256:pin.sha256,parts})+'\n';
const to='src/client/engine/world/original-clocktower-east-lanterns-native.json';
if(process.argv.includes('--check'))assert.equal(readFileSync(to,'utf8'),output);
else writeFileSync(to,output,{flag:'wx'});
