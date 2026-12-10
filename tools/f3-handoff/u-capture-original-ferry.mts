/** Original single-pole ferry geometry, in its exact authored boat-local frame.
 * Read-only exporter; outputs immutable bytes for the existing asset pipeline. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {Group,MeshStandardMaterial} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mountTownC2R30Ferry} from '../voxel-tavern/town-blockout/town-c2-r30-ferry';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const root=new Group(),ferry=mountTownC2R30Ferry({parent:root});
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const materials=new Map<any,MeshStandardMaterial>();
try{
 const initial=ferry.sync('middle');assert.equal(initial.state,'near-docked');
 assert(ferry.syncAccepted({state:'near-docked',progress:0,revision:1}));
 const boat=ferry.boat;boat.position.set(0,0,0);boat.updateMatrixWorld(true);
 let instances=0;
 boat.traverse((m:any)=>{
  if(!m.isMesh)return;
  instances+=m.isInstancedMesh?m.count:1;
  if(m.material.isMeshLambertMaterial){let mat=materials.get(m.material);if(!mat){mat=new MeshStandardMaterial({name:m.material.name,color:m.material.color,map:m.material.map,roughness:1,metalness:0,side:m.material.side});materials.set(m.material,mat);}m.material=mat;}
 });
 const asset=Buffer.from(await new GLTFExporter().parseAsync(boat,{binary:true,onlyVisible:true}) as ArrayBuffer);
 assert.equal(asset.toString('ascii',0,4),'glTF');
 const j=JSON.parse(asset.subarray(20,20+asset.readUInt32LE(12)).toString());
 assert(j.images?.length&&j.images.every((i:any)=>i.bufferView!==undefined&&!i.uri));
 assert(j.nodes.some((n:any)=>n.name==='single-pole-ferry/pole-pivot'));
 assert(j.nodes.some((n:any)=>n.name==='single-pole-ferry/lantern'));
 const captured=j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);
 assert.equal(captured,instances);
 console.log('U_FERRY '+JSON.stringify({uri:'/models/world-v4/legacy/original-river-ferry-r1/ferry.glb',bytes:asset.length,sha256:hash(asset),gitBlob:createHash('sha1').update('blob '+asset.length+'\0').update(asset).digest('hex'),instances,meshes:j.meshes.length,images:j.images.length,sourceStats:initial}));
 if(process.argv.includes('--asset'))console.log('U_ASSET '+asset.toString('base64'));
}finally{ferry.dispose();for(const mat of materials.values())mat.dispose()}
