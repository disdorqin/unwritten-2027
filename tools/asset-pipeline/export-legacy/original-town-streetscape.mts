/** Production 3.6 streetscape props omitted from the 4.0 town renderer.
 *  The separate clocktower east pin already owns its 60 source parts.
 *  The old browser's separate canvas street-banner decal is not in this mesh pack. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Color,Group,InstancedMesh,Matrix4,Quaternion,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import './b-legacy-common.mjs';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../voxel-tavern/town-blockout/streetscape';
import {extensionRoadClearance} from '../../voxel-tavern/town-blockout/town-extension';

const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),base=new Group();
const scenery=addScenery(base,grid,pine.keepClear);
const district=addDistrictHousing(base,grid,scenery.placementBlocked,rail.keepClear);
const keep=(e:number,n:number,r:number)=>district.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r);
const full=new Group(),east=new Group(),target=new Group();
const streets=addStreetscape(full,grid,keep);
const selected=addStreetscape(east,grid,keep,{onlyFestiveLine:[251,219]});
assert.deepEqual(selected.selectedPosts.map(p=>[p.east,p.north,p.radius]),[[251,215,.27],[251,223,.27]]);
const eastPin=JSON.parse(readFileSync('src/shared/original-clocktower-east-lanterns-pin.json','utf8'));
const m=new Matrix4(),c=new Color(),key=(type:string)=>[type,...m.elements,c.r,c.g,c.b].join('/');
const extra=new Map<string,number>();
const visit=(group:Group,fn:(source:InstancedMesh,i:number)=>void)=>{
  group.traverse(node=>{
    const source=node as InstancedMesh;
    if(!source.isInstancedMesh)return;
    for(let i=0;i<source.count;i++){source.getMatrixAt(i,m);source.getColorAt(i,c);fn(source,i);}
  });
};
const eastByShape:Record<string,number>={};
visit(east,(source)=>{
  const k=key(source.name);extra.set(k,(extra.get(k)??0)+1);
  eastByShape[source.name]=(eastByShape[source.name]??0)+1;
});
assert.deepEqual(eastByShape,eastPin.counts);
const sourceByShape:Record<string,number>={},keptByShape:Record<string,number>={};
const cells=new Map<InstancedMesh,Map<string,number[]>>();
visit(full,(source,i)=>{
  const k=key(source.name),alreadyOwned=extra.get(k)??0;
  sourceByShape[source.name]=(sourceByShape[source.name]??0)+1;
  if(alreadyOwned){extra.set(k,alreadyOwned-1);return;}
  let byCell=cells.get(source);if(!byCell)cells.set(source,byCell=new Map());
  const cell=Math.floor(m.elements[12]!/96)+'/'+Math.floor(-m.elements[14]!/96);
  let ids=byCell.get(cell);if(!ids)byCell.set(cell,ids=[]);
  ids.push(i);keptByShape[source.name]=(keptByShape[source.name]??0)+1;
});
assert([...extra.values()].every(x=>x===0),'east lantern source selection not a subset');
for(const [shape,count] of Object.entries(sourceByShape))
  assert.equal(keptByShape[shape],count-(eastByShape[shape]??0));
const batchBounds:Record<string,number[]>={};
const sources:InstancedMesh[]=[];
for(const [source,tile] of cells)for(const ids of tile.values()){
  const batch=new InstancedMesh(source.geometry,source.material,ids.length);
  batch.name='original-street-props-'+sources.length;
  for(const [i,id] of ids.entries()){
    // Copy authored transform and linear tint without reevaluating the seed.
    source.getMatrixAt(id,m);source.getColorAt(id,c);batch.setMatrixAt(i,m);batch.setColorAt(i,c);
  }
  batch.computeBoundingBox();
  batchBounds[batch.name]=[...batch.boundingBox!.min.toArray(),...batch.boundingBox!.max.toArray()];
  sources.push(batch);target.add(batch);
}
const uri='/models/world-v4/legacy/original-town-streetscape-r1.glb',file='public'+uri;
const metadata='src/shared/original-town-streetscape-pin.json';
const bytes=Buffer.from(await new GLTFExporter().parseAsync(target,{binary:true}) as ArrayBuffer);
const json=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+json).toString());
const nodes=doc.nodes.filter((n:{mesh?:number})=>n.mesh!==undefined);
assert.equal(nodes.length,sources.length);
function attr(index:number,width:number){
  const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];
  assert.equal(a.componentType,5126);
  return new Float32Array(bytes.buffer,bytes.byteOffset+28+json+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);
}
let instances=0,glow=0;
const rebuilt=new Matrix4(),t=new Vector3(),r=new Quaternion(),s=new Vector3();
nodes.forEach((n:{name:string;mesh:number;extensions:{EXT_mesh_gpu_instancing:{attributes:Record<string,number>}}},i:number)=>{
  const source=sources[i]!;
  const a=n.extensions.EXT_mesh_gpu_instancing.attributes;
  assert.equal(n.name,source.name);
  const xyz=attr(a.TRANSLATION!,3),rot=attr(a.ROTATION!,4),scale=attr(a.SCALE!,3);
  assert.equal(xyz.length/3,source.count);
  assert.deepEqual(attr(a._COLOR_0!,3),source.instanceColor!.array);
  for(let row=0;row<source.count;row++){
    source.getMatrixAt(row,m);
    rebuilt.compose(t.fromArray(xyz,row*3),r.fromArray(rot,row*4),s.fromArray(scale,row*3));
    assert(m.elements.every((v,col)=>Math.abs(v-rebuilt.elements[col]!)<0.00002),'original street transform changed');
  }
  instances+=source.count;
  const lum=doc.materials[doc.meshes[n.mesh].primitives[0].material].extensions?.KHR_materials_unlit;
  if(lum)glow+=source.count;
});
assert.equal(glow,keptByShape['Street light']);
const pin={uri,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
  props:streets.count,instances,glow,draws:nodes.length,excludedEast:eastByShape,batchBounds};
if(process.argv.includes('--write')){
  writeFileSync(file,bytes,{flag:'wx'});
  writeFileSync(metadata,JSON.stringify(pin,null,2)+'\n',{flag:'wx'});
}else{
  assert.deepEqual(readFileSync(file),bytes);
  assert.deepEqual(JSON.parse(readFileSync(metadata,'utf8')),pin);
}
console.log(JSON.stringify({uri,bytes:pin.bytes,sha256:pin.sha256,props:pin.props,instances,glow,draws:pin.draws,
  sourceByShape,excludedEast:eastByShape,keptByShape}));
