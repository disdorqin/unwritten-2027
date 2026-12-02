import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group} from 'three';
import {createAircraftFlight,type AircraftPoint,type AircraftThrottle} from '../src/shared/aircraft-flight';
import {createFlightThrust} from '../src/shared/flight-thrust';
import {createGoalBMountedFlightRuntime,type GoalBBoundFlight,type GoalBFlightContext} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-flight-runtime';
import {createGoalBFlightClient} from '../tools/voxel-tavern/town-blockout/goal-b-flight-client';
import {createGoalBInventoryFlightHost} from '../tools/voxel-tavern/town-blockout/goal-b-flight-inventory-host';
import {starportAssemblyParts,type StarportAssemblyState} from '../src/shared/starport-assembly';
import {createTerrainGrid,worldBounds,isWater} from '../tools/voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {mountProductionRidge} from '../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
import {createMountedPresenceSky} from '../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedAircraftWorld} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-aircraft-world';
const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
test('GD01 actual 41m runway, continuous cloud climb and island support', {timeout:120000}, async()=>{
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
  const principal='fixture-accepted-equipment',initial=mounted.runway.start;
  let now=0,fuel=600,keyOne=false,overlap=false;
  let context:GoalBFlightContext={principalId:principal,domainId:'mountain',domainRevision:5,foot:initial,fresh:true,connected:true};
  let row:GoalBBoundFlight={domainRevision:5,state:{revision:0,inputSequence:0,flight:null}};
  let stored:StarportAssemblyState={revision:0,carried:[],installed:[],ignited:false};
  const receipts=new Set<string>();
  const inventoryHost=createGoalBInventoryFlightHost({
   readAssembly:id=>id===principal?stored:undefined,
   equipmentReceipt:(id,part)=>id===principal&&receipts.has(part)?{receiptId:part,part,accepted:true}:undefined,
   commitAssembly(id,rev,next,consume,guard){
    if(id!==principal||rev!==stored.revision||!guard()||consume.some(x=>!receipts.has(x)))return false;
    for(const x of consume)receipts.delete(x);stored=structuredClone(next);return true;
   },
   fuelSeconds:id=>id===principal?fuel:undefined,
   loadout:id=>id===principal?({snowWingClaimed:stored.installed.includes('snow-wing'),boosterOwned:stored.installed.includes('booster'),aircraftAssembled:stored.installed.length===3}):undefined,
  },{
   context:id=>id===principal?context:undefined,
   readIgnition:id=>id===principal?{keyOne,layersOverlap:overlap}:undefined,
   readFlight:id=>id===principal?row:undefined,flightPermitted:()=>stored.ignited,
   commitFlight(id,expected,next,landing,guard){
    if(id!==principal||expected.state.revision!==row.state.revision||!guard())return false;
    const nextFuel=next.state.flight?.fuelSeconds??fuel;
    if(nextFuel>fuel+1e-8||nextFuel<0)return false;
    row=structuredClone(next);fuel=nextFuel;
    if(landing)context={...context,foot:landing.foot};
    return true;
   },canEnterSky:()=>stored.ignited,now:()=>now,tickSeconds:()=>.1,
  });
  const runtime=createGoalBMountedFlightRuntime(mounted,inventoryHost);
  assert.equal(inventoryHost.loadout('other'),undefined);
  const request=(intent:unknown)=>runtime.action(context,intent);
  assert.equal(await request({action:'launch'}),false);
  for(const part of starportAssemblyParts){
   const target=mounted.assembly.sockets[part];
   context={...context,foot:{...target,north:target.north-1.6}};
   assert.equal(await request({action:'place',part}),false,'no receipt cannot place');
   receipts.add(part); // fixture models C's accepted, single-use equipment receipt
   assert.equal(await request({action:'place',part}),true,part);
   assert.equal(receipts.has(part),false);
  }
  context={...context,foot:{...mounted.assembly.ignitionPoint,north:mounted.assembly.ignitionPoint.north-1.6}};
  assert.equal(await request({action:'ignite'}),false);
  keyOne=true;assert.equal(await request({action:'ignite'}),false);
  overlap=true;assert.equal(await request({action:'ignite'}),true);
  context={...context,foot:initial};
  assert.equal((await runtime.snapshot(principal,1))?.launchReady,true);
  assert.equal(await request({action:'launch'}),true);
  assert.equal(await runtime.tick(principal),true);
  assert.equal(row.state.flight?.phase,'rolling');assert.equal(row.state.flight?.speed,0);
  assert.equal(await request({action:'launch'}),false);
  assert.equal(runtime.blocksMotion(principal),true);
  const transfer={playerId:'peer',principalId:principal,requestId:'fly',sourceDomain:'mountain',sourceRevision:5,acceptedPose:{...initial,yaw:0},targetDomain:'sky'};
  assert.equal((await runtime.transfer.resolve(transfer,principal)).kind,'rejected');
  assert.equal(await request({action:'controls',controls:{sequence:1,throttle:'full',turn:0,pitch:1,point:initial}}),false);
  const flight={snapshot:()=>row.state.flight};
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
   now+=100;
   // Restart the engine mid-flight from the committed checkpoint, not a
   // client-provided position. Re-issued controls use the persisted sequence.
   if(i===1000){runtime.disconnect(principal);assert.equal(await request({action:'controls',controls:{sequence:row.state.inputSequence,throttle,pitch,turn}}),false);}
   assert.equal(await request({action:'controls',controls:{sequence:row.state.inputSequence+1,throttle,pitch,turn}}),true);
   assert.equal(await runtime.tick(principal),true);
   final=flight.snapshot()!;
   if(final.recovery||final.phase==='landed'){trace.push({i,stage,prior:p.point,phase:p.phase,heading:p.heading,speed:p.speed});landed=final.phase==='landed'&&!final.recovery;break;}
   travel=Math.max(travel,Math.hypot(final.point.east-at.east,final.point.north-at.north));
  }
  console.log(JSON.stringify({trace,final,high,airborne,cloud,above,landed,travel}));
  assert.equal(cloud,true);assert.equal(above,true);assert.ok(high>750);
  assert.ok(travel<=4.001);
  assert.equal(final.recovery,null);
  assert.equal(final.phase,'landed');
  assert.equal(mounted.landing(final.point)?.domainId,'sky');
  const packet=await runtime.snapshot(principal,9999);
  assert.equal(packet?.awaitingSky,true);
  const client=createGoalBFlightClient(()=>true,()=>now);client.join('mountain',5);
  assert.ok(client.receive(packet));assert.ok(client.locked());
  assert.equal(client.receive(packet),false);
  assert.equal((await runtime.transfer.resolve({...transfer,sourceRevision:4},principal)).kind,'rejected');
  assert.equal((await runtime.transfer.resolve(transfer,'other')).kind,'rejected');
  const arrival=await runtime.transfer.resolve(transfer,principal);
  assert.equal(arrival.kind,'accepted');
  if(arrival.kind==='accepted')assert.deepEqual(arrival.landing,{...mounted.landing(final.point)!.foot,yaw:final.heading});
  context={...context,domainId:'sky',domainRevision:6,foot:final.point};
  assert.equal(runtime.blocksMotion(principal),false);
  assert.equal((await runtime.transfer.resolve(transfer,principal)).kind,'rejected');
  client.join('sky',6);assert.equal(client.locked(),false);assert.equal(client.receive(packet),false);
  assert.ok(fuel<600&&fuel>=0);
  console.log('fixture equipment consumed, ignition checked, fixed tick and mid-air durable restoration, actual sky CAS proposal',fuel);
 }finally{sky.dispose();front.dispose();root.clear();}
});
