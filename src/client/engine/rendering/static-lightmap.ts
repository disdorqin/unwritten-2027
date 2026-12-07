/** External offline irradiance consumption. Uses PC's native lightMap path;
 * no custom shader or global scene mutation. Isolated candidate only. */
import {Texture,FloatPacking,PIXELFORMAT_RGBA16F,FILTER_LINEAR,ADDRESS_CLAMP_TO_EDGE,StandardMaterial,BLEND_NONE,SEMANTIC_TEXCOORD1,type GraphicsDevice,type Entity,type RenderComponent} from 'playcanvas';
import {decideLightmapBinding,detectDoubleLighting} from './q2/lightmap-compression';
import {validHlodUri,validHlodHash,type HlodGroup} from './static-hlod';
export interface LightmapSpec {
 uri:string;sha256:string;bytes:number;atlasSize:number;linearScale:number;texCoord:1;
 encoding:'linear-rgb8-scaled';decodedTextureBytes:number;sourceReceipt:string;sourceReceiptSha256:string;
 context:HlodGroup['members'];sourcePackSha256:string;recipeSha256:string;
}
export interface LightmapGroup extends HlodGroup {lightmap:LightmapSpec}
export interface LightmapLease {
 readonly groupId:string;readonly active:boolean;
 activate(staticLightingOnly:boolean):boolean;
 release():void;
}
export interface BoundLightmap {release():void;decodedBytes:number}
export function validateLightmapSpec(spec:LightmapSpec){
 if(!validHlodUri(spec.uri)||!validHlodHash(spec.sha256)||!validHlodHash(spec.sourceReceiptSha256)||!validHlodHash(spec.sourcePackSha256)||!validHlodHash(spec.recipeSha256)||!Array.isArray(spec.context)||!spec.context.length
 ||!Number.isSafeInteger(spec.bytes)||spec.bytes<=0||!Number.isSafeInteger(spec.atlasSize)||spec.atlasSize<1||spec.atlasSize>1024
 ||!Number.isFinite(spec.linearScale)||spec.linearScale<=0||spec.linearScale>65504||spec.texCoord!==1
 ||spec.encoding!=='linear-rgb8-scaled'||spec.decodedTextureBytes!==spec.atlasSize**2*8)throw Error('invalid offline lightmap identity');
}
/** Native float16 linear texture restores the recorded bake scale (>1 is
 * legitimate irradiance). PNG must be opaque RGB8 without transfer metadata.
 * glTF UV1 addresses top-down rows; the buffer is supplied in PNG row order. */
export async function bindStaticLightmap(device:GraphicsDevice,root:Entity,group:LightmapGroup,signal:AbortSignal):Promise<BoundLightmap>{
 const spec=group.lightmap;validateLightmapSpec(spec);signal.throwIfAborted();
 if(!device.textureHalfFloatFilterable)throw Error('linear half-float texture filtering unsupported');
 const meshes=(root.findComponents('render') as RenderComponent[]).flatMap(r=>r.meshInstances??[]);
 if(!meshes.length||meshes.length!==group.primitivesAfter)throw Error('unexpected lightmap primitive count');
 for(const m of meshes){
  const mat=m.material;
  if(!(mat instanceof StandardMaterial)||mat.blendType!==BLEND_NONE||mat.alphaTest||mat.lightMap||m.skinInstance||m.morphInstance||m.instancingData
   ||!m.mesh?.vertexBuffer?.format.elements.some(e=>e.name===SEMANTIC_TEXCOORD1))throw Error('unsupported lightmap mesh/material');
 }
 const decision=decideLightmapBinding({assetId:group.members[0].assetId,kind:'fixed-static',encoding:'external-sidecar',uv2Present:true,lightmapUri:spec.uri,sidecarApproved:true});
 if(decision.decision!=='bind'||detectDoubleLighting({assetId:group.members[0].assetId,lightmapBound:true}).risky)throw Error('Q2 lightmap binding denied');
 const res=await fetch(spec.uri+'?v='+spec.sha256,{signal});if(!res.ok)throw Error('lightmap HTTP '+res.status);
 const bytes=await res.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 signal.throwIfAborted();
 if(bytes.byteLength!==spec.bytes||hash!==spec.sha256)throw Error('lightmap integrity mismatch');
 const png=new DataView(bytes),size=spec.atlasSize;
 if(bytes.byteLength<45||png.getUint32(0)!==0x89504e47||png.getUint32(4)!==0x0d0a1a0a||png.getUint32(16)!==size||png.getUint32(20)!==size||png.getUint8(24)!==8||png.getUint8(25)!==2)throw Error('lightmap must be RGB8 PNG');
 for(let i=8;i<bytes.byteLength;){
  if(i+12>bytes.byteLength)throw Error('invalid PNG chunk');
  const length=png.getUint32(i),tag=png.getUint32(i+4);
  if(![0x49484452,0x49444154,0x49454e44].includes(tag)||i+12+length>bytes.byteLength)throw Error('lightmap PNG has unsupported color metadata');
  i+=12+length;
 }
 const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 let texture:Texture|undefined;const materials:StandardMaterial[]=[];
 try{
  signal.throwIfAborted();
  if(image.width!==size||image.height!==size)throw Error('lightmap decoded dimensions mismatch');
  const canvas=new OffscreenCanvas(size,size),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('RGB8 decode unavailable');
  ctx.drawImage(image,0,0);const rgba=ctx.getImageData(0,0,size,size).data;
  const half=new Uint16Array(rgba.length);
  for(let i=0;i<rgba.length;i+=4){
   if(rgba[i+3]!==255)throw Error('lightmap alpha not opaque');
   for(let k=0;k<3;k++)half[i+k]=FloatPacking.float2Half(rgba[i+k]*spec.linearScale/255);
   half[i+3]=0x3c00;
  }
  texture=new Texture(device,{name:'uw-static-lightmap:'+group.id,width:size,height:size,format:PIXELFORMAT_RGBA16F,
   mipmaps:false,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});
  (texture.lock() as Uint16Array).set(half);texture.unlock();
  // Per-placement clones: never mutate shared source material or lightmap
  // other instances. Disable runtime lights and environment only on this
  // baked static V; host must opt out when local lighting changes.
  const cloned=new Map<StandardMaterial,StandardMaterial>();
  for(const mesh of meshes){
   const source=mesh.material as StandardMaterial;let mat=cloned.get(source);
   if(!mat){
    mat=source.clone();materials.push(mat);cloned.set(source,mat);
    mat.lightMap=texture;mat.lightMapUv=1;mat.lightMapChannel='rgb';
    mat.useLighting=false;mat.useSkybox=false;mat.update();
   }
   mesh.material=mat;
  }
  let released=false;
  return {decodedBytes:half.byteLength,release(){if(released)return;released=true;for(const m of materials)m.destroy();texture!.destroy()}};
 }catch(e){for(const m of materials)m.destroy();texture?.destroy();throw e}
 finally{image.close()}
}
