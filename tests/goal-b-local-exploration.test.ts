import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLocalFlightPractice,createGardenObservation,gardenObservationStations,gardenGlideGates,cloudScenicGates} from '../tools/voxel-tavern/town-blockout/goal-b-local-exploration';
import {buildGoalBFloatingGardenTerrain} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain';
import {buildGoalBFloatingGardenDome} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-dome';
import {createGoalBCloudSeaStarport} from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-starport';
import {createGoalBStarportFlight} from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-flight';
import {createFlightThrust} from '../src/shared/flight-thrust';
test('BX06 three observations are on the original surveyed route, reject distant use, reset and release',()=>{
 const terrain=buildGoalBFloatingGardenTerrain('alien-garden-dome'),dome=buildGoalBFloatingGardenDome({supportAt:terrain.supportAt,blocked:terrain.blocked});
 const activity=createGardenObservation(gardenObservationStations(dome.route,dome.anchors));
 try{
  assert.equal(activity.observe(dome.anchors.entry),false);
  for(const p of activity.stations){
   assert.ok(dome.route.some(r=>r.east===p.east&&r.north===p.north));
   assert.equal(dome.blocked(p.east,p.north,p.height,.28,1.8),false);
   assert.equal(activity.observe(p),true);activity.observe(p);
  }
  assert.equal(activity.snapshot().count,3);assert.equal(activity.snapshot().complete,true);
  activity.reset();assert.equal(activity.snapshot().count,0);
  activity.dispose();assert.equal(activity.observe(activity.stations[0]!),false);
 }finally{dome.dispose();terrain.dispose();}
});
test('BX01 actual unmodified aircraft trajectory reaches optional scenic rings',()=>{
 const support=(east:number,north:number)=>500+east*.015+north*.01;
 const apron=createGoalBCloudSeaStarport({center:{east:320,north:670},supportAt:support});
 const flight=createGoalBStarportFlight(apron,{thrust:createFlightThrust(600),world:{
  surfaceAt:(east,north)=>({height:support(east,north),kind:'snow',slopeDegrees:2,obstacleAhead:0}),sweep:()=>undefined,
  contains:p=>Math.hypot(p.east-320,p.north-670)<=180,recoveryAt:()=>({east:320,north:670,height:support(320,670)})
 }});
 const activity=createLocalFlightPractice(cloudScenicGates(flight.runway),false);
 try{
  assert.equal(flight.launchRunway(true,flight.runway.start),true);activity.start(flight.runway.start);
  for(let i=0;i<1200&&!activity.snapshot().complete;i++){
   const s=flight.advance(1/60,{throttle:'full'})!;
   activity.update(s.point,1/60,s.phase!=='landed',s.phase==='recovering');
  }
  assert.equal(activity.snapshot().count,3);assert.equal(activity.snapshot().complete,true);
  activity.reset();assert.equal(activity.snapshot().complete,false);
 }finally{flight.dispose();apron.dispose();}
});
test('BX07 rejects missed and reverse crossings, recovery and illegal landing; only a real forward sequence completes',()=>{
 const launch={east:267.83,north:290.97,height:72,heading:1.0191413442663497},gates=gardenGlideGates(launch);
 const a=createLocalFlightPractice(gates,true);
 a.start(launch);a.update({...gates[0]!,height:100},1,true);
 assert.equal(a.snapshot().count,0);a.update(launch,1,true,true);
 assert.equal(a.snapshot().complete,false);assert.equal(a.snapshot().active,false);
 a.start(launch);
 for(const g of gates)a.update({...g,east:g.east+.01*Math.sin(g.heading),north:g.north+.01*Math.cos(g.heading)},1,true);
 assert.equal(a.snapshot().count,3);assert.equal(a.snapshot().complete,false);
 a.update({east:380,north:360,height:47},1,false,false,true);assert.equal(a.snapshot().complete,true);
 a.reset();assert.equal(a.snapshot().count,0);
 a.dispose();a.start(launch);assert.equal(a.snapshot().active,false);
});
