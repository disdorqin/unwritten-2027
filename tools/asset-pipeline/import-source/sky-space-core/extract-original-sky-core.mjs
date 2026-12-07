/** Exact source-graph reduction of B's fixed authored landmark capture.
 * Not an asset compiler or collision generator. Retain original node transforms,
 * embedded binary views, instancing, materials and lights. No external assets. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';
export const sourcePath='assets-source/world-v4/legacy/runtime/landmarks/sky-city.glb';
export const sourceSha256='6efec667eab42e8c3bba869a18d650df3165a9a2f5a1b59b7625b59bcc890371';
export const outputPath='public/models/world-v4/sky/original-core-r1/original-core.glb';
export const sha=b=>createHash('sha256').update(b).digest('hex');
export function decodeGlb(b){
 assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
 const n=b.readUInt32LE(12),offset=20+n;
 assert.equal(b.readUInt32LE(16),0x4e4f534a);assert.equal(b.readUInt32LE(offset+4),0x004e4942);
 assert.equal(offset+8+b.readUInt32LE(offset),b.length);
 return {j:JSON.parse(b.subarray(20,offset).toString('utf8')),bin:b.subarray(offset+8)};
}
export function extractOriginalCore(b){
 assert.equal(sha(b),sourceSha256);
 const {j,bin}=decodeGlb(b);
 assert.equal(j.buffers.length,1);assert.equal(j.buffers[0].uri,undefined);
 assert.deepEqual(j.scenes[j.scene].nodes,[0]);assert.ok(j.nodes[0].children.includes(368));
 for(const key of ['matrix','translation','rotation','scale'])assert.equal(j.nodes[0][key],undefined);
 assert.deepEqual(j.nodes[368].translation,[0,750,0]);assert.deepEqual(j.nodes[368].children,[369,393]);
 const maps={},arrays={};for(const key of ['nodes','meshes','materials','textures','samplers','images','accessors','bufferViews','lights']){maps[key]=new Map();arrays[key]=[];}
 const source=k=>k==='lights'?j.extensions.KHR_lights_punctual.lights:j[k];
 const data=[],used=new Set();let byteLength=0;
 function add(key,index){
  assert(Number.isInteger(index)&&index>=0&&index<source(key).length,key+' invalid index '+index);
  if(maps[key].has(index))return maps[key].get(index);
  const i=arrays[key].length;maps[key].set(index,i);const v=structuredClone(source(key)[index]);arrays[key].push(v);
  const extensions=v.extensions??{};
  switch(key){
   case 'nodes':
    assert.equal(v.skin,undefined);assert.equal(v.camera,undefined);
    if(v.children)v.children=v.children.map(n=>add('nodes',n));
    if(v.mesh!==undefined)v.mesh=add('meshes',v.mesh);
    for(const [name,ext] of Object.entries(extensions)){
     used.add(name);
     if(name==='EXT_mesh_gpu_instancing')for(const k of Object.keys(ext.attributes))ext.attributes[k]=add('accessors',ext.attributes[k]);
     else if(name==='KHR_lights_punctual')ext.light=add('lights',ext.light);
     else throw Error('unhandled node extension '+name);
    }break;
   case 'meshes':
    for(const p of v.primitives){
     assert(!p.targets&&!p.extensions);
     for(const k of Object.keys(p.attributes))p.attributes[k]=add('accessors',p.attributes[k]);
     if(p.indices!==undefined)p.indices=add('accessors',p.indices);
     if(p.material!==undefined)p.material=add('materials',p.material);
    }break;
   case 'materials':
    for(const name of Object.keys(extensions)){assert(['KHR_materials_unlit','KHR_materials_emissive_strength'].includes(name));used.add(name);}
    for(const info of [v.normalTexture,v.occlusionTexture,v.emissiveTexture,v.pbrMetallicRoughness?.baseColorTexture,v.pbrMetallicRoughness?.metallicRoughnessTexture]){
     if(!info)continue;info.index=add('textures',info.index);
     for(const name of Object.keys(info.extensions??{})){assert.equal(name,'KHR_texture_transform');used.add(name);}
    }break;
   case 'textures':
    assert(!v.extensions);v.source=add('images',v.source);if(v.sampler!==undefined)v.sampler=add('samplers',v.sampler);break;
   case 'images':
    assert.equal(v.uri,undefined);v.bufferView=add('bufferViews',v.bufferView);break;
   case 'accessors':
    assert(!v.sparse&&!v.extensions);v.bufferView=add('bufferViews',v.bufferView);break;
   case 'bufferViews':{
    assert.equal(v.buffer,0);assert(!v.extensions);
    const start=v.byteOffset??0,end=start+v.byteLength;assert(start>=0&&end<=bin.length);
    const pad=(4-byteLength%4)%4;if(pad)data.push(Buffer.alloc(pad));byteLength+=pad;
    v.byteOffset=byteLength;data.push(bin.subarray(start,end));byteLength+=v.byteLength;break;
   }
   case 'lights':case 'samplers':assert(!v.extensions);break;
   default:throw Error('unsupported resource');
  }
  return i;
 }
 assert.equal(add('nodes',368),0);
 assert.equal(arrays.nodes.length,333);assert.equal(arrays.meshes.length,197);assert.equal(arrays.nodes.filter(n=>n.mesh!==undefined).length,279);
 assert.equal(arrays.nodes.filter(n=>n.name==='solid-door-surface').length,1);
 const doc={asset:j.asset,scene:0,scenes:[{name:'OriginalSkyCore',nodes:[0]}],nodes:arrays.nodes,meshes:arrays.meshes,materials:arrays.materials,
  textures:arrays.textures,samplers:arrays.samplers,images:arrays.images,accessors:arrays.accessors,bufferViews:arrays.bufferViews,buffers:[{byteLength}],
  extensions:{KHR_lights_punctual:{lights:arrays.lights}},extensionsUsed:[...used].sort(),extensionsRequired:(j.extensionsRequired??[]).filter(n=>used.has(n))};
 const raw=Buffer.from(JSON.stringify(doc)),json=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,0x20)]),binary=Buffer.concat([...data,Buffer.alloc((4-byteLength%4)%4)]);
 const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+8+binary.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const bh=Buffer.alloc(8);bh.writeUInt32LE(binary.length);bh.writeUInt32LE(0x004e4942,4);
 const glb=Buffer.concat([header,json,bh,binary]);
 return {glb,doc,maps,summary:{sourceSha256,sourceBytes:b.length,outputSha256:sha(glb),outputBytes:glb.length,rootSourceIndex:368,rootTranslationXYZ:doc.nodes[0].translation,
  resources:Object.fromEntries(Object.entries(arrays).map(([k,v])=>[k,v.length])),instancedNodes:doc.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing).length,closedDoorSurfaces:doc.nodes.filter(n=>n.name==='solid-door-surface').length,
  sourcePolicy:'exact original authored capture; source transforms and binary views unchanged; no external asset import',scope:'visual-only original core; no support, authority, or entry grant',entryAllowed:false,authority:'none'}};
}
if(process.argv[2]==='--write'){
 const result=extractOriginalCore(readFileSync(sourcePath));mkdirSync(dirname(outputPath),{recursive:true});writeFileSync(outputPath,result.glb);
 writeFileSync('assets-source/world-v4/sky/d-p01-closed-runtime-v1/original-core-visual-r1.json',JSON.stringify(result.summary,null,2)+'\n');
 console.log(JSON.stringify(result.summary));
}
