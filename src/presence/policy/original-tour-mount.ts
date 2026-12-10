import type {originalTourHostSession} from './original-tour-host-session.js';
import type {originalTourClockSource} from '../../shared/world-v4/original-tour-package.js';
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
 const exitable=(id:string)=>{const s=source.stops.find(s=>s.id===id);return !!s&&exits.some(([e,n])=>stand(s.east+e,s.north+n,s.ground));};
 for(const s of source.stops)if(!stand(s.east,s.north,s.ground)||!exitable(s.id))throw Error('Original rail stop not certified: '+s.id);
 return {clockAt:source.clockAt,stand,exitable,nearStation:(e,n,h)=>source.stops.some(s=>Math.abs(h-s.ground)<3&&Math.hypot(e-s.east,n-s.north)<10)};
}
