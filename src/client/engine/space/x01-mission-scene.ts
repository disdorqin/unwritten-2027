/** Production X01 mission scene lease.
 *
 * The mission wire, reducer and journal are server-owned. This module only
 * renders the accepted projection: it mounts the pinned landing-kit hull for
 * each actor role, positions them in a local frame around the player ship, and
 * exposes a `SpaceMissionSceneLease` whose identity matches the accepted
 * mission. Controls are never armed unless this lease is ready AND matches the
 * live owner, so a stale or half-mounted scene cannot authorize flight.
 */
import {Entity,Vec3,Quat,type Application} from 'playcanvas';
import {ContainerRegistry,type LoadKey} from '../assets/registry';
import type {SpaceMissionSceneLease} from '../player/space-mission-input';
import type {SpaceMissionPresentation} from '../network/space-mission-bridge';
import {x01LandingKitPins,type X01HullRole} from '../../../shared/world-v4/space/x01-landing-kit-pins';

type Role=X01HullRole;
/** Pinned landing-kit hulls, shared with the formal host and the package
 * verifier so a drift fails closed in all three. */
const hulls=x01LandingKitPins;

/** The reducer works in station metres. The view keeps a 1:1 local frame
 * around the player ship, which is what the float32 scene can represent
 * exactly; the huge dock-orbit magnitude is cancelled by that subtraction, so
 * no second coordinate system is invented. Offsets beyond the render radius
 * are clamped instead of being scaled away. */
const VIEW_SCALE=1;
const RENDER_RADIUS_M=600;
const HULL_SIZE_M=12;
const BOLT_SIZE_M=2;
const CAMERA_BACK_M=28;
export type X01MissionScene=Readonly<{
 /** Lease for the exact accepted owner, or undefined while it is not mounted. */
 lease(current:SpaceMissionPresentation|undefined):SpaceMissionSceneLease|undefined;
 /** Drive the scene from the accepted projection. Never moves the walker. */
 update(current:SpaceMissionPresentation|undefined,dt:number):boolean;
 /** Chase camera for the local ship; no authority, presentation only. */
 applyCamera(camera:Entity):boolean;
 diagnostics():{active:boolean;actors:number;ready:boolean;roles:string[]};
 clear():void;
 dispose():void;
}>;
const identity=(p:SpaceMissionPresentation)=>JSON.stringify([p.domainId,p.domainRevision,p.missionId,p.shipId,p.generation,p.departureEventId]);

