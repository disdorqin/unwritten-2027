/** Export exact R30 palace source, retaining instance colour and closed/open
 * leaf hierarchy. Offline source survey; stdout only, no entry authority. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {deflateRawSync} from 'node:zlib';
import {Box3,Color,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createTownC2R30DeepBridge} from '../voxel-tavern/town-blockout/town-c2-r30-deep-bridge';
import {mountR30PalaceCa02Props} from '../voxel-tavern/town-blockout/town-c-r30-palace-ca02-props';
import {mountR30PalacePatternPractice} from '../voxel-tavern/town-blockout/town-c-r30-palace-pattern-practice';
import {r30DeepFrames} from '../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const which=process.argv.find(s=>s.startsWith('--sector='))?.slice(9)??'0';
const base='/models/world-v4/legacy/original-palace-r1/',hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const frame=r30DeepFrames.minus190,localFrame={...frame,yaw:0,worldOffset:{east:0,north:0,height:0}};
let open=false;
const bridge=createTownC2R30DeepBridge({readVaultOpen:()=>open,readGuardian:()=>undefined}),scene=bridge.mountLayer('minus190',frame)!;assert(scene);
const props=mountR30PalaceCa02Props(scene.group,localFrame,scene.passageLocal),practice=mountR30PalacePatternPractice(scene.group,localFrame,scene.passageLocal);
assert(props.kind==='ready'&&practice.kind==='ready');
const converted=new Map<any,MeshStandardMaterial>(),mat=(m:any)=>{
 if(m.isMeshStandardMaterial||m.isMeshBasicMaterial)return m;assert(m.isMeshLambertMaterial,m.type);
 let v=converted.get(m);if(!v){v=new MeshStandardMaterial({name:m.name,color:m.color,map:m.map,roughness:1,metalness:0,side:m.side,emissive:m.emissive,emissiveIntensity:m.emissiveIntensity,emissiveMap:m.emissiveMap,opacity:m.opacity,transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:m.depthWrite,vertexColors:m.vertexColors,flatShading:m.flatShading});converted.set(m,v);}return v;
};
const dynamicNames=['palace-vault-blind-backing','r30-vault-interior','u11-vault-door-leaves','u11-vault-original-dressing','vault-guardian'];
const parentDynamic=(o:any)=>{for(let p=o;p;p=p.parent)if(dynamicNames.includes(p.name))return true;return false;};
const shown=(o:any)=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true};
try{
 if(which==='support'){
  // Survey independent of the guardian's moving capsule; its live footprint
  // is evaluated separately in the client with the same original rule.
  const b=createTownC2R30DeepBridge({readVaultOpen:()=>open}),s=b.mountLayer('minus190',frame)!;
  try{
   const x0=-22.2,n0=0,step=.2,nx=222,nz=835,rows:number[][]=[];
   let closedCells=0,openCells=0;
   const states:number[][]=[];
   for(const state of [false,true]){
    open=state;s.sync();const values:number[]=[];
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
     const e=x0+(i+.5)*step,n=n0+(j+.5)*step,p=s.passageLocal(e,n,.42,1.8);
     let code=0;
     if(p&&!props.blocks(e,n,p.floor,.42,1.8)){
      const expected=n<1?0:-Math.min(Math.floor(n),16)*.15;assert(Math.abs(p.floor-expected)<1e-6);
      code=s.passageLocal(e,n,.42,3.2)&&!props.blocks(e,n,p.floor,.42,3.2)?32:18;
     }
     values.push(code);
    }
    states.push(values);
   }
   for(let j=0;j<nz;j++){
    const row:number[]=[];
    for(let i=0;i<nx;i++){
     const a=states[0]![j*nx+i]!,b=states[1]![j*nx+i]!;if(a)closedCells++;if(b)openCells++;
     assert(!a||b>=a,'opening reduced original static support');
     const code=a*100+b;if(!code)continue;
     if(row.length&&row[row.length-1]===code&&row[row.length-2]===i-1)row[row.length-2]=i;else row.push(i,i,code);
    }rows.push(row);
   }
   const data=JSON.stringify({schema:1,authority:'none',frame,encoding:'closed-open-decimetres',grid:{x0,n0,step,nx,nz,closedCells,openCells,rows}});
   const pin={uri:base+'support.json',bytes:Buffer.byteLength(data),sha256:hash(data)};
   console.log('U_PALACE '+JSON.stringify({which,pin,closedCells,openCells}));
   console.log('U_SUPPORT '+data);
  }finally{b.dispose();}
 }else{
  assert(['0','1','2','3','dynamic'].includes(which));
  scene.group.updateMatrixWorld(true);
  const capture=new Group();capture.name='original-palace-'+which;
  const mx=new Matrix4(),pos=new Vector3(),color=new Color(),counts=[0,0,0,0],bounds=new Box3();
  let staticCount=0;
  if(which==='dynamic'){
   for(const name of dynamicNames){
    const src=scene.group.getObjectByName(name);assert(src,name);const clone=src.clone(true);
    clone.matrix.copy(src.matrixWorld);clone.matrixAutoUpdate=false;clone.visible=true;
    clone.traverse((m:any)=>{if(m.isMesh)m.material=mat(m.material);});
    if(name==='vault-guardian'){
     const body=clone.children[0]!;body.name='guardian/body';
     const arms=body.children.filter(c=>c.type==='Group');assert.equal(arms.length,2);arms.forEach((c,i)=>c.name='guardian/arm-'+i);
    }
    capture.add(clone);
   }
  }
  scene.group.traverse((m:any)=>{
   if(!m.isMesh||parentDynamic(m)||!shown(m))return;assert(!Array.isArray(m.material));
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   const selected:{matrix:Matrix4;color?:Color}[]=[];
   for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
    if(m.isInstancedMesh)m.getMatrixAt(i,mx);else mx.identity();
    const matrix=m.matrixWorld.clone().multiply(mx),p=pos.setFromMatrixPosition(matrix),k=Math.max(0,Math.min(3,Math.floor(-p.z/40)));
    counts[k]++;staticCount++;
    if(String(k)!==which)continue;
    if(m.instanceColor)m.getColorAt(i,color);
    selected.push({matrix,...(m.instanceColor?{color:color.clone()}:{})});bounds.union(m.geometry.boundingBox.clone().applyMatrix4(matrix));
   }
   if(!selected.length)return;
   if(m.isInstancedMesh){
    const clone=new InstancedMesh(m.geometry,mat(m.material),selected.length);clone.name=m.name||'palace-batch-'+capture.children.length;
    selected.forEach((s,i)=>{clone.setMatrixAt(i,s.matrix);if(s.color)clone.setColorAt(i,s.color)});clone.instanceMatrix.needsUpdate=true;if(clone.instanceColor)clone.instanceColor.needsUpdate=true;clone.computeBoundingBox();clone.computeBoundingSphere();capture.add(clone);
   }else{
    const clone=m.clone(false);clone.name=m.name||'palace-piece-'+capture.children.length;clone.material=mat(m.material);clone.matrix.copy(selected[0]!.matrix);clone.matrixAutoUpdate=false;capture.add(clone);
   }
  });
  capture.updateMatrixWorld(true);if(which==='dynamic')bounds.setFromObject(capture);
  assert(!bounds.isEmpty());
  const asset=Buffer.from(await new GLTFExporter().parseAsync(capture,{binary:true,onlyVisible:which!=='dynamic'}) as ArrayBuffer);
  const j=JSON.parse(asset.subarray(20,20+asset.readUInt32LE(12)).toString()),decoded=j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
  if(which!=='dynamic')assert.equal(decoded,counts[Number(which)]);
  else for(const name of [...dynamicNames,'guardian/body','guardian/arm-0','guardian/arm-1','guardian/joint-left','guardian/ice-core','guardian/sweep-warning','guardian/throw-warning','vault/navigation-core'])assert(j.nodes.some((x:any)=>x.name===name),name);
  assert((j.images??[]).every((x:any)=>x.bufferView!==undefined&&!x.uri));
  const pin={uri:base+which+'.glb',bytes:asset.length,sha256:hash(asset),kind:'V',gitBlob:createHash('sha1').update('blob '+asset.length).update(Buffer.from([0])).update(asset).digest('hex')};
  const colors=j.nodes.reduce((n:number,x:any)=>n+(x.extensions?.EXT_mesh_gpu_instancing?.attributes?._COLOR_0===undefined?0:j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes._COLOR_0].count),0);
  console.log('U_PALACE '+JSON.stringify({which,pin,counts,staticCount,decoded,colors,meshes:j.meshes.length,images:j.images?.length??0,bounds:[bounds.min.toArray(),bounds.max.toArray()]}));
  if(process.argv.includes('--asset'))console.log('U_ASSET '+asset.toString('base64'));
  if(process.argv.includes('--packed'))console.log('U_PACKED '+deflateRawSync(asset,{level:9}).toString('base64'));
 }
}finally{practice.dispose();props.dispose();for(const m of converted.values())m.dispose();bridge.dispose()}
