import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {createAircraftFlight} from '../src/shared/aircraft-flight';
import {createFlightThrust} from '../src/shared/flight-thrust';
import {createTerrainGrid,worldBounds,isWater} from '../tools/voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {mountProductionRidge} from '../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
import {createMountedPresenceSky} from '../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedAircraftWorld} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-aircraft-world';
import {createSkyKeyboardFlightProfile} from './browser/helpers/sky-keyboard-flight-profile';
test('ternary ordinary keyboard controls at 5Hz, jitter and 2Hz reach original roof from actual original strip', {timeout:120000},()=>{
 const root=new Group(),grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n)),branch=buildCraterRailExtension(grid,west,rail.route.points);
 const front=mountProductionRidge(root,grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:false}),sky=createMountedPresenceSky();
 const mounted=createGoalBMountedAircraftWorld(front,sky,{groundAt:(e,n)=>grid.terrainReadyAt(e,n)?grid.heightAt(e,n):west.terrainReadyAt(e,n)?west.heightAt(e,n):undefined,blocked:()=>false,waterAt:(e,n)=>e>=0&&grid.terrainReadyAt(e,n)&&isWater(e,n)});
 try{
  for(const jitter of [0,17,9,-1]){
  const engine=createAircraftFlight(mounted.world,createFlightThrust(600)),profile=createSkyKeyboardFlightProfile();
  assert(mounted.certificate.ok&&engine.launchRunway(true,mounted.runway.start,mounted.runway));
  let high=347,last=engine.snapshot()!,i=0,stage='',prior:any[]=[];
  for(;i<2500&&last.phase!=='landed';i++){
   const p=profile.next(last);assert([-1,0,1].includes(p.turn)&&[-1,0,1].includes(p.pitch));
   stage=p.stage;prior.push({i,stage,p:last.point,heading:last.heading});prior=prior.slice(-8);engine.advance(jitter===-1?.5:jitter&&i%jitter===0?.3:.2,p);last=engine.snapshot()!;high=Math.max(high,last.point.height);if(last.recovery)console.log('tail',jitter,JSON.stringify(prior));
   assert.equal(last.recovery,null,JSON.stringify({i,last}));
  }
  assert.equal(last.phase,'landed');assert.equal(last.touchdown,'roof');assert.equal(mounted.landing(last.point)?.domainId,'sky');
  console.log(JSON.stringify({scope:'new offline ternary keyboard controller only, actual old mounted geometry; no inventory or authority',jitter,i,high,final:last.point,fuel:last.fuelSeconds}));
  }
 }finally{sky.dispose();front.dispose();root.clear();}
});

test('new ordinary five-degree ring input waypoints stay on actual original middle/lower annulus', {timeout:30000},async()=>{
 const {createGoalBMountedExpedition}=await import('../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition');
 const world=createGoalBMountedExpedition(()=>false);let samples=0;
 try{
  assert(await world.prepare('weiyang-hub'));
  for(const height of [0,-6])for(const reverse of [false,true]){
   let f={east:256,north:reverse?218:294,height,yaw:0};
   for(let i=1;i<=36;i++){
    const a=(reverse?36-i:i)*Math.PI/36,e=256-38*Math.sin(a),n=256+38*Math.cos(a),start=f,steps=Math.ceil(Math.hypot(e-f.east,n-f.north)/.1);
    for(let j=1;j<=steps;j++){
     const q=world.step('weiyang-hub',f,start.east+(e-start.east)*j/steps,start.north+(n-start.north)*j/steps);
     assert(q,JSON.stringify({height,reverse,i,j,f}));f={...q,yaw:0};samples++;
    }
   }
  }
  assert.equal(samples,4896);console.log(JSON.stringify({scope:'actual original ring source, no orbital or elevator authority',samples,arcDegrees:5}));
 }finally{world.dispose();}
});
