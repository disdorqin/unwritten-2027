import type {GraphNode} from 'playcanvas';
import {bindTourRailVisual} from './tour-rail-visual';
import {originalTourDisplayClock} from './original-tour-display-clock';
import type {TourRailRide} from './tour-rail-ride';
const leased=new WeakMap<object,ReturnType<typeof originalTourDisplayClock<TourRailRide['vehicles']>>>();
export function leaseOriginalTourArt(owner:object,subtree:GraphNode,sha:string,clockAt:(ms:number)=>TourRailRide,onVehicles?:(vehicles:TourRailRide['vehicles'])=>void){
 if(leased.has(owner))throw Error('original train already mounted');
 const bind=bindTourRailVisual(subtree);if(!bind)throw Error('original train hierarchy absent');
 const clock=originalTourDisplayClock(sha,clockAt,vehicles=>{if(!bind(vehicles))return false;onVehicles?.(vehicles);return true;});leased.set(owner,clock);
 return ()=>{if(leased.get(owner)===clock){clock.close();leased.delete(owner);}};
}
export const originalTourArtFor=(owner:object)=>leased.get(owner);
