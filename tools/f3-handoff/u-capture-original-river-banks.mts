/** Read-only R30 original river bank capture. Native source, not a replacement
 * floor. Partition by the exact gallery cut; no duplicate boat or permanent
 * water support. A separate pump asset retains its original named controls. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {readFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {Box3,BoxGeometry,BufferGeometry,Color,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {r30InterlayerLiftSite as site,splitR30LiftAperture} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {c2PumpHouseFixtureSceneSite} from '../voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter';
import {pumpHouseActionFootAt} from '../voxel-tavern/town-blockout/underground-pump-house-scene';
import {originalGalleryPins} from '../../src/client/engine/world/original-second-mine-gallery';
import {secondMineWorldFrame as frame} from '../../src/shared/underground-second-mine-presence-domain';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const which=process.argv.includes('--far')?'far':'near',root='/models/world-v4/legacy/original-river-'+which+'-r1/';
const hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const previousBytes=readFileSync('public'+originalGalleryPins.support.uri);assert.equal(hash(previousBytes),originalGalleryPins.support.sha256);
const prior=JSON.parse(previousBytes.toString()).grid;
const priorVisual=readFileSync('public'+originalGalleryPins.visual.uri);assert.equal(hash(priorVisual),originalGalleryPins.visual.sha256);
function priorOwn(e:number,n:number){
 const i=Math.floor((e-prior.x0)/prior.step),j=Math.floor((n-prior.n0)/prior.step),row=prior.rows[j]??[];
 return i>=0&&i<prior.nx&&row.some((a:number,k:number)=>k%2===0&&a<=i&&row[k+1]>=i);
}
const room=createSecondMineScene({liftAperture:{site:{lower:site.aperture.lower,height:0,ceiling:5},readOpen:()=>false,split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN}).map(v=>({minE:v.minX,maxE:v.maxX,minN:v.minZ,maxN:v.maxZ}))},pumpHouse:{readAcceptedWater:()=>undefined,host:{site:c2PumpHouseFixtureSceneSite,supportsSite:s=>s.domainId===c2PumpHouseFixtureSceneSite.domainId&&s.east===c2PumpHouseFixtureSceneSite.east&&s.north===c2PumpHouseFixtureSceneSite.north&&s.yaw===c2PumpHouseFixtureSceneSite.yaw,supportsActionFoot:(role,p)=>{const q=pumpHouseActionFootAt(c2PumpHouseFixtureSceneSite,role);return Math.hypot(p.east-q.east,p.north-q.north,p.height-q.height)<.001}}}});
assert.equal(room.pumpHouse?.stats().mountKind,'ready');
room.setRiverState('high');room.group.updateMatrixWorld(true);
const capture=new Group();capture.name='original-river-'+which+'-static';
const unit=new BoxGeometry(),geometryCache=new Map<string,BufferGeometry>(),geomKeys=new WeakMap<object,{key:string;geometry:BufferGeometry;scale:Matrix4}>();
const identity=new Matrix4(),colour=new Color(),point=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3();
const batches=new Map<string,{geometry:BufferGeometry;material:MeshStandardMaterial;matrices:Matrix4[];colors:Color[];hasColor:boolean}>();
type Tri=[number,number,number,number,number,number];
const triangles=new Map<string,Tri[]>(),tile=4;
let count=0,seamCount=0,pumpCount=0,skippedDynamic=0;
function originalGeometry(g:any){
 let v=geomKeys.get(g);if(v)return v;
 let canonical=g,scale=new Matrix4();
 if(g.type==='BoxGeometry'&&g.parameters?.widthSegments===1&&g.parameters?.heightSegments===1&&g.parameters?.depthSegments===1){
  const p=g.parameters,A=g.getAttribute('position'),B=unit.getAttribute('position');
  if(A.count===B.count&&Array.from({length:A.count},(_,i)=>Math.max(Math.abs(A.getX(i)-B.getX(i)*p.width),Math.abs(A.getY(i)-B.getY(i)*p.height),Math.abs(A.getZ(i)-B.getZ(i)*p.depth))).every(x=>x<1e-5)
   &&['normal','uv'].every(k=>Buffer.from(g.attributes[k].array.buffer,g.attributes[k].array.byteOffset,g.attributes[k].array.byteLength).equals(Buffer.from(unit.attributes[k].array.buffer,unit.attributes[k].array.byteOffset,unit.attributes[k].array.byteLength)))){
   canonical=unit;scale.makeScale(p.width,p.height,p.depth);
  }
 }
 const h=createHash('sha256');
 for(const name of Object.keys(canonical.attributes).sort()){const v=canonical.attributes[name];h.update(name+':'+v.itemSize+':'+v.normalized+':'+v.array.constructor.name);h.update(Buffer.from(v.array.buffer,v.array.byteOffset,v.array.byteLength));}
 if(canonical.index){const v=canonical.index.array;h.update(Buffer.from(v.buffer,v.byteOffset,v.byteLength));}
 const key=h.digest('hex'),geometry=geometryCache.get(key)??canonical;geometryCache.set(key,geometry);
 v={key,geometry,scale};geomKeys.set(g,v);return v;
}
function shown(o:any){for(let p=o;p;p=p.parent)if(p.visible===false)return false;return true}
function descendant(o:any,parent:any){for(let p=o;p;p=p.parent)if(p===parent)return true;return false}
function floorTriangles(g:BufferGeometry,m:Matrix4){
 const p=g.getAttribute('position'),ix=g.index,len=ix?.count??p.count;
 if(!g.boundingBox)g.computeBoundingBox();
 const box=g.boundingBox!.clone().applyMatrix4(m);
 if(box.min.y>.026||box.max.y<-.026)return;
 for(let k=0;k<len;k+=3){
  a.fromBufferAttribute(p,ix?ix.getX(k):k).applyMatrix4(m);b.fromBufferAttribute(p,ix?ix.getX(k+1):k+1).applyMatrix4(m);c.fromBufferAttribute(p,ix?ix.getX(k+2):k+2).applyMatrix4(m);
  if(Math.max(Math.abs(a.y),Math.abs(b.y),Math.abs(c.y))>.026)continue;
  const cross=(b.x-a.x)*(-c.z+a.z)-(-b.z+a.z)*(c.x-a.x);if(Math.abs(cross)<1e-8)continue;
  const t:Tri=[a.x,-a.z,b.x,-b.z,c.x,-c.z];
  for(let x=Math.floor(Math.min(t[0],t[2],t[4])/tile);x<=Math.floor(Math.max(t[0],t[2],t[4])/tile);x++)
   for(let z=Math.floor(Math.min(t[1],t[3],t[5])/tile);z<=Math.floor(Math.max(t[1],t[3],t[5])/tile);z++){
    const key=x+','+z,row=triangles.get(key)??[];row.push(t);triangles.set(key,row);
   }
 }
}
function visible(e:number,n:number){
 const row=triangles.get(Math.floor(e/tile)+','+Math.floor(n/tile))??[];
 return row.some(t=>{const [x,y,bx,by,cx,cy]=t,d=(by-cy)*(x-cx)+(cx-bx)*(y-cy);const u=((by-cy)*(e-cx)+(cx-bx)*(n-cy))/d,v=((cy-y)*(e-cx)+(x-cx)*(n-cy))/d;return Math.min(u,v,1-u-v)>=-1e-7;});
}
try{
 room.group.traverse((m:any)=>{
  if(!m.isMesh||!shown(m)||m===room.water||m===room.liftPlate||descendant(m,room.ferry?.group))return;
  if(Array.isArray(m.material))throw Error('unexpected multi-material original bank mesh '+m.name);
  const pump=descendant(m,room.pumpHouse?.group);
  if(m.name==='town-c2-r30-terrace/live-waterline'||m.name.endsWith('/wet')){skippedDynamic+=m.isInstancedMesh?m.count:1;return;}
  const geo=originalGeometry(m.geometry);
  for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
   if(m.isInstancedMesh)m.getMatrixAt(i,identity);else identity.identity();
   const original=m.matrixWorld.clone().multiply(identity),v=point.setFromMatrixPosition(original),n=-v.z;
   if(!pump&&n<96&&n>=24.5&&Math.abs(v.x)<=14&&which==='near'&&n>=90){floorTriangles(m.geometry,original);seamCount++;continue;}
   // The original bank ends at the river. Riverbed and bypass have a later,
   // separately authenticated owner; do not bake their water-dependent S.
   if(pump){if(which==='near'){floorTriangles(m.geometry,original);pumpCount++;}continue;}
   if(which==='near'?(n<96||n>=128):(n<146||n>199))continue;
   const matrix=original.multiply(geo.scale);
   if(m.instanceColor)m.getColorAt(i,colour);else colour.setRGB(1,1,1);
   const key=geo.key+'|'+m.material.uuid+'|'+!!m.instanceColor;
   let batch=batches.get(key);
   if(!batch){
    const src=m.material,mat=src.isMeshStandardMaterial?src.clone():new MeshStandardMaterial({name:src.name,color:src.color,map:src.map,roughness:1,metalness:0,side:src.side,opacity:src.opacity,transparent:src.transparent,alphaTest:src.alphaTest});
    batch={geometry:geo.geometry,material:mat,matrices:[],colors:[],hasColor:!!m.instanceColor};batches.set(key,batch);
   }
   batch.matrices.push(matrix);batch.colors.push(colour.clone());floorTriangles(geo.geometry,matrix);count++;
  }
 });
 for(const batch of batches.values()){
  const mesh=new InstancedMesh(batch.geometry,batch.material,batch.matrices.length);mesh.name='original-'+which+'-bank/batch-'+capture.children.length;
  batch.matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);if(batch.hasColor)mesh.setColorAt(i,batch.colors[i]!)});mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();capture.add(mesh);
 }
 capture.updateMatrixWorld(true);const bounds=new Box3().setFromObject(capture);assert(count>0);
 const asset=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true}) as ArrayBuffer);
 const j=JSON.parse(asset.subarray(20,20+asset.readUInt32LE(12)).toString());
 assert(j.images?.length&&j.images.every((x:any)=>x.bufferView!==undefined&&!x.uri));
 const decoded=j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
 assert.equal(decoded,count);
 let colored=0;for(const node of j.nodes){const attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes;if(attrs?._COLOR_0!==undefined){const v=j.accessors[attrs._COLOR_0];assert.equal(v.componentType,5126);assert.equal(v.type,'VEC3');assert.equal(v.count,j.accessors[attrs.TRANSLATION].count);colored+=v.count;}}
 assert.equal(colored,[...batches.values()].filter(b=>b.hasColor).reduce((n,b)=>n+b.matrices.length,0));
 const pin={uri:root+'bank.glb',bytes:asset.length,sha256:hash(asset),gitBlob:createHash('sha1').update('blob '+asset.length+'\0').update(asset).digest('hex'),kind:'V'};
 // Conservative dry cell coverage at .4m source capsule. Use 20 cm cells
 // with centre+four corners and swept 3.2m headroom for ordinary jump.
 const step=.2,x0=which==='near'?-48:-66,n0=which==='near'?95.9:146.3,nx=which==='near'?480:660,nz=which==='near'?159:257;
 const grid={step,x0,n0,nx,nz,encoding:'inclusive-ranges-centimetres',rows:[] as number[][]};
 const probes=[[-step/2,-step/2],[step/2,-step/2],[-step/2,step/2],[step/2,step/2],[0,0]];
 let cells=0,jumpCells=0;
 for(let y=0;y<nz;y++){
  const n=n0+(y+.5)*step,row:number[]=[];
  for(let x=0;x<nx;x++){
   const e=x0+(x+.5)*step;
   if(which==='near'&&priorOwn(e,n))continue;
   if(!probes.every(([dx,dn])=>room.canStand(e+dx,n+dn,.4,1.8)&&(which==='near'&&priorOwn(e+dx,n+dn)||visible(e+dx,n+dn))))continue;
   const cm=probes.every(([dx,dn])=>room.canStand(e+dx,n+dn,.4,3.2))?320:180;
   if(cm===320)jumpCells++;cells++;
   if(row.length&&row[row.length-1]===cm&&row[row.length-2]===x-1)row[row.length-2]=x;else row.push(x,x,cm);
  }grid.rows.push(row);
 }
 const has=(e:number,n:number)=>{if(which==='near'&&priorOwn(e,n))return true;const i=Math.floor((e-x0)/step+1e-9),y=Math.floor((n-n0)/step+1e-9),r=grid.rows[y]??[];return i>=0&&i<nx&&r.some((a,k)=>k%3===0&&a<=i&&r[k+1]!>=i);};
 const from=which==='near'?95.8:148,to=which==='near'?126:197.4;
 for(let k=0;k<=Math.round((to-from)/.05);k++){const n=from+k*.05;assert(has(0,n),'centre route unsupported '+n);}
 assert(has(0,to),'endpoint unsupported');
 if(which==='far')console.log('U_FAR_END '+JSON.stringify([197.35,197.4,197.45,197.5,197.55,197.6].map(n=>({n,source:room.canStand(0,n,.27,1.8),grid:has(0,n)}))));
 const roles=which==='near'?['journal','pump','open-cover','strike-blockage','reset-lever'].map(role=>{const p=pumpHouseActionFootAt(c2PumpHouseFixtureSceneSite,role as any);return {role,point:p,source:room.canStand(p.east,p.north,.4,1.8),grid:has(p.east,p.north)}}):[];
 // Fine source capsule grid around the real repair controls. It replaces the
 // coarse cell there; the ordinary player radius is .27m, with extra margin
 // for the entire .05m cell, not an exception to native collision.
 const fine=which==='near'?{step:.05,x0:-38,n0:112,nx:240,nz:240,encoding:'inclusive-ranges-centimetres',rows:[] as number[][]}:undefined;
 let fineCells=0;
 if(fine){
  for(let y=0;y<fine.nz;y++){
   const row:number[]=[],n=fine.n0+(y+.5)*fine.step;
   for(let x=0;x<fine.nx;x++){
    const e=fine.x0+(x+.5)*fine.step;
    if(!room.canStand(e,n,.31,1.8)||!visible(e,n))continue;
    const cm=room.canStand(e,n,.31,3.2)?320:180;fineCells++;
    if(row.length&&row[row.length-1]===cm&&row[row.length-2]===x-1)row[row.length-2]=x;else row.push(x,x,cm);
   }fine.rows.push(row);
  }
  for(const r of roles){
   const {east:e,north:n}=r.point,i=Math.floor((e-fine.x0)/fine.step+1e-9),z=Math.floor((n-fine.n0)/fine.step+1e-9),row=fine.rows[z]??[];
   const exact=room.canStand(e,n,.27,1.8);
   const refined=row.some((a,k)=>k%3===0&&a<=i&&row[k+1]!>=i);
   Object.assign(r,{sourceRadius27:exact,refined});assert(exact&&refined,'original pump foot not certified '+r.role);
  }
 }
 let pumpPin:undefined|{uri:string;bytes:number;sha256:string;gitBlob:string;kind:'V'};
 if(which==='near'){
  const pump=room.pumpHouse!.group,converted=new Map<any,MeshStandardMaterial>();
  pump.traverse((m:any)=>{if(!m.isMesh||!m.material?.isMeshLambertMaterial)return;let mat=converted.get(m.material);if(!mat){const src=m.material;mat=new MeshStandardMaterial({name:src.name,color:src.color,map:src.map,roughness:1,metalness:0,side:src.side,opacity:src.opacity,transparent:src.transparent,alphaTest:src.alphaTest});converted.set(src,mat);}m.material=mat;});
  const p=Buffer.from(await new GLTFExporter().parseAsync(pump,{binary:true,onlyVisible:false}) as ArrayBuffer);
  const pj=JSON.parse(p.subarray(20,20+p.readUInt32LE(12)).toString());
  for(const name of ['pump-mechanical-hand-crank','pump-removable-maintenance-lid','pump-blockage-stones','pump-reset-iron-lever','pump-pressure-needle','pump-water-ruler-moving-pointer','pump-gallery-live-water-surface'])assert(pj.nodes.some((n:any)=>n.name===name),'missing original pump control '+name);
  assert(pj.images?.length&&pj.images.every((x:any)=>x.bufferView!==undefined&&!x.uri));
  pumpPin={uri:root+'pump.glb',bytes:p.length,sha256:hash(p),gitBlob:createHash('sha1').update('blob '+p.length+'\\0').update(p).digest('hex'),kind:'V'};
  const packed=deflateRawSync(p,{level:9}).toString('base64');
  console.log('U_PUMP '+JSON.stringify({pin:pumpPin,compressedChars:packed.length,meshCount:pj.meshes.length}));
  if(process.argv.includes('--asset'))console.log('U_PUMP_COMPRESSED '+packed);
  for(const mat of converted.values())mat.dispose();
 }
 const data=JSON.stringify({schema:1,authority:'none',scope:which,frame,priorSupportSha256:originalGalleryPins.support.sha256,visual:{uri:pin.uri,bytes:pin.bytes,sha256:pin.sha256,kind:'V'},grid,...(fine?{fine}: {}),...(pumpPin?{pump:{uri:pumpPin.uri,bytes:pumpPin.bytes,sha256:pumpPin.sha256,kind:pumpPin.kind}}:{})});
 const compressed=deflateRawSync(asset,{level:9}).toString('base64');
 console.log('U_BANK '+JSON.stringify({which,visual:pin,support:{uri:root+'support.json',bytes:Buffer.byteLength(data),sha256:hash(data)},compressedChars:compressed.length,colored,cells,fineCells,jumpCells,count,meshCount:j.meshes.length,images:j.images.length,seamCount,pumpCount,skippedDynamic,bounds:[bounds.min.toArray(),bounds.max.toArray()],roles}));
 if(process.argv.includes('--asset'))console.log('U_COMPRESSED '+compressed);
 if(process.argv.includes('--support'))console.log('U_SUPPORT '+data);
}finally{for(const b of batches.values())b.material.dispose();unit.dispose();room.dispose()}
