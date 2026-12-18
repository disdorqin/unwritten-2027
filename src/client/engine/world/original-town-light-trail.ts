/** Original 3.6 town-lights.ts (dbd2c6e01), not a replacement design.
 * Seven authored fixtures. Native PC batches preserve cube transforms and
 * linear RGB interpolation. The original progress is explicitly local-only.
 * V and original .55m movement exclusion share the mounted terrain lease. */
import {Entity,Mesh,MeshInstance,StandardMaterial,type Application} from 'playcanvas';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';
import {ceremonyStateAt,ceremonyMidnight,ceremonyEveYear} from '../../../../tools/voxel-tavern/town-blockout/town-ceremony';

export const trailStations=[
 {id:'plaza',label:'钟楼广场迎宾灯',stand:[223,180],fixture:[221.05,181.05]},
 {id:'forest',label:'西北木屋路灯',stand:[103,255],fixture:[101.02,254.72]},
 {id:'workshop',label:'西南灯坊街灯',stand:[108,114],fixture:[106.7,112.25]},
 {id:'bridge',label:'中央木桥桥灯',stand:[291,192],fixture:[291,194.65]},
 {id:'memorial',label:'纪念馆前街灯',stand:[350,249],fixture:[352.05,248.55]},
 {id:'lighthouse',label:'湖岸灯塔引路灯',stand:[411,87.7],fixture:[412.7,88.4]},
 {id:'station',label:'火车站迎宾灯',stand:[526,305],fixture:[524,304.5]},
] as const;
type Station=typeof trailStations[number];
type Id=Station['id'];
type Foot={east:number;north:number;height:number};
type RGB=readonly [number,number,number];
type Piece={center:readonly [number,number,number];size:readonly [number,number,number];color:RGB};
const linear=(x:number)=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const rgb=(hex:number):RGB=>[linear((hex>>16&255)/255),linear((hex>>8&255)/255),linear((hex&255)/255)];
const stone=rgb(0x647586),snow=rgb(0xb8cbdd),clean=rgb(0x35434f),copper=rgb(0x986442),glass=rgb(0x554738),lamp=rgb(0xffbb66),shade=rgb(0x987251),filament=rgb(0xfff1c0);
const mix=(a:RGB,b:RGB,t:number,d:number):RGB=>[0,1,2].map(i=>(a[i]!+(b[i]!-a[i]!)*t)*d) as unknown as RGB;
export function trailGlow(s:Station,lit:boolean,level:number,band=-1,ceremony=false){
 const distance=Math.hypot(s.fixture[0]-223,s.fixture[1]-188),ownBand=distance<36?0:distance<110?1:distance<200?2:3;
 return lit?1:ownBand<=band||!ceremony&&level>0&&(s.id==='plaza'||s.id==='workshop')?level:0;
}
export function trailLightColors(s:Station,lit:boolean,level:number,band=-1,dim=1,ceremony=false){
 const glow=trailGlow(s,lit,level,band,ceremony);
 return [mix(glass,lamp,glow,dim),mix(shade,filament,glow,dim),mix(shade,filament,glow,dim)] as const;
}
export function trailPieces(s:Station,ground:number):Piece[]{
 const [e,n]=s.fixture;
 const result:Piece[]=[];
 const cube=(dx:number,y:number,dz:number,w:number,h:number,d:number,color:RGB)=>result.push({center:[e+dx,ground+y,-n+dz],size:[w,h,d],color});
 cube(0,.075,0,.63,.3,.63,stone);cube(0,.237,0,.62,.045,.62,snow);cube(0,.87,0,.15,1.28,.15,clean);
 cube(0,1.18,0,.178,.12,.178,copper);cube(0,1.515,0,.43,.13,.43,copper);
 cube(0,1.81,0,.346,.46,.346,glass);cube(0,1.805,0,.08,.29,.35,shade);cube(0,1.805,0,.35,.29,.08,shade);
 for(const dx of [-.172,.172])for(const dz of [-.172,.172])cube(dx,1.8,dz,.047,.5,.047,clean);
 cube(0,2.074,0,.49,.104,.49,clean);cube(0,2.14,0,.392,.048,.392,snow);cube(0,2.23,0,.091,.147,.091,copper);
 return result;
}
const storageKey='unwritten:town-lights:v1';
export function readTrailProgress(storage:Pick<Storage,'getItem'>|undefined):Id[]{
 try{const v=JSON.parse(storage?.getItem(storageKey)??'[]');return Array.isArray(v)?trailStations.filter(s=>v.includes(s.id)).map(s=>s.id):[];}catch{return [];}
}
export function trailPresentation(epochMs:number,dawnEpoch:number|undefined){
 if(!Number.isFinite(epochMs)||dawnEpoch===undefined||!Number.isFinite(dawnEpoch))return {level:0,band:-1,dim:1};
 const c=ceremonyStateAt(epochMs,480);
 if(c.phase==='ordinary')return {level:Math.round(townNightWeatherAt(epochMs,dawnEpoch).lampLevel*255)/255,band:-1,dim:1};
 const band=c.phase==='climax'?Math.min(3,Math.max(-1,Math.floor((epochMs-ceremonyMidnight(ceremonyEveYear(epochMs,480),480))/600))):c.phase==='afterglow'?3:-1;
 // In the ceremony the ordinary automatic dusk rule is disabled; bands alone
 // light additional fixtures. Dim is the original shared cue level.
 return {level:1,band,dim:c.dimLevel,ceremony:true as const};
}
export function trailObstacle(s:Station,ground:number):SupportSurfaceProvider{
 const [e,n]=s.fixture;
 return {id:'original-town-light-trail:'+s.id,domainId:'town',obstacleOnly:true,sourceResource:'inline',
 bounds:{west:e-.55,east:e+.55,south:n-.55,north:n+.55,bottomH:ground-.15,topH:ground+2.304},
 sample:()=>null,blocksBody:q=>q.standH+q.bodyHeight>ground-.15&&q.standH<ground+2.304&&Math.hypot(q.east-e,q.north-n)<.55};
}
// A cube face emits exactly two outward triangles. Keep 24 vertices per part
// so the three dynamic pieces can change RGB without touching transforms.
const faces=[
 [[1,0,0],[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]]],
 [[-1,0,0],[[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]]],
 [[0,1,0],[[-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]]],
 [[0,-1,0],[[-1,-1,1],[-1,-1,-1],[1,-1,-1],[1,-1,1]]],
 [[0,0,1],[[1,-1,1],[1,1,1],[-1,1,1],[-1,-1,1]]],
 [[0,0,-1],[[-1,-1,-1],[-1,1,-1],[1,1,-1],[1,-1,-1]]],
] as const;
export function trailMeshData(pieces:Piece[]){
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
 for(const p of pieces)for(const [normal,vertices] of faces){
  const k=positions.length/3;
  for(const v of vertices){positions.push(...v.map((x,i)=>p.center[i]!+x*p.size[i]!/2));normals.push(...normal);colors.push(...p.color,1);}
  indices.push(k,k+1,k+2,k,k+2,k+3);
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Float32Array(colors),indices:new Uint16Array(indices)};
}
export function createOriginalTownLightTrail(app:Application,support:SupportIndex,heightAt:(e:number,n:number)=>number,storage?:Pick<Storage,'getItem'|'setItem'>){
 const root=new Entity('original-town-light-trail');app.root.addChild(root);
 const material=new StandardMaterial();material.name='original town trail unlit RGB';material.useLighting=false;material.useSkybox=false;material.diffuse.set(0,0,0);material.emissive.set(1,1,1);material.emissiveVertexColor=true;material.emissiveVertexColorChannel='rgb';material.vertexColorGamma=false;material.update();
 const lit=new Set(readTrailProgress(storage));
 const live=new Map<Id,{mesh:Mesh;entity:Entity;colors:Float32Array;release:()=>void;stamp:string}>();
 let disposed=false;
 function remove(id:Id){const p=live.get(id);if(!p)return;live.delete(id);p.release();p.entity.destroy();p.mesh.destroy();}
 function syncMounted(ready:(e:number,n:number,h:number)=>boolean,retain=ready){
  if(disposed)return;
  for(const s of trailStations){
   const [e,n]=s.fixture,h=heightAt(e,n);
   const mounted=live.has(s.id);
   // The lamp itself makes its centre non-traversable once installed.
   if(!Number.isFinite(h)||!(mounted?retain:ready)(e,n,h)){remove(s.id);continue;}
   if(mounted)continue;
   const entity=new Entity('original-town-light-trail:'+s.id),mesh=new Mesh(app.graphicsDevice),data=trailMeshData(trailPieces(s,h));
   let release:(()=>void)|undefined;
   try{
    mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors(data.colors);mesh.setIndices(data.indices);mesh.update();
    entity.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,entity)],castShadows:false,receiveShadows:false});
    release=support.registerSurface(trailObstacle(s,h));root.addChild(entity);live.set(s.id,{mesh,entity,colors:data.colors,release,stamp:''});
   }catch(err){release?.();entity.destroy();mesh.destroy();throw err;}
  }
 }
 function update(epochMs:number,dawnEpoch:number|undefined){
  if(disposed||!live.size)return;
  const state=trailPresentation(epochMs,dawnEpoch);
  for(const s of trailStations){
   const p=live.get(s.id);if(!p)continue;
   // Ceremony automatic dusk is disabled: only lit or the active band.
   const glow=trailGlow(s,lit.has(s.id),state.level,state.band,state.ceremony);
   const stamp=glow+':'+state.dim;if(stamp===p.stamp)continue;
   const cols=trailLightColors(s,lit.has(s.id),state.level,state.band,state.dim,state.ceremony);
   for(let k=0;k<3;k++)for(let i=0;i<24;i++)p.colors.set([...cols[k]!,1],((5+k)*24+i)*4);
   p.mesh.setColors(p.colors);p.mesh.update();p.stamp=stamp;
  }
 }
 function offer(domain:string,foot:Foot,certified:boolean){
  if(disposed||domain!=='town'||!certified||![foot.east,foot.north,foot.height].every(Number.isFinite))return;
  for(const s of trailStations){
   if(!live.has(s.id)||lit.has(s.id))continue;
   const [e,n]=s.stand,h=heightAt(e,n);
   if(Number.isFinite(h)&&Math.hypot(foot.east-e,foot.north-n)<1.7&&Math.abs(foot.height-h)<=.45)return s;
  }
 }
 function activate(id:Id,domain:string,foot:Foot,certified:boolean){
  for(const saved of readTrailProgress(storage))lit.add(saved);
  if(offer(domain,foot,certified)?.id!==id)return false;
  lit.add(id);
  try{storage?.setItem(storageKey,JSON.stringify(trailStations.filter(s=>lit.has(s.id)).map(s=>s.id)));}catch{/* original local-only progress remains in session */}
  return true;
 }
 return {syncMounted,update,offer,activate,progress:()=>({lit:lit.size,total:trailStations.length}),
 destroy(){if(disposed)return;disposed=true;for(const id of [...live.keys()])remove(id);root.destroy();material.destroy();}};
}
