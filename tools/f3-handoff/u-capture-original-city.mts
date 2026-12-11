/** Capture the exact original city bridge. One owner per original instance,
 * 30m E sectors, long spanning V retained separately, named forge preserved.
 * stdout only; no alternative game world or permission. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {deflateRawSync} from 'node:zlib';
import {Box3,Color,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createTownC2R30DeepBridge} from '../voxel-tavern/town-blockout/town-c2-r30-deep-bridge';
import {r30DeepFrames,r30LayerLocal} from '../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {originalForgeSockets} from '../../src/client/engine/world/original-deep-interaction';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const which=process.argv.find(s=>s.startsWith('--sector='))?.slice(9)??'span',keys=['span','0','1','2','3','4','5','forge'];
assert(keys.includes(which));
const base='/models/world-v4/legacy/original-warrior-city-r1/',frame=r30DeepFrames.minus165,hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const bridge=createTownC2R30DeepBridge(),scene=bridge.mountLayer('minus165',frame)!;assert(scene&&scene.forge);
const capture=new Group();capture.name='original-city-'+which;scene.group.updateMatrixWorld(true);
const forge=scene.forge.group,converted=new Map<any,MeshStandardMaterial>(),mat=(m:any)=>{
 if(m.isMeshStandardMaterial||m.isMeshBasicMaterial)return m;assert(m.isMeshLambertMaterial,m.type);
 let v=converted.get(m);if(!v){v=new MeshStandardMaterial({name:m.name,color:m.color,map:m.map,roughness:1,metalness:0,side:m.side,emissive:m.emissive,emissiveIntensity:m.emissiveIntensity,emissiveMap:m.emissiveMap,opacity:m.opacity,transparent:m.transparent,alphaTest:m.alphaTest,vertexColors:m.vertexColors,flatShading:m.flatShading});converted.set(m,v);}return v;
};
const shown=(o:any)=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true},desc=(o:any,root:any)=>{for(let p=o;p;p=p.parent)if(p===root)return true;return false};
const mx=new Matrix4(),pos=new Vector3(),color=new Color(),counts=Object.fromEntries(keys.map(k=>[k,0])),bounds=new Box3(),slab=new Box3();
let slabs=0,visibleCount=0,forgeVisible=0;
try{
 scene.group.traverse((m:any)=>{
  if(!m.isMesh||!shown(m))return;assert(!Array.isArray(m.material));
  const isForge=desc(m,forge);
  if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
  const selected:{matrix:Matrix4;color?:Color}[]=[];
  for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
   if(m.isInstancedMesh)m.getMatrixAt(i,mx);else mx.identity();
   const matrix=m.matrixWorld.clone().multiply(mx),p=pos.setFromMatrixPosition(matrix),b=m.geometry.boundingBox.clone().applyMatrix4(matrix);
   const sector=Math.max(0,Math.min(5,Math.floor(p.x/30)));
   const k=isForge?'forge':b.max.x-b.min.x>30||b.min.x<sector*30-4||b.max.x>(sector+1)*30+4?'span':String(sector);
   if(!isForge&&b.min.x<=.001&&b.max.x>=179.999&&b.min.z<=-29.999&&b.max.z>=29.999&&Math.abs(b.max.y)<.003){slabs++;slab.union(b);assert.equal(k,'span');}
   counts[k]++;visibleCount++;if(isForge)forgeVisible++;
   if(k!==which||isForge)continue;
   if(m.instanceColor)m.getColorAt(i,color);
   selected.push({matrix,...(m.instanceColor?{color:color.clone()}:{})});bounds.union(b);
  }
  if(!selected.length)return;
  if(m.isInstancedMesh){
   const clone=new InstancedMesh(m.geometry,mat(m.material),selected.length);clone.name=m.name||'original-city-batch-'+capture.children.length;
   selected.forEach((s,i)=>{clone.setMatrixAt(i,s.matrix);if(s.color)clone.setColorAt(i,s.color)});clone.instanceMatrix.needsUpdate=true;if(clone.instanceColor)clone.instanceColor.needsUpdate=true;clone.computeBoundingBox();clone.computeBoundingSphere();capture.add(clone);
  }else{
   const clone=m.clone(false);clone.name=m.name||'original-city-piece-'+capture.children.length;clone.material=mat(m.material);clone.matrix.copy(selected[0]!.matrix);clone.matrixAutoUpdate=false;capture.add(clone);
  }
 });
 assert.equal(visibleCount,19467);assert(slabs>0,'missing original continuous floor');
 assert(slab.min.x<=0&&slab.max.x>=180&&slab.min.z<=-30&&slab.max.z>=30);
 if(which==='forge'){
  // Preserve the actual dynamic hierarchy, including initially hidden gauge.
  const model=forge.clone(true);model.traverse((m:any)=>{if(m.isMesh)m.material=mat(m.material);if(m.isLight)m.visible=false;});capture.add(model);
  capture.updateMatrixWorld(true);bounds.setFromObject(capture);
 }
 assert(counts[which]>0);assert(!bounds.isEmpty());
 const asset=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true,onlyVisible:which!=='forge'}) as ArrayBuffer);
 const j=JSON.parse(asset.subarray(20,20+asset.readUInt32LE(12)).toString()),decoded=j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
 assert((j.images??[]).every((x:any)=>x.bufferView!==undefined&&!x.uri));
 if(which==='forge'){assert(decoded>=forgeVisible);for(const name of ['warrior-city-forge-hall','forge-stone-table','forge-mouth','forge-bellows','forge-heat-gauge','forge-heat-indicator'])assert(j.nodes.some((n:any)=>n.name===name),name);}
 else assert.equal(decoded,counts[which]);
 const pin={uri:base+which+'.glb',bytes:asset.length,sha256:hash(asset),kind:'V',gitBlob:createHash('sha1').update('blob '+asset.length).update(Buffer.from([0])).update(asset).digest('hex')};
 let supportData:string|undefined,supportPin:unknown,gridCells=0,fineCells=0;
 if(/^\d$/.test(which)){
  const k=Number(which),step=.2,x0=k*30,n0=-30,nx=150,nz=300;
  const makeGrid=(step:number,x0:number,n0:number,nx:number,nz:number,radius:number)=>{
   let cells=0;const rows:number[][]=[];
   for(let j=0;j<nz;j++){
    const row:number[]=[],n=n0+(j+.5)*step;
    for(let i=0;i<nx;i++){
     const e=x0+(i+.5)*step;
     const p=scene.passageLocal(e,n,radius,1.8);if(!p||Math.abs(p.floor)>.001||p.clearance<1.8)continue;
     const cm=scene.passageLocal(e,n,radius,3.2)?.clearance!>=3.2?320:180;cells++;
     if(row.length&&row[row.length-1]===cm&&row[row.length-2]===i-1)row[row.length-2]=i;else row.push(i,i,cm);
    }rows.push(row);
   }return {step,x0,n0,nx,nz,cells,rows};
  };
  const grid=makeGrid(step,x0,n0,nx,nz,.42);gridCells=grid.cells;
  const fine=k===4?makeGrid(.05,136,3,280,260,.31):undefined;fineCells=fine?.cells??0;
  const has=(g:typeof grid,e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-9),j=Math.floor((n-g.n0)/g.step+1e-9);if(i<0||i>=g.nx||j<0||j>=g.nz)return false;return g.rows[j]!.some((x,z)=>z%3===0&&x<=i&&g.rows[j]![z+1]!>=i);};
  const own=(e:number,n:number)=>fine&&e>=136&&e<150&&n>=3&&n<16?has(fine,e,n):has(grid,e,n);
  for(let i=0;i<150;i++){const e=x0+(i+.5)*step;assert(own(e,0),'city main street '+e);}
  if(k===4)for(const [role,s] of Object.entries(originalForgeSockets)){const p=r30LayerLocal(frame,s.foot);assert(own(p.east,p.north),'original forge foot '+role);}
  supportData=JSON.stringify({schema:1,authority:'none',frame,sector:k,visual:{uri:pin.uri,bytes:pin.bytes,sha256:pin.sha256,kind:'V'},sourceFloor:slab.min.toArray().concat(slab.max.toArray()),grid,...(fine?{fine}:{})});
  supportPin={uri:base+which+'.support.json',bytes:Buffer.byteLength(supportData),sha256:hash(supportData)};
 }
 const colors=j.nodes.reduce((n:number,x:any)=>n+(x.extensions?.EXT_mesh_gpu_instancing?.attributes?._COLOR_0===undefined?0:j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes._COLOR_0].count),0);
 console.log('U_CITY '+JSON.stringify({which,pin,supportPin,counts,visibleCount,decoded,meshes:j.meshes.length,images:j.images?.length??0,colors,gridCells,fineCells,slabs,bounds:[bounds.min.toArray(),bounds.max.toArray()]}));
 if(process.argv.includes('--asset'))console.log('U_ASSET '+asset.toString('base64'));
 if(process.argv.includes('--packed'))console.log('U_PACKED '+deflateRawSync(asset,{level:9}).toString('base64'));
 if(process.argv.includes('--support')&&supportData)console.log('U_SUPPORT '+supportData);
 const part=process.argv.find(s=>s.startsWith('--part='));
 if(part){const n=Number(part.slice(7)),data=asset.toString('base64');console.log('U_PART '+data.slice(n*40000,(n+1)*40000));}
}finally{for(const m of converted.values())m.dispose();bridge.dispose()}
