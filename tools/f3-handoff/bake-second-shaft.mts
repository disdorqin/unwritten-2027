import {mkdirSync,writeFileSync} from 'node:fs';import {createRequire} from 'node:module';import {dirname,join} from 'node:path';import {createHash} from 'node:crypto';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {BufferAttribute,MeshStandardMaterial,Group,InstancedMesh,Mesh,Matrix4,Color,Vector3,Quaternion,Raycaster,DoubleSide} from 'three';import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {mountR30InterlayerLift,r30InterlayerLiftSite as site,splitR30LiftAperture} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {secondMineWorldFrame as f,secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}} async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const travelReview=process.argv.includes('--travel-review');
const scratch=process.env.DEVSPACE_MANAGED_TEMP;if(travelReview&&!scratch)throw Error('travel review requires managed scratch');
const out=travelReview?join(scratch!,'evidence'):'public/models/world-v4/legacy/original-second-shaft-arrival-r1';mkdirSync(out,{recursive:true});const dir='/models/world-v4/legacy/original-second-shaft-arrival-r1/';
let opened=false;const room=createSecondMineScene({liftAperture:{site:{lower:site.aperture.lower,height:0,ceiling:5},readOpen:()=>opened,split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN}).map(v=>({minE:v.minX,maxE:v.maxX,minN:v.minZ,maxN:v.maxZ}))}});
if(!room.liftPlate)throw Error('native aperture unavailable');const parent=new Group(),lift=mountR30InterlayerLift(parent);lift.showDomain(site.lower.domainId);parent.updateMatrixWorld(true);room.group.updateMatrixWorld(true);
const inv=new Matrix4().compose(new Vector3(f.east,f.height,-f.north),new Quaternion().setFromAxisAngle(new Vector3(0,1,0),f.yaw),new Vector3(1,1,1)).invert();
const captures:Record<string,Group>={station:new Group(),plate:new Group(),cage:new Group()};let count=0;
function capture(g:any,basis:Matrix4,filter:boolean,cage=false){g.traverse((m:any)=>{if(!m.isMesh||m.visible===false||Array.isArray(m.material))return;const dst=cage?captures.cage:m===room.liftPlate?captures.plate:captures.station;const n=m.isInstancedMesh?m.count:1,ms:Matrix4[]=[],cs:Color[]=[];
 for(let i=0;i<n;i++){const o=new Matrix4();if(m.isInstancedMesh)m.getMatrixAt(i,o);const x=basis.clone().multiply(m.matrixWorld).multiply(o),v=new Vector3().setFromMatrixPosition(x);if(filter&&(Math.abs(v.x)>7||-v.z<-.75||-v.z>24.5))continue;ms.push(x);const col=new Color(1,1,1);if(m.instanceColor)m.getColorAt(i,col);cs.push(col)}
 if(!ms.length)return;const parts=ms.map((matrix,i)=>{const g=m.geometry.clone();g.applyMatrix4(matrix);const orig=g.getAttribute('color'),col=new Uint8Array(3*g.getAttribute('position').count);for(let v=0;v<col.length/3;v++){
 const c=cs[i].clone();if(orig)c.multiply(new Color(orig.getX(v),orig.getY(v),orig.getZ(v)));col.set(c.toArray().map(n=>Math.round(Math.max(0,Math.min(1,n))*255)),v*3)}g.setAttribute('color',new BufferAttribute(col,3,true));return g});
 const mat=m.material.isMeshLambertMaterial?new MeshStandardMaterial({color:m.material.color,map:m.material.map,roughness:1,metalness:0,side:m.material.side}):m.material.clone();mat.vertexColors=true;
 const merged=mergeGeometries(parts,false);if(!merged)throw Error('incompatible native vertices');const mesh=new Mesh(merged,mat);mesh.name=m.name||'original-entry-chamber';dst.add(mesh);parts.forEach(x=>x.dispose());count+=ms.length;
})}
if(travelReview){
 const cue=lift.present({id:1,linkId:'mine1-mine2-lift',riderId:'offline-art-only',fromDomain:site.upper.domainId,toDomain:site.lower.domainId,departedAt:0,travelMs:25000},12500,true);
 if(!cue||cue.arrived||!lift.bore.visible||!lift.cage.visible||lift.doors.some(d=>Math.abs(d.rotation.y)>1e-8))throw Error('original closed travel art unavailable');
 parent.updateMatrixWorld(true);
 capture(lift.bore,inv,false);
 capture(lift.cage,new Matrix4().makeTranslation(0,site.lower.foot.height-cue.height,0).multiply(inv),false,true);
 const rows=[];
 for(const [id,g] of [['bore',captures.station],['travel-cage',captures.cage]] as const){
  g.updateMatrixWorld(true);const b=Buffer.from(await new GLTFExporter().parseAsync(g,{binary:true}) as ArrayBuffer);
  const json=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());if(!json.meshes?.length||b.length>512*1024)throw Error('travel V budget');
  writeFileSync(join(out,id+'.glb'),b);rows.push({id,uri:dir+id+'.glb',bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),meshes:json.meshes.length});
 }
 const manifest={schema:1,authority:'none',source:'original mountR30InterlayerLift',depth:site.depth,clockMs:25000,frame:f,upper:site.upper.foot,lower:site.lower.foot,pins:rows,capturedParts:count};
 writeFileSync(join(out,'travel-review.json'),JSON.stringify(manifest)+'\n');console.log(JSON.stringify(manifest));lift.dispose();room.dispose();process.exit(0);
}
capture(room.group,new Matrix4(),true);capture(lift.lower,inv,false);
// Export the original stationary DOWN arrival pose; this offline geometry sample has no ledger or gameplay authority.
lift.present({id:1,linkId:'mine1-mine2-lift',riderId:'offline-art-only',fromDomain:site.upper.domainId,toDomain:site.lower.domainId,departedAt:0,travelMs:25000},25000,true);
parent.updateMatrixWorld(true);capture(lift.cage,inv,false,true);
const pin=(name:string,bytes:Buffer)=>({uri:dir+name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
const pins:any={};for(const [id,group] of Object.entries(captures)){group.updateMatrixWorld(true);const b=Buffer.from(await new GLTFExporter().parseAsync(group,{binary:true}) as ArrayBuffer);writeFileSync(out+'/'+id+'.glb',b);pins[id]=pin(id+'.glb',b)}
// Conservative local cells require standing clearance below the closed roof, docked cage blockers and visible physical floor.
const rays=new Raycaster(),g=captures.station;const corners=[[-.05,-.05],[.05,-.05],[-.05,.05],[.05,.05],[0,0]];
function ray(e:number,n:number){rays.set(new Vector3(e,.25,-n),new Vector3(0,-1,0));return rays.intersectObjects(g.children,true).some(h=>Math.abs(h.point.y)<.026)}
const grid={step:.1,x0:-1.8,n0:.05,nx:36,nz:55,rows:[] as number[][]};for(let j=0;j<grid.nz;j++){const row:number[]=[];for(let i=0;i<grid.nx;i++){
 const x=grid.x0+(i+.5)*grid.step,n=grid.n0+(j+.5)*grid.step;
 const ok=corners.every(([dx,dn])=>{const e=x+dx,z=n+dn,p=secondMineToWorld({east:e,north:z,height:0});return room.canStand(e,z,.4,1.8)&&!lift.blocks(site.lower.domainId,p,.4)&&ray(e,z)});if(ok)row.push(i)}grid.rows.push(row);}
opened=true;if(!room.syncLiftAperture()||room.liftPlate.visible)throw Error('original roof did not open');opened=false;if(room.syncLiftAperture()||!room.liftPlate.visible)throw Error('original roof did not close');
const buf=Buffer.from(JSON.stringify({schema:1,frame:f,upper:site.upper.foot,lower:site.lower.foot,visuals:pins,grid,capturedParts:count}));writeFileSync(out+'/support.json',buf);console.log(JSON.stringify({support:pin('support.json',buf),visuals:pins,capturedParts:count,cells:grid.rows.flat().length}));lift.dispose();room.dispose();
