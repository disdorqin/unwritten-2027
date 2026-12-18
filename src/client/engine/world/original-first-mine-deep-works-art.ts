/** Reattach the eight omitted original material batches to the actual
 * pinned mine-cut's source-local frame. The mounted mine's canonical
 * passage/S already owns these fixtures; no extra collision or authority. */
import {Entity,Mesh,MeshInstance,StandardMaterial,Texture,PIXELFORMAT_SRGBA8,FILTER_NEAREST,ADDRESS_CLAMP_TO_EDGE,VertexBuffer,VertexFormat,BoundingBox,Vec3,type Application} from 'playcanvas';
import {originalDeepWorkParts,originalDeepWorkFamilies,originalDeepWorkPixels,originalDeepWorkBox} from './original-first-mine-deep-works-data';
import {originalMineGalleryFramePin} from '../../../shared/original-mine-production-rock-pin';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
export const originalMineCutRoot='original-lower-return-mine-cut.scene';
export const originalMineCutMatrix=[.20612852522940506,0,-.9785249261448328,0,0,1,0,0,.9785249261448328,0,.20612852522940506,0,-120.95704985228967,0,-189.4122570504588,1] as const;
export function createOriginalFirstMineDeepWorksArt(app:Application,gallery?:{pool:PinnedHorizonPool;error:(e:unknown)=>void}){
 let source:Entity|undefined,root:Entity|undefined,mesh:Mesh|undefined,disposed=false;
 let materials:StandardMaterial[]=[],textures:Texture[]=[],parts=0;
 let firstFrame:ReturnType<typeof createPinnedHorizonVisual>|undefined;
 function clear(){
  firstFrame?.dispose();firstFrame=undefined;
  root?.destroy();root=undefined;source=undefined;parts=0;
  if(mesh){mesh.decRefCount();if(!mesh.refCount)mesh.destroy();mesh=undefined;}
  for(const m of materials)m.destroy();materials=[];
  for(const t of textures)t.destroy();textures=[];
 }
 function attach(next:Entity|undefined){
  if(disposed||next===source)return;
  clear();if(!next)return;
  if(next.name!==originalMineCutRoot)throw Error('deep works requires original mine-cut instance');
  const renders=next.findComponents('render');
  if(renders.length!==1||renders[0]!.meshInstances.length!==1)throw Error('original mine-cut frame identity');
  const frame=renders[0]!.entity,world=frame.getWorldTransform().data;
  if(originalMineCutMatrix.some((v,i)=>Math.abs(world[i]!-v)>.001))throw Error('original mine-cut transform mismatch');
  const candidate=new Entity('original-first-mine-deep-works');
  try{
   const data=originalDeepWorkParts();
   if(data.length!==4565)throw Error('original deep works source count');
   mesh=new Mesh(app.graphicsDevice);mesh.incRefCount();
   mesh.setPositions(new Float32Array(originalDeepWorkBox.positions));mesh.setNormals(new Float32Array(originalDeepWorkBox.normals));mesh.setUvs(0,new Float32Array(originalDeepWorkBox.uvs));mesh.setIndices(new Uint16Array(originalDeepWorkBox.indices));mesh.update();
   const format=VertexFormat.getDefaultInstancingFormat(app.graphicsDevice);
   for(const k of originalDeepWorkFamilies){
    const list=data.filter(p=>p.k===k);
    const pixels=originalDeepWorkPixels(k);
    const tex=new Texture(app.graphicsDevice,{name:'original-deep-works:'+k,width:16,height:16,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE,levels:[pixels],flipY:false});
    textures.push(tex);const material=new StandardMaterial();materials.push(material);material.name='original-deep-works:'+k;material.diffuse.set(1,1,1);material.diffuseMap=tex;material.useMetalness=false;material.specular.set(0,0,0);material.gloss=0;material.useSkybox=false;material.update();
    const matrices=new Float32Array(list.length*16);let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const [i,p] of list.entries()){
     matrices.set([p.w,0,0,0,0,p.h,0,0,0,0,p.d,0,p.x,p.y,p.z,1],i*16);
     [p.x,p.y,p.z].forEach((v,j)=>{const d=[p.w,p.h,p.d][j]!/2;min[j]=Math.min(min[j]!,v-d);max[j]=Math.max(max[j]!,v+d);});
    }
    const e=new Entity('original-deep-works:'+k),mi=new MeshInstance(mesh,material,e);
    const vb=new VertexBuffer(app.graphicsDevice,format,list.length,{data:matrices});
    try{
     mi.setInstancing(vb,true);mi.instancingData!._destroyVertexBuffer=true;
     mi.setCustomAabb(new BoundingBox(new Vec3(...min.map((v,j)=>(v+max[j]!)/2) as [number,number,number]),new Vec3(...max.map((v,j)=>(v-min[j]!)/2) as [number,number,number])));
     e.addComponent('render',{meshInstances:[mi],castShadows:false,receiveShadows:true});candidate.addChild(e);parts+=list.length;
    }catch(err){e.destroy();if(app.graphicsDevice.buffers.has(vb))vb.destroy();throw err;}
   }
   frame.addChild(candidate);source=next;root=candidate;
   if(gallery){
    const p=originalMineGalleryFramePin;
    firstFrame=createPinnedHorizonVisual(frame,gallery.pool,{assetId:'original-mine-gallery-first-frame',uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]},gallery.error);
   }
  }catch(e){candidate.destroy();clear();throw e;}
 }
 return {attach,updateFirstFrame(active:boolean){firstFrame?.update(active);},stats:()=>({parts,draws:root?.children.length??0,textures:textures.length,instanceBytes:parts*64}),destroy(){if(disposed)return;clear();disposed=true;}};
}
