/** Original 3.6 scenery.ts street lamps. Exact captured source coordinates,
 * five source cubes per road lamp, nine per plaza lamp, one radial billboard per lamp, three shared
 * nearby lights. No new terrain, no alternate interaction/authority path.
 */
import {originalPointIntensity} from '../assets/original-authored-point-lights';
import {BLEND_ADDITIVEALPHA,ADDRESS_CLAMP_TO_EDGE,Color,Entity,FILTER_LINEAR,LAYERID_WORLD,LIGHTFALLOFF_INVERSESQUARED,Mesh,MeshInstance,PIXELFORMAT_SRGBA8,StandardMaterial,Texture,Vec3,type Application} from 'playcanvas';
import captured from './original-street-lamp-sites.json';
import {trailMeshData} from './original-town-light-trail';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';
type Site=Readonly<{id:string;kind:string;east:number;north:number;glowH:number}>;
export const originalStreetLamps:readonly Site[]=captured.lamps;
const linear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const rgb=(n:number):readonly [number,number,number]=>[linear((n>>16&255)/255),linear((n>>8&255)/255),linear((n&255)/255)];
export const streetLampGround=(s:Site)=>s.glowH-(s.kind==='plaza'?.44:2.72);
export function streetLampPieces(s:Site){
 const p=(dy:number,size:readonly [number,number,number],hex:number,dx=0,dz=0,yaw=0)=>({center:[s.east+dx,streetLampGround(s)+dy,-s.north+dz] as const,size,color:rgb(hex),yaw});
 if(s.kind==='plaza')return {opaque:[p(.18,[.21,.36,.21],0x453f48),p(.07,[.42,.14,.42],0x78869b),p(.55,[.49,.06,.49],0x602b32),p(.60,[.32,.04,.32],0xc3d8ec),...[-1,1].flatMap(sign=>[p(.25,[.09,.035,.032],0xd2a56c,sign*.063,.112,sign*Math.PI/4),p(.30,[.032,.102,.033],0xd2a56c,sign*.089,.114)])],unlit:[p(.44,[.36,.16,.36],0xffb969)]};
 return {opaque:[p(1.3,[.21,2.6,.21],0x453f48),p(.21,[.48,.42,.48],0x78869b),p(3.04,[.65,.13,.65],0x602b32),p(3.14,[.54,.09,.54],0xc3d8ec)],unlit:[p(2.72,[.46,.55,.46],0xffb969)]};
}
export function streetLampMeshData(pieces:ReturnType<typeof streetLampPieces>['opaque']){
 const data=trailMeshData(pieces);
 // Rotate the source copper accents, not their collision radius.
 for(const [i,p] of pieces.entries())if(p.yaw){const c=Math.cos(p.yaw),s=Math.sin(p.yaw);for(let v=i*24;v<(i+1)*24;v++){
  const a=v*3,x=data.positions[a]!-p.center[0],z=data.positions[a+2]!-p.center[2],nx=data.normals[a]!,nz=data.normals[a+2]!;
  data.positions[a]=p.center[0]+c*x+s*z;data.positions[a+2]=p.center[2]-s*x+c*z;data.normals[a]=c*nx+s*nz;data.normals[a+2]=-s*nx+c*nz;
 }}return data;
}
export function streetLampObstacle(s:Site):SupportSurfaceProvider{
 const g=streetLampGround(s),top=g+(s.kind==='plaza'?.62:3.185);
 // The original horizontal blocked() radius is .25+.27=.52m.
 // Restrict to the authored vertical ground-level fixture, not a new tall
 // invisible wall across other storeys. Never grant ground.
 return {id:s.id,domainId:'town',obstacleOnly:true,sourceResource:'inline',
 bounds:{west:s.east-.52,east:s.east+.52,south:s.north-.52,north:s.north+.52,bottomH:g,topH:top},sample:()=>null,
 blocksBody:q=>q.standH+q.bodyHeight>g&&q.standH<top&&Math.hypot(q.east-s.east,q.north-s.north)<.52};
}
export function nearestStreetLamps(sites:readonly Site[],x:number,y:number,z:number){
 const best:{site:Site;d:number}[]=[];
 for(const site of sites){const d=Math.hypot(x-site.east,y-site.glowH,z+site.north);
  if(d>=46||best.length===3&&d>=best[2]!.d)continue;
  let i=best.findIndex(v=>d<v.d);if(i<0)i=best.length;
  best.splice(i,0,{site,d});if(best.length>3)best.pop();
 }
 return best.map(x=>x.site);
}
export const streetGlowOpacity=(night:boolean)=>night?.85:.18;
export function paintStreetGlow(canvas:HTMLCanvasElement){
 canvas.width=canvas.height=64;const ctx=canvas.getContext('2d');if(!ctx)throw Error('original street glow Canvas2D unavailable');
 const gradient=ctx.createRadialGradient(32,32,0,32,32,32);
 gradient.addColorStop(0,'rgba(255, 204, 125, 0.95)');
 gradient.addColorStop(.3,'rgba(255, 161, 71, 0.32)');
 gradient.addColorStop(1,'rgba(255, 139, 58, 0)');
 ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);return canvas;
}
type Environment={epochMs:number;dawnEpoch?:number;night?:{phase:string}};
export function streetLampNight(env:Environment|undefined){
 if(!env||!Number.isFinite(env.epochMs))return true; // shipped startup default
 if(env.night)return env.night.phase!=='day';
 return env.dawnEpoch===undefined?true:!townNightWeatherAt(env.epochMs,env.dawnEpoch).daylight;
}
const groupKey=(s:Site)=>Math.floor(s.east/64)+':'+Math.floor(s.north/64);
export function streetGlowPositions(sites:readonly Site[],right:Vec3,up:Vec3,half:number,out=new Float32Array(sites.length*12)){
 let i=0;for(const s of sites)for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
  out[i++]=s.east+half*(right.x*a!+up.x*b!);out[i++]=s.glowH+half*(right.y*a!+up.y*b!);out[i++]=-s.north+half*(right.z*a!+up.z*b!);
 }return out;
}
export function createOriginalStreetLamps(app:Application,support:SupportIndex,camera:Entity){
 const root=new Entity('original-street-lamps');app.root.addChild(root);
 const solids=new StandardMaterial();solids.name='original street lamp opaque RGB';solids.diffuse.set(1,1,1);solids.diffuseVertexColor=true;solids.vertexColorGamma=false;solids.useSkybox=false;solids.metalness=0;solids.specular.set(0,0,0);solids.gloss=0;solids.update();
 const cores=new StandardMaterial();cores.name='original street lamp unlit RGB';cores.useLighting=false;cores.useSkybox=false;cores.diffuse.set(0,0,0);cores.emissive.set(1,1,1);cores.emissiveVertexColor=true;cores.vertexColorGamma=false;cores.update();
 const glowMaterial=new StandardMaterial();glowMaterial.name='original street radial glow';glowMaterial.useLighting=false;glowMaterial.useSkybox=false;glowMaterial.diffuse.set(0,0,0);glowMaterial.emissive.set(1,1,1);glowMaterial.blendType=BLEND_ADDITIVEALPHA;glowMaterial.depthWrite=false;glowMaterial.opacity=.85;
 let texture:Texture|undefined;
 const lights=Array.from({length:3},(_,i)=>{
  const e=new Entity('original-street-light-pool:'+i);e.enabled=false;e.addComponent('light',{type:'omni',color:new Color(1,180/255,105/255),intensity:0,range:13,falloffMode:LIGHTFALLOFF_INVERSESQUARED,castShadows:false,layers:[LAYERID_WORLD]});root.addChild(e);return e;
 });
 const groups=new Map<string,Site[]>();
 for(const s of originalStreetLamps){const key=groupKey(s),g=groups.get(key)??[];g.push(s);groups.set(key,g);}
 const live=new Map<string,{ids:string;root:Entity;sites:Site[];releases:(()=>void)[]}>();
 let active:Site[]=[],glow:Entity|undefined,glowMesh:Mesh|undefined,glowPositions=new Float32Array(0),lastRotation='',lastNight:boolean|undefined,nextLight=0,disposed=false,version=0;
 const right=new Vec3(),up=new Vec3();
 const X=new Vec3(1,0,0),Y=new Vec3(0,1,0);
 function addBatch(owner:Entity,sites:Site[],kind:'opaque'|'unlit'){
  const data=streetLampMeshData(sites.flatMap(s=>streetLampPieces(s)[kind])),mesh=new Mesh(app.graphicsDevice);
  mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors(data.colors);mesh.setIndices(data.indices);mesh.update();
  const e=new Entity(kind);e.addComponent('render',{meshInstances:[new MeshInstance(mesh,kind==='opaque'?solids:cores,e)],castShadows:false,receiveShadows:kind==='opaque'});owner.addChild(e);
 }
 function clearGroup(key:string){
  const g=live.get(key);if(!g)return;
  live.delete(key);for(const f of g.releases)f();g.root.destroy();
 }
 function clearGlow(){glow?.destroy();glow=undefined;glowMesh=undefined;glowPositions=new Float32Array(0);lastRotation='';}
 function buildGlow(){
  clearGlow();if(!active.length)return;
  if(!texture){
   const canvas=paintStreetGlow(document.createElement('canvas'));
   texture=new Texture(app.graphicsDevice,{name:'original-street-radial-glow',width:64,height:64,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});
   texture.setSource(canvas);glowMaterial.emissiveMap=texture;glowMaterial.opacityMap=texture;glowMaterial.opacityMapChannel='a';glowMaterial.update();
  }
  const uv=new Float32Array(active.length*8),indices=new Uint16Array(active.length*6);
  for(let i=0;i<active.length;i++){uv.set([0,1,1,1,1,0,0,0],i*8);const k=i*4;indices.set([k,k+1,k+2,k,k+2,k+3],i*6);}
  glowPositions=new Float32Array(active.length*12);
  const mesh=new Mesh(app.graphicsDevice);mesh.clear(true,false,active.length*4,active.length*6);
  const q=camera.getRotation();q.transformVector(X,right);q.transformVector(Y,up);
  mesh.setPositions(streetGlowPositions(active,right,up,2.5,glowPositions));mesh.setUvs(0,uv);mesh.setIndices(indices);mesh.update();
  const e=new Entity('original-street-glows');e.addComponent('render',{meshInstances:[new MeshInstance(mesh,glowMaterial,e)],castShadows:false,receiveShadows:false});root.addChild(e);glow=e;glowMesh=mesh;
 }
 function syncMounted(ready:(east:number,north:number,height:number)=>boolean,retain=ready){
  if(disposed)return;
  let changed=false;
  for(const [key,g] of groups){
   const mounted=live.get(key);
   // A site already leased has its own body blocker: retain it on ground residency, not walk clearance.
   const sites=g.filter(s=>(mounted?.sites.includes(s)?retain:ready)(s.east,s.north,streetLampGround(s)));
   const ids=sites.map(s=>s.id).join('|');if(ids===(mounted?.ids??''))continue;
   // Retire the old leased batch before any new support can be granted.
   // Both meshes and all body-only providers share the same lifecycle.
   clearGroup(key);changed=true;
   if(!sites.length)continue;
   const batch=new Entity('original-street-lamps:'+key),releases:(()=>void)[]=[];
   try{addBatch(batch,sites,'opaque');addBatch(batch,sites,'unlit');
    for(const s of sites)releases.push(support.registerSurface(streetLampObstacle(s)));
    root.addChild(batch);live.set(key,{ids,root:batch,sites,releases});
   }catch(e){for(const f of releases)f();batch.destroy();throw e;}
  }
  if(changed){const mounted=new Set([...live.values()].flatMap(g=>g.sites.map(s=>s.id)));active=originalStreetLamps.filter(s=>mounted.has(s.id));buildGlow();nextLight=0;version++;}
 }
 function update(env:Environment|undefined,walking:boolean,dt:number){
  if(disposed)return;
  const night=streetLampNight(env);
  if(night!==lastNight){glowMaterial.opacity=streetGlowOpacity(night);glowMaterial.update();lastNight=night;nextLight=0;}
  if(glowMesh&&active.length){
   const q=camera.getRotation(),key=[q.x,q.y,q.z,q.w].join(':');
   if(key!==lastRotation){q.transformVector(X,right);q.transformVector(Y,up);glowMesh.setPositions(streetGlowPositions(active,right,up,2.5,glowPositions));glowMesh.update();lastRotation=key;}
  }
  if(!night||!walking||!active.length){for(const l of lights)l.enabled=false;nextLight=0;return;}
  nextLight-=Math.max(0,dt);if(nextLight>0)return;nextLight=.22;
  const p=camera.getPosition(),nearest=nearestStreetLamps(active,p.x,p.y,p.z);
  lights.forEach((l,i)=>{const s=nearest[i];l.enabled=!!s;if(s){l.setPosition(s.east,s.glowH,-s.north);l.light!.intensity=originalPointIntensity(62);}});
 }
 return {syncMounted,update,stats:()=>({mounted:active.length,batches:live.size,version,lightPool:lights.filter(l=>l.enabled).length}),destroy(){if(disposed)return;disposed=true;for(const key of [...live.keys()])clearGroup(key);clearGlow();root.destroy();solids.destroy();cores.destroy();glowMaterial.destroy();texture?.destroy();}};
}
