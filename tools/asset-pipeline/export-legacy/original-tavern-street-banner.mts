/** Extract the original atlas quad using the real old street reserve and label recipe.
 * Use the already captured PNG; never draw substitute text or write a duplicate texture. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Group,type Mesh,type MeshBasicMaterial,LinearFilter,LinearMipmapLinearFilter,ClampToEdgeWrapping} from 'three';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../voxel-tavern/town-blockout/streetscape';
import {extensionRoadClearance} from '../../voxel-tavern/town-blockout/town-extension';

const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),root=new Group();
const scenery=addScenery(root,grid,pine.keepClear),district=addDistrictHousing(root,grid,scenery.placementBlocked,rail.keepClear);
const keep=(e:number,n:number,r:number)=>district.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r);
// The old browser still computes actual label UV and world vertices. Canvas
// stubs skip text painting; the authenticated, existing PNG supplies pixels.
const desc=Object.getOwnPropertyDescriptor(globalThis,'document');
Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({width:0,height:0,getContext:()=>({
  fillRect(){},strokeRect(){},fillText(){},drawImage(){},createLinearGradient(){return {addColorStop(){}};},
})})}});
try{addStreetscape(root,grid,keep);}
finally{if(desc)Object.defineProperty(globalThis,'document',desc);else Reflect.deleteProperty(globalThis,'document');}
const house=root.getObjectByName('Riverside and roadside scenery');
const label=house?.children.filter(c=>c.name==='Museum sign atlas');
assert.equal(label?.length,1);
const mesh=label![0] as Mesh,material=mesh.material as MeshBasicMaterial,map=material.map!;
const geometry=mesh.geometry,indices=Uint16Array.from(geometry.getIndex()!.array);
const pos=Float32Array.from(geometry.getAttribute('position').array),uv=Float32Array.from(geometry.getAttribute('uv').array);
assert.deepEqual([map.image.width,map.image.height,map.minFilter,map.magFilter,map.wrapS,map.wrapT,map.flipY],
  [544,616,LinearMipmapLinearFilter,LinearFilter,ClampToEdgeWrapping,ClampToEdgeWrapping,true]);
assert.deepEqual([...indices],[0,2,1,2,3,1]);
assert.equal(pos.length,12);assert.equal(uv.length,8);
for(let i=1;i<uv.length;i+=2)uv[i]=1-uv[i]!; // original Three flipY -> glTF upper-left UV
const buffer=Buffer.concat([Buffer.from(pos.buffer),Buffer.from(uv.buffer),Buffer.from(indices.buffer)]);
const x=[pos[0],pos[3]],y=[pos[7],pos[1]];
const visualUri='/models/world-v4/legacy/original-tavern-street-banner-r1.gltf';
const atlasUri='/vertical-slice/runtime/textures/4e17cabd4cee0218.png';
const atlasPath='assets-source/world-v4/legacy/runtime/textures/4e17cabd4cee0218.png';
const png=readFileSync(atlasPath),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(png),'4e17cabd4cee021888436f9ac2d9ffe84ab507f33101cd066d43a9c42bf77595');
assert.equal(png.length,299250);assert.equal(png.readUInt32BE(16),544);assert.equal(png.readUInt32BE(20),616);
const visual=Buffer.from(JSON.stringify({
  asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'original-tavern-street-banner-atlas',mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
  materials:[{extensions:{KHR_materials_unlit:{}},pbrMetallicRoughness:{baseColorTexture:{index:0}}}],
  extensionsUsed:['KHR_materials_unlit'],textures:[{sampler:0,source:0}],
  samplers:[{minFilter:9987,magFilter:9729,wrapS:33071,wrapT:33071}],images:[{uri:atlasUri}],
  buffers:[{uri:'data:application/octet-stream;base64,'+buffer.toString('base64'),byteLength:buffer.length}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:48,target:34962},
    {buffer:0,byteOffset:48,byteLength:32,target:34962},{buffer:0,byteOffset:80,byteLength:12,target:34963}],
  accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[x[0],y[0],pos[2]],max:[x[1],y[1],pos[2]]},
    {bufferView:1,componentType:5126,count:4,type:'VEC2'},{bufferView:2,componentType:5123,count:6,type:'SCALAR'}],
})+'\n');
const pin={visual:{uri:visualUri,sha256:hash(visual),bytes:visual.length},atlas:{uri:atlasUri,sha256:hash(png),bytes:png.length},
  originalSource:'Riverside and roadside scenery/Museum sign atlas',
  center:[(x[0]!+x[1]!)/2,(y[0]!+y[1]!)/2,-pos[2]!],modelVertices:4};
const path='public'+visualUri,pinFile='src/shared/original-tavern-street-banner-pin.json';
if(process.argv.includes('--write')){
  writeFileSync(path,visual,{flag:'wx'});
  writeFileSync(pinFile,JSON.stringify(pin,null,2)+'\n',{flag:'wx'});
}else{
  assert.deepEqual(readFileSync(path),visual);
  assert.deepEqual(JSON.parse(readFileSync(pinFile,'utf8')),pin);
}
console.log(JSON.stringify(pin));
