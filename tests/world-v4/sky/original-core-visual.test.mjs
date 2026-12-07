import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {decodeGlb,extractOriginalCore,sourcePath,outputPath,sha} from '../../../tools/asset-pipeline/import-source/sky-space-core/extract-original-sky-core.mjs';
test('compact original sky closure retains exact transforms, every used binary view and authored extensions',()=>{
 const source=readFileSync(sourcePath),result=extractOriginalCore(source),actual=readFileSync(outputPath);
 assert.equal(sha(actual),'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b');
 assert.deepEqual(actual,result.glb);
 const a=decodeGlb(source),b=decodeGlb(actual);
 const {nodes,bufferViews,accessors,meshes,materials,lights}=result.maps;
 for(const [old,n] of nodes){
  const x=a.j.nodes[old],y=b.j.nodes[n];
  for(const k of ['translation','rotation','scale','matrix','name','extras'])assert.deepEqual(y[k],x[k]);
  assert.deepEqual(y.children,x.children?.map(i=>nodes.get(i)));
  assert.equal(y.mesh,x.mesh===undefined?undefined:meshes.get(x.mesh));
  if(x.extensions?.EXT_mesh_gpu_instancing){
   const attrs=x.extensions.EXT_mesh_gpu_instancing.attributes;
   assert.deepEqual(y.extensions.EXT_mesh_gpu_instancing.attributes,Object.fromEntries(Object.entries(attrs).map(([k,v])=>[k,accessors.get(v)])));
  }
  if(x.extensions?.KHR_lights_punctual)assert.equal(y.extensions.KHR_lights_punctual.light,lights.get(x.extensions.KHR_lights_punctual.light));
 }
 for(const [old,n] of bufferViews){
  const x=a.j.bufferViews[old],y=b.j.bufferViews[n];
  assert.equal(y.byteLength,x.byteLength);assert.equal(y.byteStride,x.byteStride);assert.equal(y.target,x.target);
  assert.deepEqual(b.bin.subarray(y.byteOffset,y.byteOffset+y.byteLength),a.bin.subarray(x.byteOffset??0,(x.byteOffset??0)+x.byteLength));
 }
 for(const [old,n] of accessors){const x=a.j.accessors[old],y=b.j.accessors[n];assert.deepEqual(y,{...x,bufferView:bufferViews.get(x.bufferView)});}
 for(const [old,n] of meshes)for(const [idx,x] of a.j.meshes[old].primitives.entries()){
  const y=b.j.meshes[n].primitives[idx];assert.deepEqual(y.attributes,Object.fromEntries(Object.entries(x.attributes).map(([k,v])=>[k,accessors.get(v)])));
  assert.equal(y.indices,accessors.get(x.indices));assert.equal(y.material,materials.get(x.material));
 }
 assert.deepEqual(b.j.scenes,[{name:'OriginalSkyCore',nodes:[0]}]);assert.equal(nodes.size,333);assert.equal(meshes.size,197);
 assert.equal(b.j.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing).length,52);
 assert.equal(b.j.images.every(i=>i.uri===undefined),true);
 assert.equal(result.summary.entryAllowed,false);assert.equal(result.summary.authority,'none');
});
