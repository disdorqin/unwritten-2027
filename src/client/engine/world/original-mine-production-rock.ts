import {Mesh,IndexBuffer,INDEXFORMAT_UINT16,BUFFER_STATIC,PRIMITIVE_TRIANGLES,StandardMaterial,type Application,type Entity,type MeshInstance} from 'playcanvas';
import {originalMineProductionRockPin} from '../../../shared/original-mine-production-rock-pin';
import type {ContainerRegistry,LoadedContainer,LoadKey} from '../assets/registry';
import {originalMineCutMatrix,originalMineCutRoot} from './original-first-mine-deep-works-art';
import {mapProductionRockAperture} from './original-mine-production-rock-aperture';

export {originalMineProductionRockPin};
type Registry=Pick<ContainerRegistry,'load'|'acquire'|'release'|'unload'|'disposeInstance'|'currentGeneration'>;
type Identity=Pick<LoadKey,'backendGeneration'|'deviceGeneration'>;
const active=new WeakSet<Entity>();
const exactFrame=(e:Entity)=>originalMineCutMatrix.every((v,i)=>Math.abs(e.getWorldTransform().data[i]!-v)<.001);
function readRock(mesh:Mesh){
 const p=mesh.primitive[0],count=mesh.vertexBuffer?.numVertices??0;
 if(mesh.primitive.length!==1||!count||!p||p.type!==PRIMITIVE_TRIANGLES||p.baseVertex!==0)throw Error('unrecognized rock draw range');
 const positions=new Float32Array(count*3),normals=new Float32Array(count*3),indices:number[]=[];
 if(mesh.getPositions(positions)!==count||mesh.getNormals(normals)!==count)throw Error('unrecognized rock vertex streams');
 if(p.indexed){
  const n=mesh.getIndices(indices);
  if(p.base<0||p.base+p.count>n||n!==indices.length)throw Error('unrecognized rock index range');
  return {positions,normals,indices:indices.slice(p.base,p.base+p.count)};
 }
 if(p.base<0||p.base+p.count>count)throw Error('unrecognized unindexed rock range');
 return {positions,normals,indices:Array.from({length:p.count},(_,i)=>p.base+i)};
}
class ProductionRockCut extends Mesh{
 private released=false;
 constructor(private readonly original:Mesh,indices:Uint16Array){
  super(original.device);original.incRefCount();this.vertexBuffer=original.vertexBuffer;
  try{
   this.indexBuffer=[new IndexBuffer(original.device,INDEXFORMAT_UINT16,indices.length,BUFFER_STATIC,indices)];
   this.aabb=original.aabb.clone();this.primitive=[{type:PRIMITIVE_TRIANGLES,indexed:true,base:0,baseVertex:0,count:indices.length}];
  }catch(error){this.vertexBuffer=null!;super.destroy();original.decRefCount();throw error;}
 }
 override destroy(){
  if(this.released)return;this.released=true;
  this.vertexBuffer=null!;super.destroy();this.original.decRefCount();
  if(this.original.refCount<1)this.original.destroy();
 }
}

/** Presentation lease only. Retain the original R1 node and any children
 * which own gameplay, deep-work props, or support. Only the exact existing
 * canonical aperture may be copied; unknown index changes are rejected. */
