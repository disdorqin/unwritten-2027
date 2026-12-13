/** Frozen 3.6 crystal cavern source capture, no runtime permission.
 * Static spatial sectors are exclusive. Original switch/stone hierarchy
 * is exported separately and must be gated by fresh authoritative state.
 * stdout only; the managed file tool persists the self-contained glTF. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {Box3,Color,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createR30CrystalHost} from '../voxel-tavern/town-blockout/town-c-r30-crystal-host';
import {createUndergroundCrystalGate} from '../voxel-tavern/town-blockout/underground-crystal-gate';
import {createUndergroundMineLayout} from '../../src/shared/underground-mine-layout';
import {spec} from '../../src/client/engine/physics/original-mine-return-link';
import {originalMineCutMatrix} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {crystalThreshold,crystalRouteFloor,crystalRoutePassage,crystalSideTrailNorth} from '../voxel-tavern/town-blockout/town-c-r30-crystal-support';
import {crystalCavernToWorld,crystalCavernTrailEast,crystalCavernTrailHeight,crystalCavernPlan} from '../voxel-tavern/town-blockout/underground-crystal-cavern';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const which=process.argv.find(s=>s.startsWith('--sector='))?.slice(9)??'span',keys=['span','0','1','2','dynamic'];
const base='/models/world-v4/legacy/original-crystal-r1/',frame={east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682,domainId:'underground/crystal'},threshold=crystalThreshold(frame),parent=new Group(),hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const host=createR30CrystalHost({parent,frame,mineThreshold:threshold,mineWinch:threshold,supportsMineThreshold:()=>true,installMouth:()=>true,bridge:{acceptsFrame:f=>f===frame,readGateStage:()=> 'open',readLightBudget:()=>2},readAcceptedFoot:()=>({...threshold,domainId:frame.domainId})});
assert(host.sync());const scene=host.mounted!,root=scene.group;assert(root.visible);
const converted=new Map<any,MeshStandardMaterial>(),mat=(m:any)=>{
 if(m.isMeshStandardMaterial||m.isMeshBasicMaterial)return m;assert(m.isMeshLambertMaterial,m.type);
 let v=converted.get(m);if(!v){v=new MeshStandardMaterial({name:m.name,color:m.color,map:m.map,roughness:1,metalness:0,side:m.side,emissive:m.emissive,emissiveIntensity:m.emissiveIntensity,emissiveMap:m.emissiveMap,opacity:m.opacity,transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:m.depthWrite,vertexColors:m.vertexColors,flatShading:m.flatShading});converted.set(m,v);}return v;
};
const handleRoot=root.getObjectByName('crystal-gate-return-switch')!,stone=root.getObjectByName('r30-monkey-seat/stone');
const desc=(o:any,p:any)=>{for(let x=o;x;x=x.parent)if(x===p)return true;return false;};
const shown=(o:any)=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
const world=(e:number,n:number,h:number)=>crystalCavernToWorld(frame,[e,h,n]);
function pass(e:number,n:number,r:number,h:number){
 const p=crystalRoutePassage(e,n,r,h);if(!p)return;
 if(host.vestibule?.blocks(e,n,p.floor,r,h)||host.grove?.blocks(e,n,p.floor,r,h)||host.endcaps?.blocks(e,n,p.floor,r,h)||host.monkey?.blocks(e,n,p.floor,r,h)||host.sideArt?.blocks(e,n,p.floor,r,h))return;
 return p;
}
try{
 if(which==='mine-gate'){
  const gate=createUndergroundMineLayout(spec).expansion?.gate;assert(gate);
  const art=createUndergroundCrystalGate(gate),capture=new Group();capture.name='original-mine-gate-frame';
  capture.matrix.fromArray(originalMineCutMatrix);capture.matrixAutoUpdate=false;capture.add(art.group);
  // Export the real closed leaf, jambs, winch and cold spill. Omit the
  // original procedural Points/falling frost until a dedicated effect port.
  const remove:any[]=[];art.group.traverse((o:any)=>{if(o.name==='mine-crystal-gate-cold-air'||o.name==='mine-crystal-gate-falling-frost')remove.push(o);});
  for(const o of remove)o.removeFromParent();
  art.group.getObjectByName('mine-crystal-gate-cold-spill')!.visible=true;
  try{
   const binary=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true,onlyVisible:true}) as ArrayBuffer),len=binary.readUInt32LE(12),j=JSON.parse(binary.subarray(20,20+len).toString()),bin=binary.subarray(28+len);
   j.buffers[0].uri='data:application/octet-stream;base64,'+bin.toString('base64');
   const asset=JSON.stringify(j)+'\n';
   for(const n of ['mine-crystal-gate-leaf','mine-crystal-gate-winch','crystal-gate-switch-handle','mine-crystal-gate-cold-spill'])assert(j.nodes.some((x:any)=>x.name===n));
   console.log('B_CRYSTAL '+JSON.stringify({which,gate:{position:gate.position,width:gate.width,height:gate.height,thickness:gate.thickness},pin:{uri:base+'mine-gate.gltf',bytes:Buffer.byteLength(asset),sha256:hash(asset),kind:'V'}}));
   if(process.argv.includes('--data'))console.log('B_DATA '+asset.trimEnd());
  }finally{art.dispose();}
 }else if(which==='support'){
  // Expanded capsule radius covers the entire conservative 0.20m cell.
  // At the original narrow mouths we add a 0.05m fine patch, never enlarge
  // the authored path, and retain the analytic floor, not cell-centre heights.
  function grid(x0:number,n0:number,step:number,nx:number,nz:number,radius:number){
   const rows:number[][]=[];let cells=0;
   for(let j=0;j<nz;j++){
    const row:number[]=[],n=n0+(j+.5)*step;
    for(let i=0;i<nx;i++){
     const e=x0+(i+.5)*step;if(crystalRouteFloor(e,n)===undefined)continue;
     const p=pass(e,n,radius,1.8);if(!p)continue;
     cells++;
     if(row.length&&row[row.length-1]===i-1)row[row.length-1]=i;else row.push(i,i);
    }rows.push(row);
   }return {x0,n0,step,nx,nz,cells,rows};
  }
  const coarse=grid(-54,-11,.2,450,550,.42);
  const fine=grid(-2,-10.5,.05,80,100,.31),end=grid(5.5,95,.05,140,80,.31);
  const has=(g:typeof coarse,e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);if(i<0||i>=g.nx||j<0||j>=g.nz)return undefined;return g.rows[j]!.some((x,k)=>k%2===0&&i>=x&&i<=g.rows[j]![k+1]!);};
  const legal=(e:number,n:number)=>has(fine,e,n)??has(end,e,n)??has(coarse,e,n);
  let route=0;
  for(let n=-9.9;n<=98.5;n+=.1){assert(legal(crystalCavernTrailEast(n),n),'main conservative route '+n);route++;}
  assert(legal(24.5,76),'quay');
  for(let e=-50;e<=9;e+=.1){const n=crystalSideTrailNorth(e);if(n===undefined)continue;assert(legal(e,n),'side route '+e);route++;}
  const data=JSON.stringify({schema:1,authority:'none',frame,coarse,fine,end,sourceMainSamples:route,threshold,lights:scene.lights.map(l=>({east:l.position.x,north:-l.position.z,height:l.position.y,intensity:l.intensity,range:l.distance,color:'#'+l.color.getHexString()})),monkey:host.monkey?.site,returnSwitch:host.contract?.returnSwitch});
  console.log('B_CRYSTAL '+JSON.stringify({which,cells:coarse.cells,fineCells:fine.cells,endCells:end.cells,route,pin:{uri:base+'support.json',bytes:Buffer.byteLength(data),sha256:hash(data),kind:'S'}}));
  console.log('B_DATA '+data);
 }else{
  assert(keys.includes(which));root.updateMatrixWorld(true);
  const inv=root.matrixWorld.clone().invert(),capture=new Group();capture.name='original-crystal-'+which;
  const counts:Record<string,number>=Object.fromEntries(keys.map(k=>[k,0]));
  let visibleCount=0,hiddenStone=0;
  const mx=new Matrix4(),pos=new Vector3(),color=new Color(),bounds=new Box3();
  root.traverse((m:any)=>{
   if(!m.isMesh)return;assert(!Array.isArray(m.material));
   const dynamic=desc(m,handleRoot)||m===stone;
   if(!shown(m)&&m!==stone)return;
   if(m===stone)hiddenStone+=m.count;
   else visibleCount+=m.isInstancedMesh?m.count:1;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   const list:{matrix:Matrix4;color?:Color}[]=[];
   for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
    if(m.isInstancedMesh)m.getMatrixAt(i,mx);else mx.identity();
    const matrix=inv.clone().multiply(m.matrixWorld).multiply(mx),p=pos.setFromMatrixPosition(matrix),b=m.geometry.boundingBox.clone().applyMatrix4(matrix);
    const sector=-p.z<30?0:-p.z<65?1:2;
    const key=dynamic?'dynamic':b.max.z-b.min.z>40||b.min.z< -(sector===0?30:sector===1?65:125)-10||b.max.z> -(sector===0?-15:sector===1?30:65)+10?'span':String(sector);
    counts[key]++;if(key!==which||dynamic)continue;
    if(m.instanceColor)m.getColorAt(i,color);
    list.push({matrix,...(m.instanceColor?{color:color.clone()}:{})});bounds.union(b);
   }
   if(!list.length)return;
   if(m.isInstancedMesh){
    // Native PC reserves COLOR for either vertex or instance data, not both.
    // Three multiplies vertex RGB by instance RGB in its diffuse term. Keep
    // every instance transform and vertex buffer, grouping exact RGB values
    // into the material's linear base color instead of dropping either color.
    const grouped=new Map<string,typeof list>();
    if(m.geometry.getAttribute('color')&&m.instanceColor){
     for(const v of list){assert(v.color);const key=v.color.toArray().join(',');const g=grouped.get(key)??[];g.push(v);grouped.set(key,g);}
    }else grouped.set('',list);
    for(const [key,items] of grouped){
     const source=mat(m.material),material=key?source.clone():source;
     if(key){material.color.multiply(items[0]!.color!);converted.set(material,material);}
     const batch=new InstancedMesh(m.geometry,material,items.length);batch.name=(m.name||'original-crystal-batch-'+capture.children.length)+(key?'/rgb-'+capture.children.length:'');
     items.forEach((v,i)=>{batch.setMatrixAt(i,v.matrix);if(!key&&v.color)batch.setColorAt(i,v.color)});batch.computeBoundingSphere();capture.add(batch);
    }
   }else{
    const clone=m.clone(false);clone.name=m.name||'original-crystal-piece-'+capture.children.length;clone.material=mat(m.material);clone.matrix.copy(list[0]!.matrix);clone.matrixAutoUpdate=false;capture.add(clone);
   }
  });
  if(which==='dynamic'){
   for(const source of [handleRoot,stone].filter(Boolean)){
    const node=source!.clone(true);node.matrix.copy(inv.clone().multiply(source!.matrixWorld));node.matrixAutoUpdate=false;node.visible=true;
    node.traverse((m:any)=>{if(m.isMesh)m.material=mat(m.material);});capture.add(node);
   }
   capture.updateMatrixWorld(true);bounds.setFromObject(capture);
  }
  assert(counts[which]!>0);assert(!bounds.isEmpty());
  const binary=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true,onlyVisible:true}) as ArrayBuffer);
  const len=binary.readUInt32LE(12),j=JSON.parse(binary.subarray(20,20+len).toString()),bin=binary.subarray(28+len);
  assert.equal(j.buffers.length,1);j.buffers[0].uri='data:application/octet-stream;base64,'+bin.toString('base64');
  const asset=JSON.stringify(j)+'\n',decoded=j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
  assert.equal(decoded,counts[which]);assert((j.images??[]).every((x:any)=>x.bufferView!==undefined&&!x.uri));
  if(which==='dynamic')for(const n of ['crystal-gate-return-switch','crystal-gate-switch-handle','r30-monkey-seat/stone'])assert(j.nodes.some((x:any)=>x.name===n),n);
  console.log('B_CRYSTAL '+JSON.stringify({which,counts,visibleCount,hiddenStone,decoded,meshes:j.meshes.length,images:j.images?.length??0,bounds:[bounds.min.toArray(),bounds.max.toArray()],pin:{id:which,uri:base+which+'.gltf',bytes:Buffer.byteLength(asset),sha256:hash(asset),kind:'V'}}));
  if(process.argv.includes('--data'))console.log('B_DATA '+asset.trimEnd());
 }
}finally{for(const m of converted.values())m.dispose();host.dispose();}
