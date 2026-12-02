import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGoalBMountedExpedition} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import type {WeiyangElevatorHost,WeiyangElevatorReceipt} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-elevator-authority';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {createGoalBElevatorClient} from '../tools/voxel-tavern/town-blockout/goal-b-elevator-client';
test('GD actual ship elevator, three decks, one passenger, authoritative clock and restart receipt',async()=>{
 const hub='weiyang-hub',id='fixture-rider',other='fixture-other';
 let now=10000,world=createGoalBMountedExpedition(()=>false);
 let row:WeiyangElevatorReceipt={revision:0,deck:'middle'},foot={east:256,north:218,height:0,yaw:0},otherFoot={east:259,north:256,height:-6,yaw:0};
 let revision=7,otherOnCar=false,writes=0;
 const host:WeiyangElevatorHost={
  now:()=>now,context:p=>p===id||p===other?{principalId:p,domainId:hub,domainRevision:revision,foot:p===id?foot:otherFoot,fresh:true,connected:true}:undefined,
  read:()=>structuredClone(row),canDepart:()=>!otherOnCar,
  commit(prior,next,exit,guard){if(!guard()||JSON.stringify(row)!==JSON.stringify(prior)||next.revision!==row.revision+1)return false;
   if(exit){if(exit.id!==id||exit.domainRevision!==revision)return false;foot={...exit.foot};}
   row=structuredClone(next);writes++;return true;
  }
 };
 try{
  assert.ok(await world.prepare(hub));let elevator=world.createElevator(host)!;
  function walkTo(north:number){
   const from=foot.north,distance=Math.abs(north-from),count=Math.ceil(distance/.2);
   for(let i=1;i<=count;i++){
    const next=world.step(hub,foot,256,from+(north-from)*i/count);assert.ok(next,JSON.stringify({foot,north,i}));
    foot={...next,yaw:0};
   }
  }
  // Real middle ring/spoke/lobby/car threshold, not a teleported floor.
  walkTo(256);
  assert.equal(elevator.atCar(foot),'middle');
  assert.equal(await elevator.action(id,{action:'ride',target:'lower',height:-6}),false);
  otherOnCar=true;assert.equal(await elevator.action(id,{action:'ride',target:'lower'}),false);otherOnCar=false;
  assert.equal(await elevator.action(id,{action:'ride',target:'lower'}),true);
  assert.equal(elevator.blocksMotion(id),true);assert.equal(elevator.blocksMotion(other),false);
  const sent:string[]=[];const client=createGoalBElevatorClient(wire=>{sent.push(wire);return true;},()=>now);
  client.join(hub,revision);
  assert.ok(client.receive(elevator.packet(id,revision,1)));
  assert.equal(client.locked(),true);
  assert.equal(client.request({action:'exit'}),false);
  assert.equal(elevator.packet(other,revision,1)?.passengerFoot,undefined);
  assert.equal(client.receive(elevator.packet(id,revision+1,2)),false);
  assert.equal(await elevator.action(id,{action:'exit'}),false);
  let previous=0,maxDelta=0;
  for(let i=0;i<55;i++){
   now+=100;const frame=(await elevator.tick())!;
   assert.ok(frame.passengerFoot);assert.equal(frame.passengerFoot.east,256);assert.equal(frame.passengerFoot.north,256);
   maxDelta=Math.max(maxDelta,Math.abs(frame.passengerFoot.height-previous));previous=frame.passengerFoot.height;
   if(i===20){
    const before=frame;world.dispose();world=createGoalBMountedExpedition(()=>false);assert.ok(await world.prepare(hub));elevator=world.createElevator(host)!;assert.deepEqual(elevator.snapshot(),before);
   }
   if(i===30)assert.equal(await elevator.action(other,{action:'exit'}),false);
  }
  assert.ok(maxDelta<=.151);assert.equal(elevator.snapshot()?.car.deck,'lower');
  assert.equal(foot.height,0,'no client foot write during transport');
  assert.ok(client.receive(elevator.packet(id,revision,2)));assert.ok(client.request({action:'exit'}));
  assert.equal(JSON.parse(sent[0]!).kind,'weiyang-elevator-action');
  assert.equal(await elevator.action(id,{action:'exit'}),true);assert.equal(foot.height,-6);
  assert.ok(client.receive(elevator.packet(id,revision,3,foot)));
  assert.equal(client.locked(),false);assert.equal(client.receive(elevator.packet(id,revision,2)),false);
  assert.equal(elevator.blocksMotion(id),false);
  assert.equal(worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===hub)!,foot)?.height,2);
  walkTo(218);walkTo(256);
  assert.equal(await elevator.action(id,{action:'ride',target:'upper'}),true);
  now+=9500;assert.equal((await elevator.tick())?.complete,true);
  assert.equal(await elevator.action(id,{action:'exit'}),true);assert.equal(foot.height,6);walkTo(218);
  // Empty car call from another real deck lobby. No rider receipt or
  // membership is given to the caller until they physically board.
  otherFoot={east:256,north:253,height:-6,yaw:0};
  assert.equal(await elevator.action(other,{action:'call',target:'middle'}),false);
  assert.equal(await elevator.action(other,{action:'call',target:'lower'}),true);
  assert.equal(elevator.blocksMotion(other),false);
  now+=9500;await elevator.tick();assert.equal(elevator.snapshot()?.car.deck,'lower');assert.equal(row.trip,undefined);
  assert.equal(world.supportsStep(hub,{east:256,north:253,height:6},{east:256,north:256,height:6}),false);
  console.log('real elevator middle→lower→upper, empty lower recall, max step',maxDelta,'durable writes',writes);
 }finally{world.dispose();}
});
