/** Read-only source capture; no new placement choices, no new models. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {Group,Matrix4,Vector3,Quaternion,Box3,Color} from 'three';
import {createTerrainGrid} from '../voxel-tavern/town-blockout/terrain';
import {buildPineCamp} from '../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../voxel-tavern/town-blockout/scenery';
const old='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
for(const f of ['scenery.ts','terrain.ts','town-pine-camp.ts','layout.json']){
 const p='tools/voxel-tavern/town-blockout/'+f;
 const blob=(r:string)=>execFileSync('git',['rev-parse',r+':'+p],{encoding:'utf8'}).trim();
 assert.equal(blob(old),blob('HEAD'),p);
}
const grid=createTerrainGrid(),pine=buildPineCamp(grid),root=new Group();
const scenery=addScenery(root,grid,pine.keepClear),m=new Matrix4();
const opaque:any=root.children.find((x:any)=>x.isInstancedMesh&&x.material.isMeshLambertMaterial);
const unlit:any=root.children.find((x:any)=>x.isInstancedMesh&&x.material.isMeshBasicMaterial);
assert.equal(opaque.count,1237);assert.equal(unlit.count,94);
const v=new Vector3(),c=new Color();
const box=(mesh:any,i:number)=>{mesh.getMatrixAt(i,m);const center=new Vector3().setFromMatrixPosition(m),size=v.setFromMatrixScale(m).toArray();mesh.instanceColor?mesh.getColorAt(i,c):c.copy(mesh.material.color);return {center:center.toArray(),size,rgb:c.toArray(),yaw:Math.atan2(-m.elements[2],m.elements[0])};};
const lights=Array.from({length:unlit.count},(_,i)=>({...box(unlit,i),index:i,kind:'unlit'})),solids=Array.from({length:opaque.count},(_,i)=>({...box(opaque,i),index:i,kind:'opaque'}));
const close=(a:number[],b:number[],tol=1e-4)=>a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i]!)<tol);
const core=lights.filter(l=>close(l.size,[.46,.55,.46])||close(l.size,[.36,.16,.36]));
assert.equal(core.length,80);assert.equal(core.filter(l=>close(l.size,[.46,.55,.46])).length,68);
const lamps=core.map((l,i)=>{
 const [x,y,z]=l.center as [number,number,number];
 const low=close(l.size,[.36,.16,.36]);
 const sizes=low?[[.21,.36,.21],[.42,.14,.42],[.49,.06,.49],[.32,.04,.32]]:[[.21,2.6,.21],[.48,.42,.48],[.65,.13,.65],[.54,.09,.54]];
 const matches=solids.filter(p=>close([p.center[0]!,p.center[2]!],[x,z])&&sizes.some(s=>close(p.size,s)));
 assert.equal(matches.length,4,'source lamp '+i);
 if(low)for(const sign of [-1,1])for(const [dx,dz,dy,size] of [[.063,.112,-.19,[.09,.035,.032]],[.089,.114,-.14,[.032,.102,.033]]] as const){
  const extra=solids.filter(p=>close(p.center,[x+sign*dx,y+dy,z+dz])&&close(p.size,[...size]));assert.equal(extra.length,1,'plaza trim '+i);matches.push(extra[0]!);
 }
 const expected=['453f48','78869b','602b32','c3d8ec'];
 for(const hex of expected)assert(matches.some(p=>close(p.rgb,new Color('#'+hex).toArray())));
 assert.equal(scenery.blocked(x,-z),true);
 // The old nearest-three pool stores original double precision locations,
 // while instance matrices are float32. Read that exact position via the
 // released public update method to preserve tie-breaking at bridge mouths.
 scenery.setNight(true);scenery.update(.23,true,x,y,z);
 const light:any=root.children.find((p:any)=>p.isPointLight&&p.intensity===62);
 assert(light&&close(light.position.toArray(),[x,y,z]));
 return {id:low?'original-plaza-lamp:'+String(i+1).padStart(2,'0'):'original-street-lamp:'+String(i-11).padStart(2,'0'),kind:low?'plaza':'street',east:light.position.x,north:-light.position.z,glowH:light.position.y,parts:[...matches,l]};
});
const used=new Set(lamps.flatMap(l=>l.parts.map(p=>p.kind+':'+p.index)));
assert.equal(used.size,448);
const remaining=[...solids,...lights].filter(p=>!used.has(p.kind+':'+p.index));
assert.equal(remaining.length,883);
const targets=remaining.map(p=>({id:p.kind+':'+p.index,parts:[p]}));
// Check exact center + extents of each remaining original scenery component against all
// raw town GLB instances in the fixed candidate. A missing match is evidence
// only for this raw registry, not for later runtime overlays.
const base='assets-source/world-v4/legacy/';
const registry=JSON.parse(readFileSync(base+'legacy-world.registry.json','utf8'));
const matches:unknown[]=[];
let examined=0,assetCount=0;
for(const chunk of registry.chunks.filter((x:any)=>x.domainId==='town'))for(const inst of chunk.instances){
 const a=registry.sharedAssets[inst.assetId],uri=a?.visual?.lods?.[0]?.uri;if(!uri)continue;
 const buf=readFileSync(base+uri),pin=a.visual.lods[0];assert.equal(buf.length,pin.byteLength,uri);assert.equal(createHash('sha256').update(buf).digest('hex'),pin.sha256,uri);
 const len=buf.readUInt32LE(12),j=JSON.parse(buf.subarray(20,20+len).toString()),bin=buf.subarray(28+len);
 const read=(i:number|undefined,k:number,d:number[])=>{
  if(i===undefined)return d;
  const ac=j.accessors[i],view=j.bufferViews[ac.bufferView],n=ac.type==='VEC4'?4:ac.type==='VEC3'?3:1;
  assert.equal(ac.componentType,5126);const p=(view.byteOffset??0)+(ac.byteOffset??0)+k*(view.byteStride??n*4);
  return Array.from({length:n},(_,t)=>bin.readFloatLE(p+t*4));
 };
 const pose=(p:number[]= [0,0,0],r:number[]=[0,0,0,1],s:number[]=[1,1,1])=>new Matrix4().compose(new Vector3(...p as [number,number,number]),new Quaternion(...r as [number,number,number,number]),new Vector3(...s as [number,number,number]));
 const [e,n,h]=inst.transform.position;
 assert.deepEqual(inst.transform.rotation,[0,0,0,1]);assert.deepEqual(inst.transform.scale,[1,1,1]);
 function visit(i:number,parent:Matrix4){
  const node=j.nodes[i],world=parent.clone().multiply(node.matrix?new Matrix4().fromArray(node.matrix):pose(node.translation,node.rotation,node.scale));
  if(node.mesh!==undefined){
   const attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes;
   const count=attrs?j.accessors[attrs.TRANSLATION??attrs.ROTATION??attrs.SCALE].count:1;
   for(const prim of j.meshes[node.mesh].primitives){
    const ac=j.accessors[prim.attributes.POSITION];if(!ac.min||!ac.max)continue;
    const local=new Box3(new Vector3(...ac.min),new Vector3(...ac.max));
    for(let k=0;k<count;k++){
     const matrix=attrs?world.clone().multiply(pose(read(attrs.TRANSLATION,k,[0,0,0]),read(attrs.ROTATION,k,[0,0,0,1]),read(attrs.SCALE,k,[1,1,1]))):world;
     const b=local.clone().applyMatrix4(matrix),center=b.getCenter(new Vector3()).toArray(),size=b.getSize(new Vector3()).toArray();examined++;
     for(const l of targets)for(const [part,p] of l.parts.entries())if(close(center,p.center,.015)&&close(size,[Math.abs(Math.cos(p.yaw))*p.size[0]!+Math.abs(Math.sin(p.yaw))*p.size[2]!,p.size[1]!,Math.abs(Math.sin(p.yaw))*p.size[0]!+Math.abs(Math.cos(p.yaw))*p.size[2]!],.015))matches.push({id:l.id,part,assetId:a.assetId,node:node.name??null});
    }
   }
  }
  for(const child of node.children??[])visit(child,world);
 }
 for(const i of j.scenes[j.scene??0].nodes)visit(i,pose([e,h,-n]));
 assetCount++;
}
const snowIndices=new Map<number,string>();
const supply=[{id:'west',east:216,north:196},{id:'north',east:233,north:206},{id:'south',east:233,north:160}];
for(const site of supply){
 scenery.updatePlazaSnowSupply(s=>s.id===site.id?.65:1,216,196);
 for(const p of solids){const current=box(opaque,p.index);if(!close(p.size,current.size)||!close(p.center,current.center))snowIndices.set(p.index,site.id);}
 scenery.updatePlazaSnowSupply(()=>1,216,196);
}
assert.equal(snowIndices.size,15);
const rows=remaining.map(p=>({...p,snow:p.kind==='opaque'?snowIndices.get(p.index)??null:null}));
if(process.argv.includes('--packed')){
 assert.equal(matches.length,0,'do not duplicate existing GLB geometry');
 const palette:number[][]=[],data=Buffer.alloc(rows.length*32);
 for(const [i,p] of rows.entries()){
  let color=palette.findIndex(c=>close(c,p.rgb,1e-8));if(color<0){color=palette.length;palette.push(p.rgb);}
  assert(color<256);
  const at=i*32;data.writeUInt16LE(p.index,at);data[at+2]=p.kind==='unlit'?1:0;data[at+3]=color;
  [...p.center,...p.size,p.yaw].forEach((v,k)=>data.writeFloatLE(v,at+4+k*4));
 }
 console.log(JSON.stringify({source:old,assetsChecked:assetCount,instancesChecked:examined,count:rows.length,palette,encoding:'u16-index-u8-kind-u8-palette-7xf32le',packed:data.toString('base64')}));
}else console.log(JSON.stringify({old,assets:assetCount,examined,matches,parts:rows}));
