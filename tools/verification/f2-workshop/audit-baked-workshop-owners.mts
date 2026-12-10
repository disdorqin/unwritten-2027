/** Read-only triangle provenance audit. Uses the exact Q1 capture transform
 * and source group, never a bounding-box eraser. No donor bytes are changed. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {buildWorkshopSplitVariants} from './encode-workshop-split.mjs';
import {createHash} from 'node:crypto';
import {Matrix4,type Mesh,type InstancedMesh} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountCraterWorkstations} from '../../voxel-tavern/town-blockout/town-b-r30-crater-workstations';
const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
const rail=buildCraterRailExtension(grid,road,createTownRailway(grid,()=>0).route.points);
const work=mountCraterWorkstations(road.group,road,rail);
if(!rail.group.parent)road.group.add(rail.group);
road.group.updateMatrixWorld(true);
const surface=road.group.getObjectByName('meteor-crater-surface');assert(surface);
const inv=surface.matrixWorld.clone().invert(),world=new Matrix4(),local=new Matrix4(),instance=new Matrix4();
const rnd=(n:number)=>Math.fround(Math.round(n*1e4)/1e4||0);
const key=(a:number[][])=>a.map(p=>p.join(',')).sort().join(';');
const wanted=new Map<string,Map<string,number>>(),counts:Record<string,number>={};
for(const station of work.sites){
 const group=work.group.getObjectByName('b-r30-'+station.id);assert(group);
 group.traverse(object=>{
  const mesh=object as Mesh,mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
  if(!mesh.isMesh||!mat||(mat as any).isShaderMaterial)return;
  const geom=mesh.geometry,p=geom.getAttribute('position'),idx=geom.index;if(!p)return;
  const inst=mesh as InstancedMesh,n=inst.isInstancedMesh?inst.count:1;
  for(let i=0;i<n;i++){
   world.copy(mesh.matrixWorld);if(inst.isInstancedMesh){inst.getMatrixAt(i,instance);world.multiply(instance);}
   local.multiplyMatrices(inv,world);const m=local.elements;
   for(let j=0;j<(idx?.count??p.count);j+=3){
    const a=[0,1,2].map(k=>{const u=idx?idx.getX(j+k):j+k,x=p.getX(u),y=p.getY(u),z=p.getZ(u);
     return [m[0]*x+m[4]*y+m[8]*z+m[12],-(m[2]*x+m[6]*y+m[10]*z+m[14]),m[1]*x+m[5]*y+m[9]*z+m[13]];});
    const cell='q1-crater/'+Math.floor(a.reduce((s,p)=>s+p[0],0)/3/64)+':'+Math.floor(a.reduce((s,p)=>s+p[1],0)/3/64);
    let w=wanted.get(cell);if(!w)wanted.set(cell,w=new Map());
    const k=key(a.map(v=>v.map(rnd)));w.set(k,(w.get(k)??0)+1);counts[station.id]=(counts[station.id]??0)+1;
   }
  }
 });
}
const registry=JSON.parse(readFileSync('public/models/world-v4/legacy/c/crater-r1/registry.json','utf8'));
const rows=[],splits=[];
const emit=process.argv.includes('--emit-split'),scratch=process.env.DEVSPACE_MANAGED_TEMP;
if(emit&&!scratch)throw Error('split review must run in managed scratch');
const out=emit?resolve(scratch!,'evidence'):undefined;if(out)mkdirSync(out,{recursive:true});
for(const [cell,need] of [...wanted].sort(([a],[b])=>a.localeCompare(b))){
 const ch=registry.chunks.find((c:any)=>c.chunkId===cell);assert(ch,cell);
 // The ordinary west host already replaces 0:-1 with the original return
 // shaft cut. Split THAT accepted asset, never reintroduce its removed shaft.
 const upper=JSON.parse(readFileSync('public/models/world-v4/legacy/original-upper-tile-r1/manifest.json','utf8'));
 const asset=cell==='q1-crater/0:-1'?upper.asset:registry.sharedAssets[ch.assetIds[0]],pin=asset.visual.lods.find((l:any)=>l.level===0);
 const b=readFileSync('public'+pin.uri);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);assert.equal(b.length,pin.byteLength);
 const jlen=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+jlen).toString()),bin=b.subarray(28+jlen),primitive=g.meshes[0].primitives[0];
 const position=g.accessors[primitive.attributes.POSITION],pv=g.bufferViews[position.bufferView];
 assert.equal(position.componentType,5126);assert.equal(position.type,'VEC3');
 const start=(pv.byteOffset??0)+(position.byteOffset??0),stride=pv.byteStride??12;
 const index=g.accessors[primitive.indices],iv=g.bufferViews[index.bufferView],iStart=(iv.byteOffset??0)+(index.byteOffset??0);
 assert([5123,5125].includes(index.componentType));const at=(i:number)=>index.componentType===5125?bin.readUInt32LE(iStart+i*4):bin.readUInt16LE(iStart+i*2);
 const actual=new Map<string,number>();
 for(let i=0;i<index.count;i+=3){
  const k=key([0,1,2].map(v=>{const o=start+at(i+v)*stride;return [bin.readFloatLE(o),bin.readFloatLE(o+4),bin.readFloatLE(o+8)];}));
  if(need.has(k))actual.set(k,(actual.get(k)??0)+1);
 }
 let total=0,matched=0,missing=0,ambiguous=0;
 for(const [k,n] of need){total+=n;const found=actual.get(k)??0;matched+=Math.min(n,found);missing+=Math.max(n-found,0);ambiguous+=Math.max(found-n,0);}
 rows.push({cell,uri:pin.uri,sha:pin.sha256,triangles:index.count/3,source:total,matched,missing,ambiguous});
 if(out){
  assert.equal(missing+ambiguous,0,'unsafe source attribution '+cell);
  const variants=buildWorkshopSplitVariants(b,need),sourcePins=asset.visual.lods;
  const lods=variants.map((v:any,i:number)=>{
   const old=sourcePins.find((l:any)=>l.level===i);assert(old);
   const file='split-'+cell.replace('q1-crater/','').replace(':','.')+'.lod'+i+'.glb';
   assert(v.bytes.length<=old.byteLength,'split byte budget regression '+file);
   writeFileSync(resolve(out,file),v.bytes);
   return {level:i,file,bytes:v.bytes.length,sha256:v.sha256,triangles:v.triangles,bounds:v.bounds,source:{uri:old.uri,sha256:old.sha256,bytes:old.byteLength}};
  });
  assert.equal(lods[0].triangles,index.count/3-total);
  splits.push({cell,assetId:asset.assetId,removedTriangles:total,collision:asset.collision,lods});
 }
}
const source=Object.values(counts).reduce((a,b)=>a+b,0),matched=rows.reduce((s,r)=>s+r.matched,0),missing=rows.reduce((s,r)=>s+r.missing,0),ambiguous=rows.reduce((s,r)=>s+r.ambiguous,0);
console.log(JSON.stringify({scope:'read-only exact original source vs frozen LOD0; not a replacement or GPU performance claim',stations:counts,cells:rows,source,matched,missing,ambiguous,pass:source>0&&missing===0&&ambiguous===0}));
assert(source>0&&missing===0&&ambiguous===0,'source ownership is not yet exact; do not remove triangles');
if(out)writeFileSync(resolve(out,'workshop-split-review.json'),JSON.stringify({schema:1,source,matched,missing,ambiguous,splits},null,2));
