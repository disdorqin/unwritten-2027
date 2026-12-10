import type {originalTourHostSession} from './original-tour-host-session.js';
import type {originalTourClockSource} from '../../shared/world-v4/original-tour-package.js';
import {tourRailBodyBlocks} from '../../shared/world-v4/tour-rail-body.js';
/** Only install after the original train model/route and station body/ground were certified.
 * Never derive station clearance from client poses or from the route manifest alone. */
export type OriginalTourMount={
 clockAt:(wallMs:number)=>Parameters<typeof originalTourHostSession>[0]&{update(seconds:number):unknown};
 nearStation?:(east:number,north:number,height:number)=>boolean;
 exitable?:(stopId:string)=>boolean;
 stand:(east:number,north:number,height:number)=>boolean;
};
const exits=[[2.25,0],[-2.25,0],[0,2.25],[0,-2.25]] as const;
/** The host must have verified the original V/S closure before invoking this.
 * Every stop is certified by the installed native walking authority, never
 * by the timetable itself. Partial station sets cannot strand passengers. */
export function certifyOriginalTourMount(source:ReturnType<typeof originalTourClockSource>,stand:OriginalTourMount['stand']):OriginalTourMount{
 // Exact stopped consist and original floors must agree, even if the
 // train is currently on a different leg. Never advertise a trapped exit.
 const survey=source.clockAt(0);
 const clear=(s:typeof source.stops[number],east:number,north:number)=>stand(east,north,s.ground)&&!tourRailBodyBlocks(survey.vehiclesAt(s.distance),east,north,s.ground,1.8,.27);
 const exitable=(id:string)=>{const s=source.stops.find(s=>s.id===id);return !!s&&exits.some(([e,n])=>clear(s,s.east+e,s.north+n));};
 for(const s of source.stops)if(!clear(s,s.east,s.north)||!exitable(s.id))throw Error('Original rail stop not certified: '+s.id);
 return {clockAt:source.clockAt,stand,exitable,nearStation:(e,n,h)=>source.stops.some(s=>Math.abs(h-s.ground)<3&&Math.hypot(e-s.east,n-s.north)<10)};
}
