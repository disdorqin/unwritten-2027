import {StandardMaterial,type Application,type Entity} from 'playcanvas';
import {originalMineProductionRockPin} from '../../../shared/original-mine-production-rock-pin';
import type {ContainerRegistry,LoadedContainer,LoadKey} from '../assets/registry';
import {originalMineCutMatrix,originalMineCutRoot} from './original-first-mine-deep-works-art';

export {originalMineProductionRockPin};
type Registry=Pick<ContainerRegistry,'load'|'acquire'|'release'|'unload'|'disposeInstance'|'currentGeneration'>;
type Identity=Pick<LoadKey,'backendGeneration'|'deviceGeneration'>;
const active=new WeakSet<Entity>();
const exactFrame=(e:Entity)=>originalMineCutMatrix.every((v,i)=>Math.abs(e.getWorldTransform().data[i]!-v)<.001);

/** Presentation lease only. Retain the original R1 node and any children
 * which own gameplay, deep-work props, or support. Never override an index
 * aperture/alternate shell. The caller owns domain and renderer lifetime. */
export async function mountOriginalMineProductionRock(o:{app:Application;containers:Registry;owner:Entity;signal:AbortSignal;identity:Identity}){
 const {app,containers,owner,signal}=o;
 const parent=owner.parent,generation=containers.currentGeneration;
 signal.throwIfAborted();
 if(owner.name!==originalMineCutRoot||!parent||active.has(owner))throw Error('production mine rock source unavailable');
 const renders=owner.findComponents('render').filter(r=>r.meshInstances.length===1&&
  r.meshInstances[0]!.mesh?.vertexBuffer?.numVertices===50646);
 const frame=renders[0]?.entity,source=renders[0]?.meshInstances[0],sourceMesh=source?.mesh;
 if(renders.length!==1||!frame||!source||!sourceMesh||!source.visible||!exactFrame(frame)||
  sourceMesh.primitive.length!==1||sourceMesh.primitive[0]?.indexed||sourceMesh.primitive[0]?.count!==50646)
  throw Error('production mine rock requires exact uncut render owner');
 const p=originalMineProductionRockPin;
 const key:LoadKey={...o.identity,assetId:'original-mine-production-rock-r1',revision:p.sha256,
  uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]};
 let entry:LoadedContainer|undefined,visual:Entity|undefined,acquired=false,released=false,swapped=false;
 const live=()=>owner.parent===parent&&!!frame.parent&&source.mesh===sourceMesh&&
  !sourceMesh.primitive[0]?.indexed&&sourceMesh.primitive[0]?.count===50646&&containers.currentGeneration===generation;
 const tick=()=>{if(!live())release();};
 const release=()=>{
  if(released)return;released=true;
  signal.removeEventListener('abort',release);app.off('update',tick);
  if(visual)visual.enabled=false;
  if(swapped)source.visible=true;
  try{if(entry&&visual)containers.disposeInstance(entry,visual);}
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
  if(!live()||!source.visible||!exactFrame(frame)||!containers.acquire(key))throw Error('production mine rock source retired before swap');
  acquired=true;visual=entry.instantiate(key.assetId);visual.name=key.assetId;visual.enabled=false;
  const candidate=visual.findByName('original-production-mine-rock');
  const candidateRenders=visual.findComponents('render');
  const r=candidateRenders[0];
  if(!candidate||!r||candidateRenders.length!==1||r.entity!==candidate||r.meshInstances.length!==3||
   r.meshInstances.some(m=>!(m.material instanceof StandardMaterial)||!m.material.diffuseMap)||!exactFrame(candidate as Entity))
   throw Error('production mine rock decoded identity mismatch');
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
