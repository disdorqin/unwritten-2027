import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tourRailClock} from '../../../src/shared/world-v4/tour-rail-clock';
import {tourRailBodyBlocks} from '../../../src/shared/world-v4/tour-rail-body';
import {createTourRailRide} from '../../../src/client/engine/world/tour-rail-ride';
import {createTownRailway} from '../../../tools/voxel-tavern/town-blockout/town-railway';
import {createTerrainGrid} from '../../../tools/voxel-tavern/town-blockout/terrain';
test('authored phase-0 occupied point clears after departure; moving ENH body reproduces original across full cycle',()=>{
 const doc=JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json',import.meta.url),'utf8'));
 let t=0;const original=createTownRailway(createTerrainGrid(),()=>t),ride=createTourRailRide(doc.route.samples,doc.stops,doc.route.length,()=>0);
 const fixed=[348.9221,26.9998,10.51,1.6,.3] as const;
 const ci=original.group.children.findIndex(c=>c.children.some(n=>n.name==="tour-train-under-seat"));// V8 may differ in math-library rounding at the sub-picometre level.
 assert.ok(Math.abs(tourRailClock.length-original.route.length)<1e-9);
 assert.deepEqual(Object.keys(tourRailClock.distances),original.stops.map(s=>s.id));
 for(const stop of original.stops)assert.ok(Math.abs(tourRailClock.distances[stop.id]-stop.distance)<1e-9,stop.id);
 const precise=createTourRailRide(doc.route.samples,doc.stops.map((s:import('../../../src/client/engine/world/tour-rail-ride').TourRailStop)=>({...s,distance:tourRailClock.distances[s.id]})),tourRailClock.length,()=>0);let maxDrift=0,maxExactDrift=0,exactMismatch=0;let last=true,firstClear=-1,n=0,occupied=0,free=0;
 for(let sec=0;sec<=394;sec++){
   t=sec*1000;original.update(sec?1:0);ride.update(sec?1:0);precise.update(sec?1:0);const captured=ride.vehicles,pc=precise.vehicles;
   const cars=captured.map((p,i)=>{const m=original.group.children[ci+i-1],dir=m.position.clone().set(0,0,1).applyQuaternion(m.quaternion);
   maxExactDrift=Math.max(maxExactDrift,Math.hypot(pc[i].east-m.position.x,pc[i].height-m.position.y,pc[i].north+m.position.z));
   maxDrift=Math.max(maxDrift,Math.hypot(p.east-m.position.x,p.height-m.position.y,p.north+m.position.z));
   return {east:m.position.x,north:-m.position.z,height:m.position.y,yaw:Math.atan2(dir.x,-dir.z),pitch:Math.asin(dir.y)};});
   const fixedHit=tourRailBodyBlocks(cars,...fixed);assert.equal(fixedHit,original.vehicleBlocks(...fixed));
   if(!sec)assert.ok(fixedHit);if(last&&!fixedHit&&firstClear<0)firstClear=sec;last=fixedHit;
   for(const p of cars)for(const dx of [-3.41,-1.37,0,1.37,3.41])for(const dn of [-3.05,.12,2.81])for(const dh of [-2,.17,2.53,4.04]){
     const args=[p.east+dx,p.north+dn,p.height+dh,1.61,.31] as const;
     const expected=original.vehicleBlocks(...args);if(tourRailBodyBlocks(pc,...args)!==expected)exactMismatch++;assert.equal(tourRailBodyBlocks(cars,...args),expected,'sec='+sec+' '+args);n++;if(expected)occupied++;else free++;
   }
 }
 assert.ok(firstClear>0&&firstClear<60);assert.ok(last);assert.ok(occupied&&free);assert.equal(exactMismatch,0);assert.ok(maxExactDrift<.00006);
 console.log({firstClear,totalComparisons:n,occupied,free,maxDrift,maxExactDrift,exactMismatch});
});
