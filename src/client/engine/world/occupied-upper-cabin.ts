import type {Entity} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import {bindOriginalUpperCabin,originalUpperCabinKey,type UpperCabinPose} from './original-upper-cabin-visuals';
type View=UpperCabinPose&{rideId:string};
/** Passenger-only renderer; never owns clocks, permission, occupancy, or camera.
 * Late downloads must not display another ride after a reconnect/exit. */
export function createOccupiedUpperCabin(world:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,error:(e:unknown)=>void){
 let latest:View|undefined,night=false,active:AbortController|undefined,releaseMesh:(()=>void)|undefined,
   binding:ReturnType<typeof bindOriginalUpperCabin>|undefined,retryAt=0;
 const clear=()=>{active?.abort();active=undefined;releaseMesh?.();releaseMesh=undefined;binding=undefined;latest=undefined;retryAt=0;};
 const update=(v:View|undefined,dark=false)=>{
   if(!v){if(latest)clear();return;}
   if(latest&&(latest.rideId!==v.rideId||latest.cabin!==v.cabin))clear();
   const changed=v!==latest||dark!==night;latest=v;night=dark;
   if(binding){if(changed)binding.present(v,night);return;}
   if(active||performance.now()<retryAt)return;
   const controller=new AbortController();active=controller;
   const key=originalUpperCabinKey(v.cabin);
   void pool.load(key,{signal:controller.signal}).then(entry=>{
     if(controller.signal.aborted||!latest)return;
     if(!pool.acquire(key))throw Error('verified cabin container no longer resident');
     let entity:Entity|undefined;
     releaseMesh=()=>{binding?.release();if(entity)pool.disposeInstance(entry,entity);pool.release(key);};
     entity=entry.instantiate(key.assetId);binding=bindOriginalUpperCabin(entity,v.cabin);
     world.addChild(entity);binding.present(latest,night);
   }).catch(e=>{if(!controller.signal.aborted){releaseMesh?.();releaseMesh=undefined;binding=undefined;retryAt=performance.now()+5000;error(e);}})
    .finally(()=>{if(active===controller)active=undefined;});
 };
 return {update,clear};
}
