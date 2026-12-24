/** Recover the original district's authored geometry; no synthetic sites or materials. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync,readFileSync} from 'node:fs';
import {Group,InstancedMesh,Mesh,Matrix4,Quaternion,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import './b-legacy-common.mjs';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),root=new Group();
const scenery=addScenery(root,grid,pine.keepClear),district=addDistrictHousing(root,grid,scenery.placementBlocked,rail.keepClear);
const detailed=root.getObjectByName('district-infill')!;
assert(detailed&&district.count>0,'original district returned no sites');detailed.updateMatrixWorld(true);
const batchBounds:Record<string,number[]>={},sources=new Map<string,InstancedMesh>(),paths=new Set<string>();let instances=0;
for(const [i,c] of detailed.children.entries()){
 const node=c as Mesh;
 assert(node.isMesh,'unexpected district child');
 node.name='original-town-housing-'+i;
 if((node as InstancedMesh).isInstancedMesh){const b=node as InstancedMesh;b.computeBoundingBox();assert(b.boundingBox);batchBounds[b.name]=[...b.boundingBox.min.toArray(),...b.boundingBox.max.toArray()];sources.set(b.name,b);instances+=b.count;}
 else{paths.add(node.name);node.geometry.computeBoundingBox();assert(node.geometry.boundingBox);batchBounds[node.name]=[...node.geometry.boundingBox.min.toArray(),...node.geometry.boundingBox.max.toArray()];}
}
const bytes=Buffer.from(await new GLTFExporter().parseAsync(detailed,{binary:true}) as ArrayBuffer),len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+len).toString());
function attrs(index:number,width:number){const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];assert.equal(a.componentType,5126);return new Float32Array(bytes.buffer,bytes.byteOffset+28+len+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);}
const m=new Matrix4(),rebuild=new Matrix4(),p=new Vector3(),q=new Quaternion(),scale=new Vector3();
let drawn=0,colorTints=0,allInstances=0;
for(const node of doc.nodes.filter((n:{mesh?:number})=>n.mesh!==undefined)){
 const s=sources.get(node.name);
 if(!s){assert(paths.has(node.name));continue;}
 const a=node.extensions.EXT_mesh_gpu_instancing.attributes;
 const xyz=attrs(a.TRANSLATION,3),rot=attrs(a.ROTATION,4),sc=attrs(a.SCALE,3);
 assert.equal(xyz.length/3,s.count);if(s.instanceColor){assert.deepEqual(attrs(a._COLOR_0,3),s.instanceColor.array);colorTints+=s.count;}else assert.equal(a._COLOR_0,undefined);
 for(let i=0;i<s.count;i++){s.getMatrixAt(i,m);rebuild.compose(p.fromArray(xyz,i*3),q.fromArray(rot,i*4),scale.fromArray(sc,i*3));assert(m.elements.every((v,j)=>Math.abs(v-rebuild.elements[j]!)<0.00005),'housing transform diverged');}
 drawn++;allInstances+=s.count;
}
assert.equal(drawn,sources.size);assert.equal(allInstances,instances);assert(colorTints>10000);
const uri='/models/world-v4/legacy/original-town-housing-recovery-r1.glb',file='public'+uri,metadata='src/shared/original-town-housing-pin.json';
const pin={uri,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),homes:district.count,zoneCounts:district.zoneCounts,draws:sources.size,paths:paths.size,instances,colorTints,batchBounds};
if(process.argv.includes('--write')){writeFileSync(file,bytes,{flag:'wx'});writeFileSync(metadata,JSON.stringify(pin,null,2)+'\n',{flag:'wx'});}
else{assert.deepEqual(readFileSync(file),bytes);assert.deepEqual(JSON.parse(readFileSync(metadata,'utf8')),pin);}
console.log(JSON.stringify({houses:pin.homes,zoneCounts:pin.zoneCounts,draws:pin.draws,paths:pin.paths,instances:pin.instances,colorTints:pin.colorTints,bytes:pin.bytes,sha256:pin.sha256}));
