import type {Entity} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import {bindOriginalUpperCabin,originalUpperCabinKey,type UpperCabinPose} from './original-upper-cabin-visuals';
type View=UpperCabinPose&{rideId:string;line?:1|2};
const frontPin={uri:'/models/world-v4/legacy/original-front-cabin-r1/cabin.glb',sha256:'e6e0a4cc7e42fbf2492d597205b1820a38876c93da3ddaed267b3b29c971cf1b',bytes:20616,kind:'V' as const};
const frontKey={assetId:'original-front-cabin',uri:frontPin.uri,contentHash:frontPin.sha256,byteLength:frontPin.bytes,verifiedPins:[frontPin]};
/** The original front car has a fixed world yaw, no moving door and its
 * geometry origin is the floor (upper line's origin is the cable). */
const bindFront=(entity:Entity)=>({present(p:UpperCabinPose|undefined){entity.enabled=!!p;if(p)entity.setPosition(p.east,p.height,-p.north);},release(){entity.enabled=false;}});
/** Read-only vehicle renderer; never owns clocks, permission, occupancy, or camera.
 * Late downloads must not display another ride after a reconnect/exit. */
export function createOccupiedUpperCabin(world:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,error:(e:unknown)=>void){
 let currentRoot:Entity|undefined,latest:View|undefined,night=false,active:AbortController|undefined,releaseMesh:(()=>void)|undefined,
   binding:ReturnType<typeof bindOriginalUpperCabin>|undefined,retryAt=0;
 const clear=()=>{active?.abort();active=undefined;releaseMesh?.();releaseMesh=undefined;binding=undefined;currentRoot=undefined;latest=undefined;retryAt=0;};
 const update=(v:View|undefined,dark=false,changedPose=false)=>{
   if(!v){if(latest)clear();return;}
   // The station observer and rider refer to the same physical car. Only
   // a different line/cabin requires a different model. Reuse the existing
   // verified instance, but always present the latest accepted frame.
   if(latest&&(latest.cabin!==v.cabin||latest.line!==v.line))clear();
   const changed=changedPose||v!==latest||dark!==night;latest=v;night=dark;
   if(binding){if(changed)binding.present(v,night);return;}
   if(active||performance.now()<retryAt)return;
   const controller=new AbortController();active=controller;
   const key=v.line===1?frontKey:originalUpperCabinKey(v.cabin);
   void pool.load(key,{signal:controller.signal}).then(entry=>{
     if(controller.signal.aborted||!latest)return;
     if(!pool.acquire(key))throw Error('verified cabin container no longer resident');
     let entity:Entity|undefined;
     releaseMesh=()=>{binding?.release();if(entity)pool.disposeInstance(entry,entity);pool.release(key);};
     entity=entry.instantiate(key.assetId);binding=v.line===1?bindFront(entity):bindOriginalUpperCabin(entity,v.cabin);
     world.addChild(entity);binding.present(latest,night);currentRoot=entity;
   }).catch(e=>{if(!controller.signal.aborted){releaseMesh?.();releaseMesh=undefined;binding=undefined;currentRoot=undefined;retryAt=performance.now()+5000;error(e);}})
    .finally(()=>{if(active===controller)active=undefined;});
 };
 return {update,clear,drawRoot:(rideId:string)=>latest?.rideId===rideId&&binding?currentRoot:undefined};
}

/** Exactly one visual per physical cabin. Rider poses take precedence over
 * station snapshots; neither source is permitted to drive the guest. */
export function createCableSceneVisual(world:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,error:(e:unknown)=>void,clock=()=>performance.now()){
 const slots=[createOccupiedUpperCabin(world,pool,error),createOccupiedUpperCabin(world,pool,error)];
 let prior:import('../../../shared/cable-ride').CableStationScene|undefined,receivedAt=0;
 type Track={target:View;from?:View;scratch?:View;start:number;duration:number};
 let tracks:Track[]=[],riderTrack:Track|undefined,riderAt=0;
 const read=(s:Track,now:number)=>{
  if(!s.from||!s.scratch||now-s.start>=s.duration)return s.target;
  const a=Math.max(0,(now-s.start)/s.duration),p=s.scratch,f=s.from,t=s.target;
  p.east=f.east+(t.east-f.east)*a;p.north=f.north+(t.north-f.north)*a;p.height=f.height+(t.height-f.height)*a;
  p.heading=f.heading+Math.atan2(Math.sin(t.heading-f.heading),Math.cos(t.heading-f.heading))*a;
  return p;
 };
 return {drawRoot:(car:{rideId:string;cabin:0|1})=>slots[car.cabin].drawRoot(car.rideId),clear(){slots.forEach(s=>s.clear());prior=undefined;tracks=[];receivedAt=0;riderTrack=undefined;riderAt=0;},
  update(ride:View|undefined,scene:typeof prior,night:boolean){
   const now=clock();
   if(ride!==riderTrack?.target){
    const elapsed=now-riderAt,old=riderTrack&&read(riderTrack,now);
    // Both original cars and the rider camera use the same two accepted
    // samples. Never extrapolate; do not smear recovery or a changed ticket.
    const blend=!!ride&&!!old&&old.rideId===ride.rideId&&old.line===ride.line&&old.cabin===ride.cabin&&
      elapsed>0&&elapsed<=650&&Math.hypot(old.east-ride.east,old.north-ride.north,old.height-ride.height)<=elapsed*.015+.08;
    riderTrack=ride?{target:ride,start:now,duration:blend?Math.min(elapsed,140):0,...(blend?{from:{...old},scratch:{...ride}}:{})}:undefined;
    riderAt=now;
   }
   if(scene!==prior){
    const since=now-receivedAt;
    tracks=scene?scene.cabins.map((p,i)=>{
     const target={cabin:p.cabin,east:p.east,north:p.north,height:p.height,heading:p.carView?.heading??0,doorOpen:p.carView?.doorOpen??false,line:scene.line,rideId:'station:'+scene.line+':'+scene.epoch};
     const old=tracks[i],f=old&&read(old,now),delta=f&&Math.hypot(f.east-target.east,f.north-target.north,f.height-target.height);
     // Only interpolate two accepted samples, never extrapolate, invent a car clock or move a guest.
     if(f&&f.rideId===target.rideId&&delta&&delta<20&&since>0&&since<900)
      return {target,from:{...f},scratch:{...target},start:now,duration:Math.min(since,350)};
     return {target,start:now,duration:0};
    }):[];prior=scene;receivedAt=now;
   }
   const rider=riderTrack&&read(riderTrack,now);
   for(const i of [0,1] as const){
    const track=rider?.cabin===i?riderTrack:tracks[i],p=track&&read(track,now);
    slots[i].update(p,night,!!p&&p===track?.scratch);
   }
   return rider;
  }};
}
