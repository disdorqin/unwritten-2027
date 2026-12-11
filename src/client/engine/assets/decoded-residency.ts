/** Exact object identity accounting for PlayCanvas container-owned static
 * allocations. This is a post-decode admission estimate, not driver VRAM or
 * whole process heap. Other per-instance and renderer allocations are separate. */
import {Texture,VertexBuffer,IndexBuffer,type Mesh,type Asset} from 'playcanvas';
export interface DecodedContainerFootprint {
 readonly buffers:ReadonlySet<VertexBuffer|IndexBuffer>;
 readonly textures:ReadonlySet<Texture>;
 readonly complete:boolean;
}
export interface DecodedContainerLimits {
 gpuEstimatedBytes:number;
 retainedBufferBytes:number;
}
export interface DecodedAdmissionEstimate {
 gpuEstimatedBytes:number;
 retainedBufferBytes:number;
 conservativeUnknownBytes:number;
}
export interface DecodedResidency {
 containers:number;incompleteContainers:number;
 vertexBufferBytes:number;indexBufferBytes:number;textureGpuEstimatedBytes:number;
 gpuEstimatedBytes:number;retainedBufferBytes:number;knownTextureDataBytes:number;
 opaqueTextureSources:number;buffers:number;textures:number;
}
type Resource={renders?:Asset[];textures?:Asset[];animations?:Asset[];gsplats?:Asset[];
 data?:{nodeInstancingMap?:Map<unknown,unknown>;skins?:unknown[]}};
const size=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export function inspectDecodedContainer(raw:unknown):DecodedContainerFootprint{
 const r=raw as Resource,buffers=new Set<VertexBuffer|IndexBuffer>(),textures=new Set<Texture>();
 let complete=!!r&&Array.isArray(r.renders)&&Array.isArray(r.textures);
 if(!complete)return {buffers,textures,complete:false};
 if(r.animations?.length||r.gsplats?.length||r.data?.nodeInstancingMap?.size||r.data?.skins?.length)complete=false;
 for(const a of r.renders!){
  const meshes=(a.resource as {meshes?:Mesh[]}|null)?.meshes;
  if(!Array.isArray(meshes)){complete=false;continue}
  for(const mesh of meshes){
   if(mesh.morph||mesh.skin)complete=false;
   if(mesh.vertexBuffer instanceof VertexBuffer&&size(mesh.vertexBuffer.numBytes))buffers.add(mesh.vertexBuffer);else complete=false;
   for(const ib of mesh.indexBuffer??[]){if(ib instanceof IndexBuffer&&size(ib.numBytes))buffers.add(ib);else if(ib)complete=false}
  }
 }
 for(const a of r.textures!){
  if(a.resource instanceof Texture&&size(a.resource.gpuSize))textures.add(a.resource);else complete=false;
 }
 return {buffers,textures,complete};
}
export function summarizeDecodedContainers(footprints:Iterable<DecodedContainerFootprint|undefined>):DecodedResidency{
 const buffers=new Set<VertexBuffer|IndexBuffer>(),textures=new Set<Texture>(),storage=new Set<ArrayBufferLike>(),textureData=new Set<ArrayBufferLike>();
 let containers=0,incompleteContainers=0,vertexBufferBytes=0,indexBufferBytes=0,textureGpuEstimatedBytes=0,opaqueTextureSources=0;
 for(const f of footprints){
  containers++;if(!f?.complete)incompleteContainers++;
  for(const b of f?.buffers??[])buffers.add(b);
  for(const t of f?.textures??[])textures.add(t);
 }
 for(const b of buffers){
  if(b instanceof VertexBuffer)vertexBufferBytes+=b.numBytes;else indexBufferBytes+=b.numBytes;
  const s:unknown=b.storage;if(s instanceof ArrayBuffer)storage.add(s);else if(ArrayBuffer.isView(s))storage.add(s.buffer);
 }
 for(const t of textures){
  textureGpuEstimatedBytes+=t.gpuSize;
  // Public level-zero source only: exact typed data if exposed, otherwise
  // browser-native decoded image memory is opaque, never inferred as zero.
  const source=t.getSource();
  if(ArrayBuffer.isView(source))textureData.add(source.buffer);
  else if(source instanceof ArrayBuffer)textureData.add(source);
  else opaqueTextureSources++;
 }
 const sum=(s:Set<ArrayBufferLike>)=>[...s].reduce((n,b)=>n+b.byteLength,0);
 return {containers,incompleteContainers,vertexBufferBytes,indexBufferBytes,textureGpuEstimatedBytes,
  gpuEstimatedBytes:vertexBufferBytes+indexBufferBytes+textureGpuEstimatedBytes,retainedBufferBytes:sum(storage),
  knownTextureDataBytes:sum(textureData),opaqueTextureSources,buffers:buffers.size,textures:textures.size};
}

/** Reserve a conservative amount for decoded resources the engine exposes
 * opaquely (for example EXT_mesh_gpu_instancing or browser-native images).
 * Encoded GLB size is a lower-bound signal, never reported as measured VRAM. */
export function estimateDecodedAdmission(residency:Pick<DecodedResidency,'gpuEstimatedBytes'|'retainedBufferBytes'>,
 incompleteEncodedBytes:Iterable<number>, expansion=4):DecodedAdmissionEstimate{
 if(!Number.isFinite(expansion)||expansion<1)throw new RangeError('decoded expansion');
 let conservativeUnknownBytes=0;
 for(const bytes of incompleteEncodedBytes){
  if(!Number.isSafeInteger(bytes)||bytes<0)throw new RangeError('incomplete encoded bytes');
  conservativeUnknownBytes+=bytes*expansion;
 }
 return {gpuEstimatedBytes:residency.gpuEstimatedBytes+conservativeUnknownBytes,
  retainedBufferBytes:residency.retainedBufferBytes+conservativeUnknownBytes,conservativeUnknownBytes};
}

/** Conservative byte weight for one indivisible post-decode scene mount job. */
export function decodedContainerMountWeight(footprint:DecodedContainerFootprint|undefined,encodedBytes?:number):number{
 let knownGpuBytes=0;
 for(const b of footprint?.buffers??[])knownGpuBytes+=b.numBytes;
 for(const t of footprint?.textures??[])knownGpuBytes+=t.gpuSize;
 const unknownReserve=footprint?.complete?0:(Number.isSafeInteger(encodedBytes)&&encodedBytes!>0?encodedBytes!*4:knownGpuBytes);
 return Math.max(1,knownGpuBytes+unknownReserve);
}
