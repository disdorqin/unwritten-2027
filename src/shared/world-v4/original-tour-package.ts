/** Original railway geometry/clock package; not a travel grant. */
import {tourRailClock} from './tour-rail-clock.js';
import {createTourRailRide,type TourRailRoutePoint,type TourRailStop} from './tour-rail-ride.js';
const base='/models/world-v4/legacy/',track='q1/railway/',station='original-tour-r1/';
export const originalTourPackagePins=Object.freeze([
 {uri:base+station+'envelope.json',sha256:'8beac83c7aa22722a9474c4b356829903fe8a2395a7b1e094fbe59324f5e890e',bytes:1253},
 {uri:base+station+'registry.json',sha256:'3e72d4c2741451c4aa864f3760815afa8a691579f44c9c62b32ea2b5701903f4',bytes:3393},
 {uri:base+track+'glb/uw.town.town-rail.town-tour-railway.01.glb',sha256:'d7230985df55252940b47200159fbb03a98d8bd0ba85aea6a5e14d8d680009c2',bytes:796072},
 {uri:base+track+'collision/uw.town.town-rail.town-tour-railway.01.collision.json',sha256:'23bb0d3327ab648556d5116109d7533488fa3a1b30f6373aba86598358e02426',bytes:417967},
 {uri:base+station+'station.glb',sha256:'a4ff771d478524164eee9d6a5f7ac3546d7ef0271197cc88d6cd492d14ecf365',bytes:16784},
 {uri:base+station+'station.collision.json',sha256:'56ef1ccf1a157a88a420ea1c2b961e882b3ffb4fa827c78ec61bbbfcd5b3135b',bytes:1694}
] as const);
export const originalTourRoutePin=Object.freeze({uri:base+station+'route.json',sha256:'9aab51d2e0bb05a55507a7ef2f121d29c95f422cad9647e0f521d1e84fc2ac8e',bytes:67679,source:'q1/railway/q1-tour-rail.json'});
export const originalTourTrackChunk='uw.f1.original-tour.track';
export const originalTourStationChunk='uw.f1.original-tour.station';
export const originalTourStationAsset='uw.town.town-landmark.coaster-station.01';
export const originalTourTrackAsset='uw.town.town-rail.town-tour-railway.01';
/** Call only on the independently SHA-verified route bytes. Both hosts use
 * the same clock and the captured original stop order. */
export function originalTourClockSource(raw:Uint8Array){
 const route=JSON.parse(new TextDecoder().decode(raw)) as {schemaVersion:number;candidateOnly:boolean;mountAllowed:boolean;authority:string;route:{samples:TourRailRoutePoint[]};stops:TourRailStop[]};
 if(route.schemaVersion!==1||!route.candidateOnly||route.mountAllowed||route.authority!=='none'||route.route.samples.length<2||route.route.samples.some(p=>![p.east,p.north,p.height].every(Number.isFinite))||route.stops.length!==Object.keys(tourRailClock.distances).length||new Set(route.stops.map(s=>s.id)).size!==route.stops.length||route.stops.some(s=>!Object.hasOwn(tourRailClock.distances,s.id)||![s.east,s.north,s.ground,s.railY,s.speed,s.yaw].every(Number.isFinite)||s.speed<=0))throw Error('original tour route identity');
 const stops=route.stops.map(s=>Object.freeze({...s,distance:tourRailClock.distances[s.id]}));
 if(stops.some((s,i)=>i>0&&s.distance<=stops[i-1]!.distance))throw Error('original tour stop order');
 return {stops,clockAt:(ms:number)=>createTourRailRide(route.route.samples,stops,tourRailClock.length,()=>ms)};
}
