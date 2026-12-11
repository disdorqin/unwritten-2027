/** Reuse original middle river shell, exposed bed and moving water plane.
 * Bake source-certified high/low capsule masks in the uncovered bank gap.
 * Export bytes to stdout, not to an alternate project or temp asset tree. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire as nodeRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {readFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {Box3,Color,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {c2PumpHouseFixtureSceneSite as site} from '../voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter';
import {pumpHouseActionFootAt} from '../voxel-tavern/town-blockout/underground-pump-house-scene';
import {secondMineBed} from '../../src/shared/underground-second-mine-layout';
import {secondMineWorldFrame as frame} from '../../src/shared/underground-second-mine-presence-domain';
import {originalRiverBankPins} from '../../src/client/engine/world/original-river-banks';
const require=nodeRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
class Canvas{width=1;height=1;data!:Uint8Array;getContext(){return {putImageData:(im:any)=>{this.data=im.data},translate(){},scale(){}}}async convertToBlob(){return new Blob([PNG.sync.write({width:this.width,height:this.height,data:Buffer.from(this.data)})],{type:'image/png'})}}
class Reader{result:any;onloadend?:()=>void;readAsArrayBuffer(b:Blob){b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.()})}}
Object.assign(globalThis,{FileReader:Reader,OffscreenCanvas:Canvas,ImageData:class{constructor(public data:Uint8Array,public width:number,public height:number){}}});
const base='/models/world-v4/legacy/original-river-center-r1/',hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
for(const bank of Object.values(originalRiverBankPins)){assert.equal(hash(readFileSync('public'+bank.visual.uri)),bank.visual.sha256);assert.equal(hash(readFileSync('public'+bank.support.uri)),bank.support.sha256);}
const room=createSecondMineScene({pumpHouse:{readAcceptedWater:()=>undefined,host:{site,supportsSite:s=>s.domainId===site.domainId&&s.east===site.east&&s.north===site.north,supportsActionFoot:(role,p)=>{const q=pumpHouseActionFootAt(site,role);return Math.hypot(p.east-q.east,p.north-q.north,p.height-q.height)<.001}}}});
assert.equal(room.pumpHouse?.stats().mountKind,'ready');
room.setRiverState('high');room.group.updateMatrixWorld(true);
const shell=new Group();shell.name='original-river-center-shell';
const mats=new Map<any,MeshStandardMaterial>(),mx=new Matrix4(),p=new Vector3(),color=new Color(),a=new Vector3(),b=new Vector3(),c=new Vector3();
function mat(m:any){if(m.isMeshStandardMaterial)return m;let v=mats.get(m);if(!v){v=new MeshStandardMaterial({name:m.name,color:m.color,map:m.map,roughness:1,metalness:0,side:m.side,opacity:m.opacity,transparent:m.transparent,alphaTest:m.alphaTest});mats.set(m,v);}return v;}
function desc(o:any,parent:any){for(let n=o;n;n=n.parent)if(n===parent)return true;return false}
function shown(o:any){for(let n=o;n;n=n.parent)if(n.visible===false)return false;return true}
type Tri=[number,number,number,number,number,number,number,number,number];
const tris=new Map<string,Tri[]>(),tile=4;
function floor(m:any,matrix:Matrix4){
 const g=m.geometry;if(!g.boundingBox)g.computeBoundingBox();
 const box=g.boundingBox.clone().applyMatrix4(matrix);
 if(box.min.y>.026||box.max.y<-.726||-box.max.z>147||-box.min.z<111)return;
 const v=g.getAttribute('position'),ix=g.index,len=ix?.count??v.count;
 for(let i=0;i<len;i+=3){a.fromBufferAttribute(v,ix?ix.getX(i):i).applyMatrix4(matrix);b.fromBufferAttribute(v,ix?ix.getX(i+1):i+1).applyMatrix4(matrix);c.fromBufferAttribute(v,ix?ix.getX(i+2):i+2).applyMatrix4(matrix);
  if([a,b,c].some(q=>q.y>.026||q.y<-.726))continue;
  const t:Tri=[a.x,-a.z,a.y,b.x,-b.z,b.y,c.x,-c.z,c.y];
  const cross=(t[3]-t[0])*(t[7]-t[1])-(t[6]-t[0])*(t[4]-t[1]);if(Math.abs(cross)<1e-8)continue;
  for(let x=Math.floor(Math.min(t[0],t[3],t[6])/tile);x<=Math.floor(Math.max(t[0],t[3],t[6])/tile);x++)for(let z=Math.floor(Math.min(t[1],t[4],t[7])/tile);z<=Math.floor(Math.max(t[1],t[4],t[7])/tile);z++){const key=x+','+z,r=tris.get(key)??[];r.push(t);tris.set(key,r);}
 }
}
function visible(e:number,n:number,h:number){
 return (tris.get(Math.floor(e/tile)+','+Math.floor(n/tile))??[]).some(t=>{const [x,y,zh,bx,by,bh,cx,cy,ch]=t,d=(by-cy)*(x-cx)+(cx-bx)*(y-cy),u=((by-cy)*(e-cx)+(cx-bx)*(n-cy))/d,v=((cy-y)*(e-cx)+(x-cx)*(n-cy))/d,w=1-u-v;return Math.min(u,v,w)>=-1e-7&&Math.abs(u*zh+v*bh+w*ch-h)<=.026;});
}
let instances=0,bedMeshes=0;
try{
 room.group.traverse((m:any)=>{
  if(!m.isMesh||!shown(m)||m===room.water||m===room.liftPlate||desc(m,room.ferry?.group)||desc(m,room.pumpHouse?.group)||m.name.endsWith('/wet')||m.name==='town-c2-r30-terrace/live-waterline')return;
  const selected:{matrix:Matrix4;color?:Color}[]=[];
  const bed=!m.isInstancedMesh&&m.geometry.type==='BufferGeometry'&&m.parent===room.group;
  if(bed)bedMeshes++;
  for(let i=0;i<(m.isInstancedMesh?m.count:1);i++){
   if(m.isInstancedMesh)m.getMatrixAt(i,mx);else mx.identity();
   const matrix=m.matrixWorld.clone().multiply(mx),n=-p.setFromMatrixPosition(matrix).z;
   floor(m,matrix);
   if(!bed&&(n<128||n>=146))continue;
   if(m.instanceColor)m.getColorAt(i,color);
   selected.push({matrix,...(m.instanceColor?{color:color.clone()}:{})});
  }
  if(!selected.length)return;
  if(bed){const clone=m.clone();clone.material=mat(m.material);clone.matrix.copy(selected[0]!.matrix);clone.matrixAutoUpdate=false;shell.add(clone);instances++;return;}
  const clone=new InstancedMesh(m.geometry,mat(m.material),selected.length);clone.name=m.name||'original-river-batch-'+shell.children.length;
  selected.forEach((s,i)=>{clone.setMatrixAt(i,s.matrix);if(s.color)clone.setColorAt(i,s.color)});clone.instanceMatrix.needsUpdate=true;if(clone.instanceColor)clone.instanceColor.needsUpdate=true;clone.computeBoundingBox();clone.computeBoundingSphere();shell.add(clone);instances+=selected.length;
 });
 assert.equal(bedMeshes,3);assert(instances>3);
 const w=room.water.clone();w.name='original-dark-river-water-plane';w.position.y=0;w.updateMatrix();
 const exporter=new GLTFExporter();
 const make=async(o:any,name:string)=>{
  const data=Buffer.from(await exporter.parseAsync(o,{binary:true,onlyVisible:true}) as ArrayBuffer),j=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
  assert.equal(data.toString('ascii',0,4),'glTF');assert((j.images??[]).every((x:any)=>x.bufferView!==undefined&&!x.uri));
  return {data,j,pin:{uri:base+name+'.glb',bytes:data.length,sha256:hash(data),kind:'V',gitBlob:createHash('sha1').update('blob '+data.length).update(Buffer.from([0])).update(data).digest('hex')}};
 };
 const s=await make(shell,'shell'),water=await make(w,'water');
 const count=s.j.nodes.reduce((n:number,x:any)=>n+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?s.j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);assert.equal(count,instances);
 // The exact ownership boundary matches the previous near/far cells.
 // No duplicated floor source and no blanket bypass rectangle.
 const grids:{kind:string;step:number;x0:number;n0:number;nx:number;nz:number;rows:number[][];cells:number}[]=[];
 for(const [kind,step,x0,n0,nx,nz] of [['gap',.1,-48,127.7,1040,186],['near-bypass',.1,48,112,80,157]] as const){
  const rows:number[][]=[];let cells=0;
  const levels=['high','low'] as const;
  const result=levels.map(()=>new Uint8Array(nx*nz));
  for(const [k,level] of levels.entries()){
   room.setRiverState(level);
   for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const e=x0+(i+.5)*step,n=n0+(j+.5)*step;
    const probes=[[0,0],[-.05,-.05],[-.05,.05],[.05,-.05],[.05,.05]];
    if(!probes.every(([de,dn])=>{const x=e+de!,y=n+dn!,h=room.floor(x,y);return h!==undefined&&room.canStand(x,y,.35,1.8)&&visible(x,y,h)}))continue;
    result[k]![j*nx+i]=probes.every(([de,dn])=>room.canStand(e+de!,n+dn!,.35,3.2))?32:18;
   }
  }
  for(let j=0;j<nz;j++){
   const row:number[]=[];for(let i=0;i<nx;i++){
    const hi=result[0]![j*nx+i]!,low=result[1]![j*nx+i]!;
    if(!hi&&!low)continue;const code=hi*100+low;cells++;
    if(row.length&&row[row.length-1]===code&&row[row.length-2]===i-1)row[row.length-2]=i;else row.push(i,i,code);
   }rows.push(row);
  }grids.push({kind,step,x0,n0,nx,nz,rows,cells});
 }
 function cell(e:number,n:number,low:boolean){for(const g of grids){const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);if(i<0||i>=g.nx||j<0||j>=g.nz)continue;const r=g.rows[j]!;for(let k=0;k<r.length;k+=3)if(r[k]!<=i&&i<=r[k+1]!)return low?r[k+2]!%100:Math.floor(r[k+2]!/100);}return 0;}
 const lowGaps:number[]=[];
 for(let j=0;j<186;j++){const n=127.7+(j+.5)*.1;assert(cell(51.5,n,false),'high dry bypass '+n);if(!cell(0,n,true))lowGaps.push(n);if(n>128.4&&n<145.6)assert(!cell(0,n,false),'flooded shortcut');}
 // Source doorway begins inside the bank, not on the exterior edge N112.
 for(let j=8;j<157;j++)assert(cell(51.5,112+(j+.5)*.1,false),'near bypass '+j);
 for(let e=48.05;e<51.5;e+=.1)assert(cell(e,112.8,false),'near bypass lateral '+e);
 assert.deepEqual(lowGaps.map(n=>Math.round(n*100)),[12825,12835,14565,14575]);
 console.log('U_LOW_GAPS '+JSON.stringify(lowGaps));
 const vp=(p:any)=>({uri:p.uri,bytes:p.bytes,sha256:p.sha256,kind:p.kind});
 const data=JSON.stringify({schema:1,authority:'none',frame,nearSupportSha:originalRiverBankPins.near.support.sha256,farSupportSha:originalRiverBankPins.far.support.sha256,visual:vp(s.pin),water:vp(water.pin),encoding:'inclusive-ranges-high-low-decimetres',grids});
 const packed=(b:Buffer)=>deflateRawSync(b,{level:9}).toString('base64');
 console.log('U_CENTER '+JSON.stringify({shell:s.pin,water:water.pin,support:{uri:base+'support.json',bytes:Buffer.byteLength(data),sha256:hash(data)},instances,bedMeshes,meshes:s.j.meshes.length,images:s.j.images?.length??0,cells:grids.map(g=>({kind:g.kind,cells:g.cells})),shellChars:packed(s.data).length,waterChars:packed(water.data).length}));
 if(process.argv.includes('--asset')){console.log('U_SHELL '+packed(s.data));console.log('U_WATER '+packed(water.data));}
 if(process.argv.includes('--support'))console.log('U_SUPPORT '+data);
}finally{for(const m of mats.values())m.dispose();room.dispose()}
