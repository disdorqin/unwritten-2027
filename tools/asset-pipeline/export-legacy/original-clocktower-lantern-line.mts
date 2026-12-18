/** Export-only probe. Select the original clocktower east string including its posts.
 * The ordinary streetscape still computes every original reservation and batch. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Color,Float32BufferAttribute,Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import './b-legacy-common.mjs';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../voxel-tavern/town-blockout/streetscape';
import {extensionRoadClearance} from '../../voxel-tavern/town-blockout/town-extension';

const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),base=new Group(),out=new Group();
const desc=Object.getOwnPropertyDescriptor(globalThis,'document');
Object.defineProperty(globalThis,'document',{configurable:true,value:{
 createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){},strokeRect(){},fillText(){},drawImage(){}})}),
}});
let scenery:ReturnType<typeof addScenery>;
try{scenery=addScenery(base,grid,pine.keepClear);}
finally{if(desc)Object.defineProperty(globalThis,'document',desc);else Reflect.deleteProperty(globalThis,'document');}
const district=addDistrictHousing(base,grid,scenery.placementBlocked,rail.keepClear);
const keep=(e:number,n:number,r:number)=>district.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r);
const source=addStreetscape(out,grid,keep,{onlyFestiveLine:[251,219]});
assert.deepEqual(source.selectedPosts.map(x=>[x.east,x.north,x.radius]),[[251,215,.27],[251,223,.27]]);
const counts:Record<string,number>={};
out.traverse(o=>{const inst=o as InstancedMesh;if(inst.isInstancedMesh)counts[inst.name]=inst.count});
assert.deepEqual(counts,{'Street box':48,'Street globe':6,'Street light':6});
// PlayCanvas reads the transform extension, not Three's custom instanced
// _COLOR_0. Bake the original per-instance linear colors into COLOR_0,
// keeping the opaque parts and the MeshBasic luminous bands in two draws.
const baked=new Group(),solid=[],glow=[];
const matrix=new Matrix4(),color=new Color();
out.updateMatrixWorld(true);
out.traverse(object=>{
 const source=object as InstancedMesh;
 if(!source.isInstancedMesh)return;
 for(let i=0;i<source.count;i++){
  source.getMatrixAt(i,matrix);matrix.premultiply(source.matrixWorld);source.getColorAt(i,color);
  const geometry=source.geometry.clone().applyMatrix4(matrix);
  const rgb=new Float32Array(geometry.getAttribute('position').count*3);
  for(let j=0;j<rgb.length;j+=3)rgb.set([color.r,color.g,color.b],j);
  geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));
  (source.name==='Street light'?glow:solid).push(geometry);
 }
});
assert.equal(solid.length,54);assert.equal(glow.length,6);
const material=new MeshStandardMaterial({vertexColors:true,metalness:0,roughness:1});
const unlit=new MeshBasicMaterial({vertexColors:true});
for(const [name,parts,mat] of [['original east lanterns opaque',solid,material],['original east lanterns light',glow,unlit]] as const){
 const mesh=new Mesh(mergeGeometries(parts),mat);mesh.name=name;baked.add(mesh);
 for(const p of parts)p.dispose();
}
const bytes=Buffer.from(await new GLTFExporter().parseAsync(baked,{binary:true}) as ArrayBuffer);
const header=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
assert.equal(header.nodes.filter((n:any)=>n.mesh!==undefined).length,2);
assert(header.meshes.every((m:any)=>m.primitives.length===1&&Number.isInteger(m.primitives[0].attributes.COLOR_0)));
assert(header.materials.some((m:any)=>m.extensions?.KHR_materials_unlit));
assert(!header.extensionsUsed?.includes('EXT_mesh_gpu_instancing'));
const result={source:'original streetscape at clocktower east',sourceCoordinate:[251,219],counts,posts:source.selectedPosts,
 bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),authority:'none'};
if(process.argv.includes('--write')){
 const scratch=process.env.DEVSPACE_MANAGED_TEMP;
 assert(scratch,'use managed scratch for reviewed GLB and metadata');
 writeFileSync(resolve(scratch,'original-clocktower-east-lanterns.glb'),bytes,{flag:'wx'});
 writeFileSync(resolve(scratch,'original-clocktower-east-lanterns.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}
if(process.argv.includes('--publish-in-worktree')){
 const uri='/models/world-v4/legacy/original-clocktower-east-lanterns-r1.glb';
 const {authority,...source}=result;
 writeFileSync('public'+uri,bytes,{flag:'wx'});
 writeFileSync('src/shared/original-clocktower-east-lanterns-pin.json',
  JSON.stringify({...source,uri},null,2)+'\n',{flag:'wx'});
}
console.log(JSON.stringify(result));
