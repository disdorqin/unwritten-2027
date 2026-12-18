/** Compare the isolated bake's world-local geometry with the exact pinned raw GLB.
 * UV seams may duplicate verts or reorder primitives; collision authority never changes.
 * No source is overwritten or copied by this verifier.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const [before,after]=process.argv.slice(2);
assert(before&&after&&before!==after,'need separate pinned and baked GLB paths');

function parse(path){
 const raw=readFileSync(path),len=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+len).toString('utf8')),base=28+len;
 assert.equal(raw.toString('ascii',0,4),'glTF');
 assert.equal(raw.readUInt32LE(8),raw.length);
 assert.equal(raw.toString('ascii',16,20),'JSON');
 assert.equal(raw.toString('ascii',24+len,28+len),'BIN\0');
 assert.equal(g.meshes.length,1);
 const counts=new Map(),hashes=[];
 function position(aid,i){
  const a=g.accessors[aid],v=g.bufferViews[a.bufferView];
  assert(a.type==='VEC3'&&a.componentType===5126&&!a.sparse&&v.buffer===0);
  const offset=base+(v.byteOffset??0)+(a.byteOffset??0)+(v.byteStride??12)*i;
  return [0,4,8].map(k=>Math.round(raw.readFloatLE(offset+k)*1e5)).join(',');
 }
 function index(aid,i){
  const a=g.accessors[aid],v=g.bufferViews[a.bufferView];
  const byte=a.componentType===5125?4:a.componentType===5123?2:1;
  const offset=base+(v.byteOffset??0)+(a.byteOffset??0)+byte*i;
  return byte===4?raw.readUInt32LE(offset):byte===2?raw.readUInt16LE(offset):raw.readUInt8(offset);
 }
 for(const q of g.meshes[0].primitives){
  assert((q.mode??4)===4&&q.indices!==undefined&&q.attributes.POSITION!==undefined);
  const material=g.materials[q.material].name.replace(/ - original base bake(?:\.\d+)?$/,'');
  const normal=q.attributes.NORMAL;assert(normal!==undefined);
  const n=g.accessors[q.indices].count;
  assert.equal(n%3,0);
  counts.set(material,(counts.get(material)??0)+n/3);
  for(let i=0;i<n;i+=3){
   const [a,b,c]=[i,i+1,i+2].map(j=>position(q.attributes.POSITION,index(q.indices,j))+"/"+position(normal,index(q.indices,j)));
   // Canonical cyclic start, preserves original front-face winding.
   hashes.push(material+':'+[a+';'+b+';'+c,b+';'+c+';'+a,c+';'+a+';'+b].sort()[0]);
  }
 }
 assert.equal(hashes.length,129693);
 return {sha:createHash('sha256').update(raw).digest('hex'),geometry:createHash('sha256').update(hashes.sort().join('\n')).digest('hex'),
  materials:[...counts].sort(),bytes:raw.length,textures:g.images?.length??0,underlyingTransforms:g.nodes.filter(n=>n.mesh===0).map(n=>Object.fromEntries(Object.entries(n).filter(([key])=>['matrix','rotation','scale','translation'].includes(key)))),
  textureBindings:g.materials.filter(m=>m.pbrMetallicRoughness?.baseColorTexture).length};
}
const a=parse(before),b=parse(after);
assert.equal(a.sha,'171903eddc69e775444e8d96e71e01d28cbae2e0675c7714f8f27911e50def9f');
assert.deepEqual(b.materials,a.materials);
assert.deepEqual(b.underlyingTransforms,a.underlyingTransforms);
assert.equal(b.geometry,a.geometry,'no authored triangle position, corner normal, winding or material assignment may change');
assert.equal(b.textures,1);assert.equal(b.textureBindings,5);
console.log(JSON.stringify({scope:'raw same geometry and vertex normals with one original base-color atlas; not renderer/normal/roughness acceptance',before:a,after:b},null,2));

