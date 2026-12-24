import type {GraphNode} from 'playcanvas';
import {bindTourRailVisual} from './tour-rail-visual';
import {originalTourDisplayClock} from './original-tour-display-clock';
import type {TourRailRide,TourRailPose} from './tour-rail-ride';
type Art=ReturnType<typeof originalTourDisplayClock<TourRailRide['vehicles']>>&{eye:()=>TourRailPose|undefined};
const leased=new WeakMap<object,Art>();
export function leaseOriginalTourArt(owner:object,subtree:GraphNode,sha:string,clockAt:(ms:number)=>TourRailRide,onVehicles?:(vehicles:TourRailRide['vehicles'])=>void){
 if(leased.has(owner))throw Error('original train already mounted');
 const bind=bindTourRailVisual(subtree);if(!bind)throw Error('original train hierarchy absent');
 let drawnEye:TourRailPose|undefined;
 const clock=originalTourDisplayClock(sha,clockAt,(vehicles,eye)=>{
  if(!bind(vehicles))return false;
  drawnEye=eye;onVehicles?.(vehicles);return true;
 });
 const art={...clock,eye:()=>clock.ready()?drawnEye:undefined};leased.set(owner,art);
 return ()=>{if(leased.get(owner)===art){art.close();leased.delete(owner);}};
}
export const originalTourArtFor=(owner:object)=>leased.get(owner);
