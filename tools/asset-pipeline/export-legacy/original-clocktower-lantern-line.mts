/** Export-only probe. Select the original clocktower east string including its posts.
 * The ordinary streetscape still computes every original reservation and batch. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Group,InstancedMesh} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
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
const bytes=Buffer.from(await new GLTFExporter().parseAsync(out,{binary:true}) as ArrayBuffer);
const header=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
assert.equal(header.nodes.filter((n:any)=>n.mesh!==undefined).length,3);
const result={source:'original streetscape at clocktower east',sourceCoordinate:[251,219],counts,posts:source.selectedPosts,
 bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),authority:'none'};
if(process.argv.includes('--write')){
 const scratch=process.env.DEVSPACE_MANAGED_TEMP;
 assert(scratch,'use managed scratch for reviewed GLB and metadata');
 writeFileSync(resolve(scratch,'original-clocktower-east-lanterns.glb'),bytes,{flag:'wx'});
 writeFileSync(resolve(scratch,'original-clocktower-east-lanterns.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}
console.log(JSON.stringify(result));