export async function mountOriginalMineProductionRock(o:{app:Application;containers:Registry;owner:Entity;signal:AbortSignal;identity:Identity;onSourceChange?:()=>void}){
 const {app,containers,owner,signal}=o;
 const parent=owner.parent,generation=containers.currentGeneration;
 signal.throwIfAborted();
 if(owner.name!==originalMineCutRoot||!parent||active.has(owner))throw Error('production mine rock source unavailable');
 const renders=owner.findComponents('render').filter(r=>r.meshInstances.length===1&&
  r.meshInstances[0]!.mesh?.vertexBuffer?.numVertices===50646);
 const frame=renders[0]?.entity,source=renders[0]?.meshInstances[0],sourceMesh=source?.mesh;
 const primitive=sourceMesh?.primitive[0],indexed=primitive?.indexed===true;
 const expectedDrawCount=indexed?50586:50646;
 if(renders.length!==1||!frame||!source||!sourceMesh||!source.visible||!exactFrame(frame)||
  sourceMesh.primitive.length!==1||primitive?.type!==PRIMITIVE_TRIANGLES||primitive.base!==0||primitive.count!==expectedDrawCount)
  throw Error('production mine rock requires exact R1 render owner');
 const p=originalMineProductionRockPin;
 const key:LoadKey={...o.identity,assetId:'original-mine-production-rock-r1',revision:p.sha256,
  uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]};
 let entry:LoadedContainer|undefined,visual:Entity|undefined,acquired=false,released=false,swapped=false;
 const cuts:{instance:MeshInstance;original:Mesh;cut:ProductionRockCut}[]=[];
 const live=()=>owner.parent===parent&&!!frame.parent&&source.mesh===sourceMesh&&
  sourceMesh.primitive[0]===primitive&&primitive.indexed===indexed&&primitive.count===expectedDrawCount&&containers.currentGeneration===generation;
 const retireChanged=()=>{
  const stillOwned=!signal.aborted&&owner.parent===parent&&!!frame.parent&&containers.currentGeneration===generation;
  release();
  if(stillOwned)o.onSourceChange?.();
 };
 const tick=()=>{if(!live())retireChanged();};
 const release=()=>{
  if(released)return;released=true;
  signal.removeEventListener('abort',release);app.off('update',tick);
  if(visual)visual.enabled=false;
  if(swapped)source.visible=true;
  try{
   for(const {instance,original,cut} of cuts){
    if(instance.mesh===cut)instance.mesh=original;
    if(cut.refCount<1)cut.destroy();
   }
   if(entry&&visual)containers.disposeInstance(entry,visual);
  }
  finally{
   if(acquired)containers.release(key);
   if(entry)containers.unload(key);
   active.delete(owner);
  }
 };
 active.add(owner);
 try{
  entry=await containers.load(key,{signal,generation});
  signal.throwIfAborted();
  if(!live()){retireChanged();throw Error('production mine rock source changed during load');}
  if(!source.visible||!exactFrame(frame)||!containers.acquire(key))throw Error('production mine rock source retired before swap');
  acquired=true;visual=entry.instantiate(key.assetId);visual.name=key.assetId;visual.enabled=false;
  const candidate=visual.findByName('original-production-mine-rock');
  const candidateRenders=visual.findComponents('render');
  const r=candidateRenders[0];
  if(!candidate||!r||candidateRenders.length!==1||r.entity!==candidate||r.meshInstances.length!==3||
   r.meshInstances.some(m=>!(m.material instanceof StandardMaterial)||!m.material.diffuseMap)||!exactFrame(candidate as Entity))
   throw Error('production mine rock decoded identity mismatch');
  if(indexed){
   const meshes=r.meshInstances.map(m=>{if(!m.mesh)throw Error('production mine rock missing mesh');return m.mesh;});
   const remap=mapProductionRockAperture(readRock(sourceMesh),meshes.map(readRock));
   remap.mapped.forEach((indices,i)=>{
    if(!indices)return;
    const instance=r.meshInstances[i]!,original=meshes[i]!,cut=new ProductionRockCut(original,indices);
    cuts.push({instance,original,cut});instance.mesh=cut;
   });
  }
  // The candidate embeds the exact original world frame. Remove its baked
  // transform before rebinding to that same frame, otherwise it applies twice.
  candidate.setLocalPosition(0,0,0);candidate.setLocalEulerAngles(0,0,0);candidate.setLocalScale(1,1,1);
  frame.addChild(visual);
  if(!exactFrame(candidate as Entity)||!live())throw Error('production mine rock rebinding mismatch');
  signal.throwIfAborted();
  source.visible=false;swapped=true;visual.enabled=true;
  signal.addEventListener('abort',release,{once:true});app.on('update',tick);
  return {root:visual,release};
 }catch(error){release();throw error;}
}
