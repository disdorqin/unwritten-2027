import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createWeiyangElevatorFileStore} from '../../src/presence/weiyang-elevator-journal';
import {createGoalBExpeditionService} from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-service';
import {createMountedPresenceSky} from '../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {installMountedWeiyangElevator} from '../../tools/voxel-tavern/town-blockout/goal-b-elevator-installation';
import {createGoalBElevatorClient} from '../../tools/voxel-tavern/town-blockout/goal-b-elevator-client';
test('original ship geometry + real disk guest and car receipts + private wire, including restart midride',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-mounted-car-'));let now=10000;
 let ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now}),owner={},id='',cookie='';
 let foot={east:256,north:218,height:0,yaw:0},revision=1;
 const hub='weiyang-hub';
 function service(){
  const sky=createMountedPresenceSky();
  return createGoalBExpeditionService({sky,resolveCableRideRequest:()=>({kind:'rejected',reason:'locked'}),resolveCableRidePose:()=>undefined,
   mountedGuestMotion:{initialFoot:{east:0,north:0,height:0,yaw:0},supportsStep:()=>false},dispose:()=>sky.dispose()});
 }
 let world=service();
 let other:{principalId:string;domainId:string;foot:typeof foot}|undefined;
 const ports={
  store:createWeiyangElevatorFileStore(dir),now:()=>now,checkpoint:(p:string)=>ledger.checkpointForPrincipal(p),
  context:(p:string)=>p===id?{principalId:id,domainId:hub,domainRevision:revision,foot,fresh:true,connected:true}:undefined,
  contacts:()=>[{principalId:id,domainId:hub,foot},...(other?[other]:[])],
  checkpointWalk(p:string){const cp=ledger.checkpointForPrincipal(p);return p===id&&!!cp&&ledger.commit(id,owner,cp,{...cp,foot:{...foot}});},
  commitGuest(p:string,source:NonNullable<ReturnType<typeof ledger.checkpointForPrincipal>>,target:NonNullable<ReturnType<typeof ledger.checkpointForPrincipal>>){
   if(!ledger.commit(p,owner,source,target))return false;foot={...target.foot!};return true;
  }
 };
 try{
  const req={method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1'}} as unknown as IncomingMessage;
  const res={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(){return this;},end(){}} as unknown as ServerResponse;
  ledger.respond(req,res);const request=()=>({headers:{cookie}} as IncomingMessage);
  const binding=ledger.bind(request(),owner)!;id=binding.principal;
  assert.ok(ledger.commit(id,owner,binding.checkpoint,{domain:hub,revision,foot}));
  let car=(await installMountedWeiyangElevator(world,ports))!;
  assert.ok(car);assert.equal(await world.installElevator({} as never),undefined);
  function walkTo(north:number){
   const from=foot.north,count=Math.max(1,Math.ceil(Math.abs(north-from)/.2));
   for(let i=1;i<=count;i++){
    const next=world.expedition.step(hub,foot,256,from+(north-from)*i/count);assert.ok(next);
    foot={...next,yaw:0};
   }
  }
  walkTo(256);other={principalId:'other',domainId:hub,foot:{east:256.8,north:256,height:0,yaw:0}};
  assert.equal((await car.action(id,revision,{action:'ride',target:'lower'})).accepted,false);other=undefined;
  assert.equal((await car.action(id,revision+1,{action:'ride',target:'lower'})).accepted,false);
  const sent:string[]=[];const client=createGoalBElevatorClient(w=>{sent.push(w);return true;},()=>now);
  client.join(hub,revision);assert.ok(client.receive(car.packet(id,revision,1)));assert.ok(client.request({action:'ride',target:'lower'}));
  const command=JSON.parse(sent.pop()!);
  assert.equal((await car.action(id,command.domainRevision,command.intent)).accepted,true);
  assert.equal(car.allowsTransfer(id),false);assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,0);
  now+=2500;await car.tick();const before=car.packet(id,revision,2)!;assert.ok(before.passengerFoot!.height<0);
  world.policy.dispose();ledger.close();ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});owner={};
  assert.ok(ledger.bind(request(),owner));world=service();car=(await installMountedWeiyangElevator(world,ports))!;
  assert.deepEqual(car.packet(id,revision,2),before);assert.equal(car.blocksMotion(id),true);
  now+=3000;assert.equal((await car.tick())?.complete,true);
  assert.ok(client.receive(car.packet(id,revision,3)));assert.ok(client.request({action:'exit'}));
  const exit=JSON.parse(sent.pop()!),reply=await car.action(id,exit.domainRevision,exit.intent);
  assert.equal(reply.accepted,true);assert.equal(reply.exitFoot?.height,-6);
  assert.ok(client.receive(car.packet(id,revision,4,reply.exitFoot)));assert.equal(client.locked(),false);
  assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,-6);
  walkTo(218);walkTo(256);assert.equal((await car.action(id,revision,{action:'ride',target:'upper'})).accepted,true);
  now+=9500;await car.tick();assert.equal((await car.action(id,revision,{action:'exit'})).accepted,true);
  assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,6);walkTo(218);
  assert.ok(world.expedition.supportsStep(hub,foot,foot));
  console.log('mounted middle→lower→upper, actual durable guest foot, private wire, restored during trip');
 }finally{world.policy.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});