export function createX01MissionScene(app:Application,containers:ContainerRegistry,onError:(e:unknown)=>void,admitted=true):X01MissionScene{
 const root=new Entity('uw-x01-mission-scene');root.enabled=false;app.root.addChild(root);
 const byActor=new Map<string,{entity:Entity;role:Role}>();
 const loaded=new Map<Role,Entity>();
 let boundIdentity:string|undefined,ready=false,loading=false,disposed=false;
 const roleFor=(role:string):Role=>(role==='interceptor'||role==='escort'||role==='transport-engineering')?role:'expedition';

 async function mount(){
  if(loading||disposed)return;
  loading=true;
  try{
   for(const pin of hulls){
    const role=pin.role;
    if(disposed)return;
    if(loaded.has(role))continue;
    const key:LoadKey={assetId:'uw.space.d19-landing-kit.'+role,revision:pin.sha256,uri:pin.uri,contentHash:pin.sha256,
     byteLength:pin.bytes,verifiedPins:[{uri:pin.uri,sha256:pin.sha256,bytes:pin.bytes,kind:'V'}],
     decoderGeneration:'uw-x01-v1',backendGeneration:String(containers.currentGeneration),deviceGeneration:0};
    const entry=await containers.load(key,{generation:containers.currentGeneration});
    if(disposed)return;
    const template=entry.instantiate('uw-x01-hull-'+role);
    template.enabled=false;
    // Pinned hull scale is authored in station metres; bring one copy into the
    // reduced view frame. Clone per actor so several interceptors coexist.
    template.setLocalScale(HULL_SIZE_M,HULL_SIZE_M,HULL_SIZE_M);
    loaded.set(role,template);
   }
   ready=loaded.size===Object.keys(hulls).length;
  }catch(e){ready=false;onError(e);}
  finally{loading=false;}
 }

 function ensureActor(actorId:string,role:Role){
  const existing=byActor.get(actorId);
  if(existing)return existing;
  const template=loaded.get(role)??loaded.get('expedition');
  if(!template)return;
  const clone=template.clone() as Entity;
  clone.name='uw-x01-actor-'+actorId;
  clone.enabled=true;
  root.addChild(clone);
  const entry={entity:clone,role};
  byActor.set(actorId,entry);
  return entry;
 }

 function update(current:SpaceMissionPresentation|undefined,dt:number){
  void dt;
  if(!admitted||disposed||!current){return false;}
  void mount();
  if(!ready)return false;
  const player=current.actors.find(a=>a.id==='player');
  if(!player)return false;
  const origin=player.position;
  const unary=(q:{x:number;y:number;z:number;w:number})=>new Quat(q.x,q.y,q.z,q.w);
  if(root.enabled!==true)root.enabled=true;
  const seen=new Set<string>();
  for(const actor of current.actors){
   seen.add(actor.id);
   const entry=ensureActor(actor.id,roleFor(String(actor.role)));
   if(!entry)continue;
   const off=(v:number)=>Math.max(-RENDER_RADIUS_M,Math.min(RENDER_RADIUS_M,v*VIEW_SCALE));
   const dx=off(actor.position.x-origin.x),dy=off(actor.position.y-origin.y),dz=off(actor.position.z-origin.z);
   entry.entity.setLocalPosition(dx,dy,dz);
   entry.entity.setLocalRotation(unary(actor.orientation));
  }
  // A bolt is presentation only; one reused mesh per accepted bolt id.
  for(const bolt of current.bolts){
   const id='bolt:'+String(bolt.id);
   seen.add(id);
   const entry=byActor.get(id);
   if(entry){
    const clamp=(v:number)=>Math.max(-RENDER_RADIUS_M,Math.min(RENDER_RADIUS_M,v*VIEW_SCALE));
    entry.entity.setLocalPosition(clamp(bolt.position.x-origin.x),clamp(bolt.position.y-origin.y),clamp(bolt.position.z-origin.z));
   }else{
    const template=loaded.get('interceptor');
    if(!template)continue;
    const clone=template.clone() as Entity;
    clone.name='uw-x01-bolt-'+String(bolt.id);
    clone.enabled=true;
    clone.setLocalScale(BOLT_SIZE_M,BOLT_SIZE_M,BOLT_SIZE_M);
    root.addChild(clone);
    byActor.set(id,{entity:clone,role:'interceptor'});
   }
  }
  for(const [id,entry] of byActor)if(!seen.has(id)){entry.entity.destroy();byActor.delete(id);}
  boundIdentity=identity(current);
  return true;
 }

 return Object.freeze({
  lease(current){
   if(disposed||!current||!ready||!root.enabled||boundIdentity!==identity(current))return;
   return Object.freeze({domainId:current.domainId,domainRevision:current.domainRevision,missionId:current.missionId,
    shipId:current.shipId,generation:current.generation,departureEventId:current.departureEventId,ready:()=>!disposed&&ready});
  },
  update,
  applyCamera(camera:Entity){
   if(disposed||!root.enabled||!ready)return false;
   const ship=byActor.get('player')?.entity;
   if(!ship)return false;
   const p=ship.getLocalPosition();
   // Chase from behind and above in the ship's orientation frame. A fixed
   // world-Z camera becomes a nose-on spectator as soon as the pilot turns.
   const rotation=ship.getLocalRotation();
   const back=rotation.transformVector(new Vec3(0,0,CAMERA_BACK_M));
   const above=rotation.transformVector(new Vec3(0,CAMERA_BACK_M*.35,0));
   camera.setPosition(new Vec3(p.x+back.x+above.x,p.y+back.y+above.y,p.z+back.z+above.z));
   camera.lookAt(new Vec3(p.x,p.y,p.z));
   return true;
  },
  diagnostics(){return {active:root.enabled===true,actors:byActor.size,ready,roles:[...loaded.keys()]};},
  clear(){
   for(const [,entry] of byActor)entry.entity.destroy();
   byActor.clear();root.enabled=false;boundIdentity=undefined;
  },
  dispose(){
   if(disposed)return;
   disposed=true;
   try{this.clear();}catch{/* scene teardown is best effort */}
   for(const [,entity] of loaded)try{entity.destroy();}catch{}
   loaded.clear();try{root.destroy();}catch{}
  },
 });
}
