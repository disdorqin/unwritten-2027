import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group} from 'three';
import {createAircraftFlight,type AircraftPoint,type AircraftThrottle} from '../src/shared/aircraft-flight';
import {createFlightThrust} from '../src/shared/flight-thrust';
import {createTerrainGrid,worldBounds,isWater} from '../tools/voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {mountProductionRidge} from '../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
import {createMountedPresenceSky} from '../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedAircraftWorld} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-aircraft-world';
const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
test('GD01 actual 41m runway, continuous cloud climb and island support', {timeout:120000}, ()=>{
 const root=new Group(),grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0);
 const west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
 const branch=buildCraterRailExtension(grid,west,rail.route.points);
 const front=mountProductionRidge(root,grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:false});
 const sky=createMountedPresenceSky();
 const mounted=createGoalBMountedAircraftWorld(front,sky,{
  groundAt:(e,n)=>grid.terrainReadyAt(e,n)?grid.heightAt(e,n):west.terrainReadyAt(e,n)?west.heightAt(e,n):undefined,
  blocked:()=>false,waterAt:(e,n)=>e>=0&&grid.terrainReadyAt(e,n)&&isWater(e,n),
 });
 try{
  assert.ok(mounted.certificate.ok,JSON.stringify(mounted.certificate));
  assert.ok(mounted.assemblySupported);
  const flight=createAircraftFlight(mounted.world,createFlightThrust(600));
  assert.equal(flight.launchRunway(false,mounted.runway.start,mounted.runway),false);
  assert.ok(flight.launchRunway(true,mounted.runway.start,mounted.runway));
  let high=347,airborne=0,cloud=false,above=false,travel=0;
  let stage='climb',lastStage='',landed=false,final=flight.snapshot()!;
  const trace=[];
  for(let i=0;i<4000;i++){
   const p=flight.snapshot()!,at=p.point;let throttle:AircraftThrottle='full',pitch=1,turn=0;
   if(p.phase==='airborne'){
    airborne++;high=Math.max(high,at.height);
    cloud||=p.airspace==='cloud-belt';above||=p.airspace==='above-clouds';
    if(stage==='climb'&&at.height>=810)stage='southwest';
    if(stage==='southwest'&&Math.hypot(at.east-170,at.north+175)<25)stage='west';
    if(stage==='west'&&Math.hypot(at.east+14,at.north+175)<30)stage='approach';
    if(stage==='climb') turn=1;
    else if(stage==='southwest'||stage==='west'){
     const target=stage==='southwest'?{east:170,north:-175}:{east:-14,north:-175};
     turn=clamp(2*angle(Math.atan2(target.east-at.east,target.north-at.north)-p.heading));
     throttle=at.height>776.5?'off':'full';pitch=.4;
    }else{
     const heading=Math.atan2(clamp((-14-at.east)/25)*.7,1);
     turn=clamp(2.5*angle(heading-p.heading));
     pitch=0;
     throttle='off';
    }
   }
   if(stage!==lastStage||i%100===0){trace.push({i,stage,p:at,heading:p.heading,phase:p.phase,speed:p.speed});lastStage=stage;}
   final=flight.advance(.1,{throttle,pitch,turn})!;
   if(final.recovery||final.phase==='landed'){trace.push({i,stage,prior:p.point,phase:p.phase,heading:p.heading,speed:p.speed});landed=final.phase==='landed'&&!final.recovery;break;}
   travel=Math.max(travel,Math.hypot(final.point.east-at.east,final.point.north-at.north));
  }
  console.log(JSON.stringify({trace,final,high,airborne,cloud,above,landed,travel}));
  assert.equal(cloud,true);assert.equal(above,true);assert.ok(high>750);
  assert.ok(travel<=4.001);
  assert.equal(final.recovery,null);
  assert.equal(final.phase,'landed');
  assert.equal(mounted.landing(final.point)?.domainId,'sky');
 }finally{sky.dispose();front.dispose();root.clear();}
});
