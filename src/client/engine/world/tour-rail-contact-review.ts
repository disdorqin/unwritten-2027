import {createTourRailRide,type TourRailRoutePoint,type TourRailStop} from './tour-rail-ride';
import {tourRailClock} from '../../../shared/world-v4/tour-rail-clock';
import {tourRailBodyBlocks} from '../../../shared/world-v4/tour-rail-body';
import type {SupportIndex,SurfaceBounds} from '../physics/support';

/** Isolated review only. No automatic install, wire handler, client motion, seat or entry grant.
 * Both peers must supply the same accepted absolute server timestamp, never local wall time. */
export function prepareTourRailContact(support:SupportIndex, route:readonly TourRailRoutePoint[], stops:readonly TourRailStop[], bounds:SurfaceBounds){
  if(stops.length!==Object.keys(tourRailClock.distances).length||new Set(stops.map(s=>s.id)).size!==stops.length||stops.some(s=>!Object.hasOwn(tourRailClock.distances,s.id)))throw Error('tour rail source stops mismatch');
  const exact=stops.map(s=>({...s,distance:tourRailClock.distances[s.id]}));
  let ended=false,release:(()=>void)|undefined,last:number|undefined,ride:ReturnType<typeof createTourRailRide>|undefined;
  let cars:ReturnType<typeof createTourRailRide>['vehicles']=[];
  return {
    latch(acceptedServerMs:number){
      if(ended||!Number.isSafeInteger(acceptedServerMs)||acceptedServerMs<0||last!==undefined&&acceptedServerMs<last)return false;
      if(last===acceptedServerMs)return true;
      if(!ride)ride=createTourRailRide(route,exact,tourRailClock.length,()=>acceptedServerMs);
      else ride.update((acceptedServerMs-last!)/1000);
      cars=ride.vehicles;last=acceptedServerMs;
      release??=support.registerSurface({id:'review.tour-rail.vehicle-body',domainId:'town',chunkId:'town-rail',bounds,obstacleOnly:true,sample:()=>null,blocksBody:q=>tourRailBodyBlocks(cars,q.east,q.north,q.standH,q.bodyHeight,q.radius)});
      return true;
    },
    close(){ended=true;release?.();release=undefined;cars=[];ride=undefined;},
  };
}
