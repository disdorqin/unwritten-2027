import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import { readFileSync } from 'node:fs';
const root=process.env.F1_ORIGINAL_ROOT||process.cwd(),task=process.cwd();
const {createTourRailRide}=await import(pathToFileURL(root+'/src/client/engine/world/tour-rail-ride.ts').href);
const {tourRailClock} = await import(pathToFileURL(root+'/src/shared/world-v4/tour-rail-clock.ts').href);
const {originalRailPassenger}=await import(pathToFileURL(task+'/src/presence/policy/original-tour-rail-passenger.ts').href);
const j=JSON.parse(readFileSync(root+'/assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json','utf8'));
const stops=j.stops.map((s:any)=>({...s,distance:tourRailClock.distances[s.id]}));
const route=createTourRailRide(j.route.samples,stops,tourRailClock.length,()=>Date.UTC(2026,0,1));
let owned=false,feet=stops[0];const within=(e:number,n:number,g:number)=>stops.some((s:any)=>Math.hypot(e-s.east,n-s.north)<=2.26&&Math.abs(g-s.ground)<.001);
const a=originalRailPassenger(route,{foot:()=>({...feet,grounded:true,domainId:'town',busy:false}),canStand:within,
enter(){if(owned)return false;return owned=true},leave(p:any){if(!owned)return false;feet=p;owned=false;return true},owns:()=>owned});
const results=[];let samples=0,travel=0;
for(let i=0;i<stops.length;i++){
 const from=stops[i],to=stops[(i+1)%stops.length];assert.equal(route.currentStop.id,from.id);assert(a.board());assert(owned);
 let prior=a.seat(),moved=false;
 for(let ticks=0;ticks<1000;ticks++){route.update(.2);const seat=a.seat();assert(seat&&Number.isFinite(seat.height));samples++;
 travel+=Math.hypot(seat.east-prior.east,seat.north-prior.north);prior=seat;
 if(!route.currentStop){moved=true;assert(!a.exit());}else if(route.currentStop.id===to.id&&moved)break;}
 assert.equal(route.currentStop.id,to.id);assert(a.exit());assert(!owned&&!a.seat());assert(within(feet.east,feet.north,feet.ground));results.push(from.id+' -> '+to.id);
}
console.log(JSON.stringify({scope:'server passenger adapter + original 5a route/timetable; stop-position fixture only, not a live client/ground authority',legs:results,sampled:samples,travel,routeLength:tourRailClock.length}));
