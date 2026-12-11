/** Read-only original R30 second-mine gallery capture, excluding the exact
 * stationary shaft capture selection. No file write, no new art or authority.
 * --asset returns the self-contained binary as base64 for the asset pipeline. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Box3,Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Raycaster,Vector3,BufferAttribute,BufferGeometry,MeshBasicMaterial,DoubleSide} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {r30InterlayerLiftSite as site,splitR30LiftAperture} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {originalSecondShaftPins as pins} from '../../src/shared/original-second-shaft-pins';
import {secondMineWorldFrame as frame} from '../../src/shared/underground-second-mine-presence-domain';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const oldBytes=readFileSync('public'+pins.exitSupport.uri);assert.equal(hash(oldBytes),pins.exitSupport.sha256);
const old=JSON.parse(oldBytes.toString('utf8')).grid;
// Verify the real prior visual at the seam, rather than borrowing a floor.
const station=readFileSync('public'+pins.station.uri);assert.equal(hash(station),pins.station.sha256);
const sl=station.readUInt32LE(12),sj=JSON.parse(station.subarray(20,20+sl).toString()),sb=station.subarray(28+sl);
const attr=(id:number)=>{
 const x=sj.accessors[id],v=sj.bufferViews[x.bufferView],o=(v.byteOffset??0)+(x.byteOffset??0),k=x.type==='VEC3'?3:1,N=x.count*k;
 assert.equal(v.byteStride??k*(x.componentType===5123?2:4),k*(x.componentType===5123?2:4));
 const read=x.componentType===5126?((i:number)=>sb.readFloatLE(o+i*4)):x.componentType===5125?((i:number)=>sb.readUInt32LE(o+i*4)):((i:number)=>sb.readUInt16LE(o+i*2));
 return new BufferAttribute(x.componentType===5126?Float32Array.from({length:N},(_,i)=>read(i)):Uint32Array.from({length:N},(_,i)=>read(i)),k);
};
const stationMat=new MeshBasicMaterial({side:DoubleSide}),stationMeshes=sj.meshes.flatMap((m:any)=>m.primitives.map((p:any)=>{
 const g=new BufferGeometry().setAttribute('position',attr(p.attributes.POSITION));if(p.indices!=null)g.setIndex(attr(p.indices));g.computeBoundingBox();g.computeBoundingSphere();return new Mesh(g,stationMat);
}));
const room=createSecondMineScene({liftAperture:{site:{lower:site.aperture.lower,height:0,ceiling:5},readOpen:()=>false,split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN}).map(v=>({minE:v.minX,maxE:v.maxX,minN:v.minZ,maxN:v.maxZ}))}});
const capture=new Group();capture.name='original-second-mine-iron-gallery';room.group.updateMatrixWorld(true);
let count=0,skippedStation=0;
const origin=new Vector3(),identity=new Matrix4(),col=new Color(),bounds=new Box3();
const geometryKeys=new WeakMap<object,string>();
const geometryKey=(g:any)=>{
 let key=geometryKeys.get(g);if(key)return key;
 const h=createHash('sha256');
 for(const name of Object.keys(g.attributes).sort()){
  const a=g.attributes[name];h.update(name+':'+a.itemSize+':'+a.normalized+':'+a.array.constructor.name);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));
 }
 if(g.index){const a=g.index.array;h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength))}
 key=h.digest('hex');geometryKeys.set(g,key);return key;
};
const global=new Map<string,{geometry:any;material:any;matrices:Matrix4[]}>();
function shown(o:any){for(let n=o;n;n=n.parent)if(n.visible===false)return false;return true}
try{
 room.group.traverse((m:any)=>{
  if(!m.isMesh||!shown(m)||Array.isArray(m.material)||m===room.liftPlate||m===room.water)return;
  const batches=new Map<string,{color:Color;matrices:Matrix4[]}>();
  for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
   if(m.isInstancedMesh)m.getMatrixAt(i,identity);else identity.identity();
   const x=m.matrixWorld.clone().multiply(identity),v=origin.setFromMatrixPosition(x),n=-v.z;
   // EXACT partition of the reviewed stationary capture, not a second copy.
   if(Math.abs(v.x)<=7&&n>=-.75&&n<=24.5){skippedStation++;continue;}
   if(n<24.5||n>=96||Math.abs(v.x)>14)continue;
   if(m.instanceColor)m.getColorAt(i,col);else col.setRGB(1,1,1);
   const key=col.toArray().join(','),b=batches.get(key)??{color:col.clone(),matrices:[]};b.matrices.push(x);batches.set(key,b);
  }
  for(const b of batches.values()){
   const mat=m.material.isMeshLambertMaterial?new MeshStandardMaterial({color:m.material.color,map:m.material.map,roughness:1,metalness:0,side:m.material.side}):m.material.clone();
   mat.color.multiply(b.color);
   const key=geometryKey(m.geometry)+'|'+JSON.stringify([mat.color.toArray(),mat.map?.uuid,mat.normalMap?.uuid,mat.emissive?.toArray(),mat.emissiveIntensity,mat.roughness,mat.metalness,mat.side,mat.opacity,mat.transparent,mat.alphaTest,mat.vertexColors,mat.depthWrite]);
   const prior=global.get(key);if(prior){prior.matrices.push(...b.matrices);mat.dispose()}else global.set(key,{geometry:m.geometry,material:mat,matrices:b.matrices});
   count+=b.matrices.length;
  }
 });
 for(const b of global.values()){
  const mesh=new InstancedMesh(b.geometry,b.material,b.matrices.length);
  mesh.name='original-gallery-batch/'+capture.children.length;
  b.matrices.forEach((x,i)=>mesh.setMatrixAt(i,x));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();capture.add(mesh);
 }
 capture.updateMatrixWorld(true);bounds.setFromObject(capture);
 assert(count>0&&capture.children.length>0);
 const r=new Raycaster(),down=new Vector3(0,-1,0),visible=(e:number,n:number)=>{
  r.set(origin.set(e,.25,-n),down);
  return r.intersectObject(capture,true).some(h=>Math.abs(h.point.y)<.026)||(n<24.1&&r.intersectObjects(stationMeshes).some(h=>Math.abs(h.point.y)<.026));
 };
 const previous=(e:number,n:number)=>!!old.rows[Math.floor((n-old.n0)/old.step)]?.includes(Math.floor((e-old.x0)/old.step));
 // Existing station grid owns all its own cells, including irregular end row.
 // Cells next to it require a source floor and visible ground, never AABB.
 const grid={step:.1,x0:-3.8,n0:23.95,nx:76,nz:720,rows:[] as number[][]};
 const checks=[[-.05,-.05],[.05,-.05],[-.05,.05],[.05,.05],[0,0]];
 for(let j=0;j<grid.nz;j++){
  const row:number[]=[];
  for(let i=0;i<grid.nx;i++){
   const e=grid.x0+(i+.5)*grid.step,n=grid.n0+(j+.5)*grid.step;
   if(previous(e,n))continue;
   // Original source canStand already includes the source enclosure,
   // waterworks and explicit headroom. Probe GLB floor at every corner.
   if(checks.every(([dx,dn])=>room.canStand(e+dx,n+dn,.4,1.8)&&(previous(e+dx,n+dn)||visible(e+dx,n+dn))))row.push(i);
  }grid.rows.push(row);
 }
 console.log('U_SEAM '+JSON.stringify(Array.from({length:12},(_,i)=>{const n=23.7+i*.1;return {n,previous:previous(0,n),source:room.canStand(0,n,.4,1.8),visible:visible(0,n),new:!!grid.rows[Math.floor((n-grid.n0)/grid.step)]?.includes(Math.floor(-grid.x0/grid.step))}})));
 for(let n=24;n<=95.8;n+=.1){
  const j=Math.floor((n-grid.n0)/grid.step),i=Math.floor(-grid.x0/grid.step);
  assert(previous(0,n)||grid.rows[j]?.includes(i),'original station/gallery floor gap '+n);
 }
 const asset=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true}) as ArrayBuffer);
 assert.equal(asset.toString('ascii',0,4),'glTF');
 const doc=JSON.parse(asset.subarray(20,20+asset.readUInt32LE(12)).toString());
 assert(doc.images?.length&&doc.images.every((x:any)=>x.bufferView!==undefined&&!x.uri));
 const instances=doc.nodes.reduce((sum:number,n:any)=>sum+(n.extensions?.EXT_mesh_gpu_instancing?doc.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:0),0);
 assert.equal(instances,count);
 const pin={uri:'/models/world-v4/legacy/original-second-mine-gallery-r1/gallery.glb',bytes:asset.length,sha256:hash(asset),kind:'V'};
 const packedGrid={...grid,rows:grid.rows.map(row=>{const runs:number[]=[];for(const i of row){if(runs.length&&i===runs[runs.length-1]!+1)runs[runs.length-1]=i;else runs.push(i,i)}return runs}),encoding:'inclusive-ranges'};
 const support={schema:1,authority:'none',frame,stationSupportSha256:pins.exitSupport.sha256,visual:pin,grid:packedGrid};
 const raw=JSON.stringify(support),summary={visual:pin,support:{uri:'/models/world-v4/legacy/original-second-mine-gallery-r1/support.json',bytes:Buffer.byteLength(raw),sha256:hash(raw)},capturedInstances:count,skippedStation,meshes:doc.meshes.length,images:doc.images.length,cells:grid.rows.flat().length,bounds:[bounds.min.toArray(),bounds.max.toArray()]};
 console.log('U_GALLERY '+JSON.stringify(summary));
 if(process.argv.includes('--asset'))console.log('U_ASSET '+asset.toString('base64'));
 if(process.argv.includes('--support'))console.log('U_SUPPORT '+raw);
}finally{capture.children.forEach((m:any)=>m.material.dispose());stationMeshes.forEach(m=>m.geometry.dispose());stationMat.dispose();room.dispose()}
