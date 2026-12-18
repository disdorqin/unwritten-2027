import {ADDRESS_REPEAT,BLEND_NORMAL,CULLFACE_NONE,FILTER_LINEAR,Mesh,PIXELFORMAT_SRGBA8,PRIMITIVE_TRIANGLES,
 StandardMaterial,Texture,type Application,type Entity} from 'playcanvas';
import {originalFirstBedChunk} from './original-first-bed-intake';
import {originalMineCutMatrix} from './original-first-mine-deep-works-art';

/** Exact deterministic source from the 3.6 waterCurrentMap producer at
 * dbd2c6e0 (town-c2-underground-water-minus90.ts). No time or state input. */
export function originalFirstBedCurrentPixels(){
 const width=128,height=64,pixels=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++){
  const v=y/height;
  for(let x=0;x<width;x++){
   const u=x/width;
   const bend=Math.sin(u*Math.PI*6)*.42+Math.sin(u*Math.PI*14)*.12;
   const center=(v*5+bend+5)%1;
   const filament=Math.exp(-Math.pow((center-.5)/.095,2));
   const echo=Math.exp(-Math.pow((center-.68)/.18,2))*.34;
   const broken=Math.sin(u*Math.PI*18+v*31)*Math.sin(u*Math.PI*5-v*17);
   const crest=Math.max(0,broken)*filament,i=(y*width+x)*4;
   pixels[i]=Math.round(20+crest*102+echo*25);
   pixels[i+1]=Math.round(57+crest*133+echo*38);
   pixels[i+2]=Math.round(69+crest*137+echo*43);
   pixels[i+3]=255;
  }
 }
 return pixels;
}
export function originalFirstBedWaterUvs(positions:Float32Array){
 if(positions.length!==84*3||positions.some(v=>!Number.isFinite(v)))throw Error('original first-bed water coordinate mismatch');
 const uv=new Float32Array(84*2);
 for(let i=0;i<84;i++){
  uv[i*2]=positions[i*3]!*.22;
  uv[i*2+1]=positions[i*3+2]!*.22;
 }
 return uv;
}

const active=new WeakSet<Entity>();
/** Scoped baseline presentation only. Same triangle coordinates and draw.
 * No surface shift, visual ownership beyond pool water, or phase/authority. */
export function mountOriginalFirstBedWaterArt(app:Application,owner:Entity,signal:AbortSignal){
 signal.throwIfAborted();
 const parent=owner.parent;
 if(owner.name!==originalFirstBedChunk+'.scene'||!parent||active.has(owner))throw Error('original first-bed water owner unavailable');
 const node=owner.findByName('underground-mine-water') as Entity|null,r=node?.render,mi=r?.meshInstances[0],
  source=mi?.mesh,oldMaterial=mi?.material;
 if(!node||!r||r.meshInstances.length!==1||!mi||!mi.visible||!source||!oldMaterial||
  source.vertexBuffer?.numVertices!==84||source.primitive.length!==1||source.primitive[0]?.indexed||
  source.primitive[0]?.count!==84||source.primitive[0]?.type!==PRIMITIVE_TRIANGLES||
  originalMineCutMatrix.some((v,i)=>Math.abs(node.getWorldTransform().data[i]!-v)>.001))
  throw Error('original first-bed water mesh/frame mismatch');
 const positions=new Float32Array(84*3),normals=new Float32Array(84*3);
 if(source.getPositions(positions)!==84||source.getNormals(normals)!==84||normals.some(v=>!Number.isFinite(v)))
  throw Error('original first-bed water vertex contract');
 const uv=originalFirstBedWaterUvs(positions);
 let mesh:Mesh|undefined,mat:StandardMaterial|undefined,map:Texture|undefined,released=false;
 const tick=()=>{if(owner.parent!==parent||node.parent===null||mi.mesh!==mesh||mi.material!==mat)release();};
 const release=()=>{
  if(released)return;released=true;signal.removeEventListener('abort',release);app.off('update',tick);
  if(mesh&&mi.mesh===mesh)mi.mesh=source;
  if(mat&&mi.material===mat)mi.material=oldMaterial;
  if(mesh&&!mesh.refCount)mesh.destroy();
  mat?.destroy();map?.destroy();active.delete(owner);
 };
 active.add(owner);
 try{
  mesh=new Mesh(app.graphicsDevice);mesh.setPositions(positions);mesh.setNormals(normals);mesh.setUvs(0,uv);mesh.update(PRIMITIVE_TRIANGLES);
  map=new Texture(app.graphicsDevice,{name:'water90-broken-current-map',width:128,height:64,
   format:PIXELFORMAT_SRGBA8,addressU:ADDRESS_REPEAT,addressV:ADDRESS_REPEAT,
   minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,mipmaps:false,flipY:false,levels:[originalFirstBedCurrentPixels()]});
  mat=new StandardMaterial();mat.name='original-first-bed-water90';
  mat.diffuse.set(0x93/255,0xc4/255,0xc6/255);mat.diffuseMap=map;
  mat.emissive.set(0x0c/255,0x30/255,0x38/255);mat.emissiveMap=map;mat.emissiveIntensity=.3;
  mat.opacity=.68;mat.blendType=BLEND_NORMAL;mat.depthWrite=false;mat.cull=CULLFACE_NONE;
  mat.useMetalness=false;mat.specular.set(0,0,0);mat.gloss=0;mat.useSkybox=false;mat.update();
  signal.throwIfAborted();
  mi.mesh=mesh;mi.material=mat;
  signal.addEventListener('abort',release,{once:true});app.on('update',tick);
  return {release};
 }catch(error){release();throw error;}
}
