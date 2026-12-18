/** The remaining original scenery.ts batches, excluding the 448 lamp
 * components owned by original-street-lamps. Frozen 3.6 source matrices.
 * No new terrain or snow inventory. Props retain original body-only S;
 * the original supply reducer is consumed as a read-only presentation port. */
import {Entity,Mesh,MeshInstance,StandardMaterial,Texture,PIXELFORMAT_SRGBA8,FILTER_LINEAR,ADDRESS_CLAMP_TO_EDGE,type Application} from 'playcanvas';
import frozen from './original-plaza-parts.json';
import {streetLampMeshData} from './original-street-lamps';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import {createMuseumLabelCanvas} from '../../../../tools/voxel-tavern/town-blockout/museum-label-canvas';
import {plazaSnowSupplySites,type PlazaSnowSupplySite} from '../../../../tools/voxel-tavern/town-blockout/plaza-snow-supply';
type Triple=readonly [number,number,number];
export type PlazaPiece={index:number;kind:'opaque'|'unlit';center:Triple;size:Triple;color:Triple;yaw:number};
const ground=12;
function decode(){
 const b=Uint8Array.from(atob(frozen.packed),c=>c.charCodeAt(0)),v=new DataView(b.buffer);
 if(b.length!==frozen.count*32||frozen.count!==883||frozen.encoding!=='u16-index-u8-kind-u8-palette-7xf32le')throw Error('original plaza source data identity');
 const result:PlazaPiece[]=[],seen=new Set<string>();
 for(let a=0;a<b.length;a+=32){
  const index=v.getUint16(a,true),kind=b[a+2]===0?'opaque':b[a+2]===1?'unlit':undefined,color=frozen.palette[b[a+3]!];
  const f=(k:number)=>v.getFloat32(a+4+k*4,true),center:[number,number,number]=[f(0),f(1),f(2)],size:[number,number,number]=[f(3),f(4),f(5)],yaw=f(6);
  if(!kind||!color||color.length!==3||!size.every(x=>x>0)||![...center,...size,yaw,...color].every(Number.isFinite)||seen.has(kind+':'+index))throw Error('original plaza source row');
  seen.add(kind+':'+index);result.push({index,kind,center,size,color:color as unknown as Triple,yaw});
 }
 return result;
}
export const originalPlazaPieces:readonly PlazaPiece[]=decode();
export function plazaSnowSite(p:PlazaPiece){
 return p.kind==='opaque'&&p.index>=964&&p.index<=978?plazaSnowSupplySites[Math.floor((p.index-964)/5)]:undefined;
}
export function plazaSnowPiece(p:PlazaPiece,height:number):PlazaPiece{
 const scale=Number.isFinite(height)?Math.min(1,Math.max(.65,height)):1;
 return {...p,center:[p.center[0],ground+(p.center[1]-ground)*scale,p.center[2]],size:[p.size[0],p.size[1]*scale,p.size[2]]};
}
type Block={id:string;east:number;north:number;top:number;radius?:number;rect?:readonly [number,number];cover?:true};
type Group={id:string;anchor:readonly [number,number];pieces:PlazaPiece[];blocks:Block[];sign?:true;snow?:PlazaSnowSupplySite};
const groups=new Map<string,Group>();
function group(id:string,e:number,n:number,blocks:Block[]=[],sign?:true,snow?:PlazaSnowSupplySite){
 const g={id,anchor:[e,n] as const,pieces:[],blocks,sign,snow};groups.set(id,g);return g;
}
const circle=(id:string,east:number,north:number,radius:number,top:number):Block=>({id,east,north,radius,top});
const rect=(id:string,east:number,north:number,hw:number,hd:number,top:number,cover?:true):Block=>({id,east,north,rect:[hw,hd],top,cover});
const gate=group('gate',161,190,[circle('gate-west',161,187.85,.35,3.575),circle('gate-east',161,192.15,.35,3.575)],true);
const ring=group('year-tree-ring',208,198);
const countdown=group('countdown',211.4,193.6,[circle('countdown',211.4,193.6,.24,1.115)]);
const nook=group('resting-nook',198.3,208.6);
const board=group('notice-board',234,208,[rect('board',234,208,1.73,.24,1.2)]);
const snowGroups=plazaSnowSupplySites.map(s=>group('snow-supply:'+s.id,s.east,s.north,[],undefined,s));
const coverGroups=[198.8,166].map((n,i)=>group('snow-cover:'+i,240,n,[rect('cover:'+i,240,n,1.5,.25,1,true)]));
const family=[[240.5,200.5,.87],[244.8,200.5,.65],[247.6,204.8,.79],[247.6,208,.52]].map(([e,n,s],i)=>group('snow-family:'+i,e!,n!,[circle('family:'+i,e!,n!,.49*s!,1.69*s!)]));
const horse=group('ice-horse',242.5,207.5,[rect('horse',242.5,207.5,1.45,.91,2.515)]);
const decorations=[[218,190],[246,184],[246,196]].map(([e,n],i)=>group('snow-decoration:'+i,e!,n!));
const fireworks=group('firework-stand',204,172.65,[rect('firework-stand',204,172.65,.93,.65,.975)]);
for(const p of originalPlazaPieces){
 const i=p.index;let g:Group|undefined;
 if(p.kind==='unlit'){
  if(i<4)g=group('edge-light:'+i,p.center[0],-p.center[2]);
  else if(i<=17)g=gate;else if(i<=23)g=ring;else if(i<=25)g=nook;
 }else if(i<=678){
  const id='paving:'+Math.floor(p.center[0]/32)+':'+Math.floor(-p.center[2]/32);
  g=groups.get(id)??group(id,p.center[0],-p.center[2]);
 }else if(i<=919&&i>=911)g=gate;
 else if(i<=935)g=ring;else if(i<=941)g=countdown;else if(i<=951)g=nook;else if(i<=963)g=board;
 else if(i<=978)g=snowGroups[Math.floor((i-964)/5)];
 else if(i<=994)g=coverGroups[Math.floor((i-979)/8)];
 else if(i<=1046)g=family[Math.floor((i-995)/13)];
 else if(i<=1068)g=horse;else if(i<=1080)g=decorations[Math.floor((i-1069)/4)];
 else if(i>=1217&&i<=1236)g=fireworks;
 if(!g)throw Error('unknown original plaza part '+p.kind+':'+i);
 g.pieces.push(p);
}
export const originalPlazaGroups:readonly Group[]=[...groups.values()];
export function plazaObstacle(b:Block):SupportSurfaceProvider{
 const hw=b.rect?.[0]??b.radius!,hd=b.rect?.[1]??b.radius!;
 return {id:'original-plaza:'+b.id,domainId:'town',obstacleOnly:true,sourceResource:'inline',
 bounds:{west:b.east-hw-.27,east:b.east+hw+.27,south:b.north-hd-.27,north:b.north+hd+.27,bottomH:ground,topH:ground+b.top},sample:()=>null,
 blocksBody:q=>{
  if(q.standH+q.bodyHeight<=ground||q.standH>=ground+b.top)return false;
  const x=Math.abs(q.east-b.east),n=Math.abs(q.north-b.north);
  // Source scenery.blocked uses a padded rectangle for notice/horse/stand;
  // snow covers instead use circle-vs-rectangle distance.
  if(b.rect)return b.cover?Math.hypot(Math.max(0,x-hw),Math.max(0,n-hd))<.27:x<hw+.27&&n<hd+.27;
  return Math.hypot(x,n)<hw+.27;
 }};
}
export const originalPlazaSign={text:'迎未',center:[160.69,15.62,-190] as const,width:1.54,height:.34,yaw:-Math.PI/2};
export function createOriginalPlazaScenery(app:Application,support:SupportIndex){
 const root=new Entity('original-plaza-scenery');app.root.addChild(root);
 const opaque=new StandardMaterial();opaque.name='original plaza lambert approximation';opaque.diffuse.set(1,1,1);opaque.diffuseVertexColor=true;opaque.vertexColorGamma=false;opaque.useMetalness=false;opaque.specular.set(0,0,0);opaque.useSkybox=false;opaque.gloss=0;opaque.update();
 const unlit=new StandardMaterial();unlit.name='original plaza unlit';unlit.useLighting=false;unlit.useSkybox=false;unlit.diffuse.set(0,0,0);unlit.emissive.set(1,1,1);unlit.emissiveVertexColor=true;unlit.vertexColorGamma=false;unlit.update();
 let signTexture:Texture|undefined,signMaterial:StandardMaterial|undefined;
 let disposed=false,version=0;
 const live=new Map<string,{root:Entity;release:(()=>void)[];snowMesh?:Mesh;scale:number}>();
 function sign(parent:Entity){
  if(!signTexture){
   const s=originalPlazaSign,canvas=createMuseumLabelCanvas(s.text,s.width,s.height,{background:'#603c38'});
   signTexture=new Texture(app.graphicsDevice,{name:'original-plaza-welcome-sign',width:canvas.width,height:canvas.height,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});
   signTexture.setSource(canvas);signMaterial=new StandardMaterial();signMaterial.useLighting=false;signMaterial.useSkybox=false;signMaterial.diffuse.set(0,0,0);signMaterial.emissive.set(1,1,1);signMaterial.emissiveMap=signTexture;signMaterial.update();
  }
  const s=originalPlazaSign,w=s.width/2,h=s.height/2,mesh=new Mesh(app.graphicsDevice);
  mesh.setPositions(new Float32Array([-w,-h,0,w,-h,0,w,h,0,-w,h,0]));mesh.setNormals(new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]));mesh.setUvs(0,new Float32Array([0,1,1,1,1,0,0,0]));mesh.setIndices(new Uint16Array([0,1,2,0,2,3]));mesh.update();
  const e=new Entity('original-plaza-welcome-sign');e.setLocalPosition(...s.center);e.setLocalEulerAngles(0,-90,0);e.addComponent('render',{meshInstances:[new MeshInstance(mesh,signMaterial!,e)],castShadows:false,receiveShadows:false});parent.addChild(e);
 }
 function addBatch(parent:Entity,parts:PlazaPiece[],material:StandardMaterial,dynamic:boolean){
  if(!parts.length)return;
  const mesh=new Mesh(app.graphicsDevice),d=streetLampMeshData(parts);
  if(dynamic)mesh.clear(true,false,d.positions.length/3,d.indices.length);
  mesh.setPositions(d.positions);mesh.setNormals(d.normals);mesh.setColors(d.colors);mesh.setIndices(d.indices);mesh.update();
  const e=new Entity(material.name);e.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,e)],castShadows:false,receiveShadows:material===opaque});parent.addChild(e);return mesh;
 }
 function remove(id:string){const g=live.get(id);if(!g)return;live.delete(id);for(const f of g.release)f();g.root.destroy();version++;}
 function syncMounted(ready:(east:number,north:number,height:number)=>boolean,retain=ready){
  if(disposed)return;
  for(const g of originalPlazaGroups){
   // Admission is unchanged. A mounted prop must not fail its own residency
   // check merely because its original body blocker is doing its job.
   const mounted=live.has(g.id),check=mounted?retain:ready;
   const enabled=check(...g.anchor,ground)&&g.blocks.every(b=>check(b.east,b.north,ground));
   if(!enabled){remove(g.id);continue;}if(mounted)continue;
   const entity=new Entity('original-plaza:'+g.id),release:(()=>void)[]=[];
   try{
    const snowMesh=addBatch(entity,g.pieces.filter(p=>p.kind==='opaque'),opaque,!!g.snow);
    addBatch(entity,g.pieces.filter(p=>p.kind==='unlit'),unlit,false);
    if(g.sign)sign(entity);
    for(const b of g.blocks)release.push(support.registerSurface(plazaObstacle(b)));
    root.addChild(entity);live.set(g.id,{root:entity,release,snowMesh:g.snow?snowMesh:undefined,scale:1});version++;
   }catch(e){for(const f of release)f();entity.destroy();throw e;}
  }
 }
 function updateSnowSupply(readHeightScale:(s:PlazaSnowSupplySite)=>number,east:number,north:number){
  if(disposed||east<143||east>269||north<134||north>230)return;
  for(const g of snowGroups){
   const l=live.get(g.id);if(!l?.snowMesh||!g.snow)continue;
   const height=readHeightScale(g.snow);if(!Number.isFinite(height))continue;
   const scale=Math.max(.65,Math.min(1,height));if(scale===l.scale||scale!==1&&Math.abs(scale-l.scale)<.01)continue;
   const d=streetLampMeshData(g.pieces.map(p=>plazaSnowPiece(p,scale)));
   // Only five pieces in the affected mound; no static batch or index upload.
   l.snowMesh.setPositions(d.positions);l.snowMesh.update();l.scale=scale;
  }
 }
 return {syncMounted,updateSnowSupply,stats:()=>({groups:live.size,parts:originalPlazaGroups.filter(g=>live.has(g.id)).reduce((n,g)=>n+g.pieces.length,0),version}),destroy(){if(disposed)return;disposed=true;for(const key of [...live.keys()])remove(key);root.destroy();opaque.destroy();unlit.destroy();signMaterial?.destroy();signTexture?.destroy();}};
}
