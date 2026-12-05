/** Original host geometry and elevator authority fixture, no new candidate
 * mounting or permission. The new wing is still sealed at the old wall. */
import assert from 'node:assert/strict';import {test} from 'node:test';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedExpedition} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import {createGoalBMountedOrbitalGate} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-orbital-gate';
import {createWorldDomainTransferRouter} from '../../../src/presence/world-domain-transfer-router';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry';
import {skyTransferEndpoints} from '../../../src/shared/sky-city-transfer';
import type {WeiyangElevatorHost,WeiyangElevatorReceipt} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-elevator-authority';
test('original S1 and original lift reach sealed D07 seam and return, without opening new wing',async()=>{
 const sky=createMountedPresenceSky(),world=createGoalBMountedExpedition(id=>id==='fixture');
 const id='fixture',hub='weiyang-hub';let now=10000,rev=7,open=false;
 const approach=sky.orbitalApproach()!;assert.deepEqual(approach,{east:0,north:34.65,height:763.8});
 const policy=createGoalBMountedOrbitalGate(sky,world,p=>p===id&&open);
 const router=createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,principalForPeer:()=>undefined,authenticatedPrincipal:true,policies:[policy,world.policy]});
 const request={playerId:'peer',principalId:id,requestId:'d10-enter',sourceDomain:'sky',targetDomain:hub,sourceRevision:rev,acceptedPose:{...approach,yaw:0}};
 let foot={east:256,north:295.2,height:0,yaw:Math.PI},row:WeiyangElevatorReceipt={revision:0,deck:'middle'},occupied=false,writes=0,steps=0,metres=0;
 const host:WeiyangElevatorHost={now:()=>now,context:p=>p===id?{principalId:p,domainId:hub,domainRevision:rev,foot,fresh:true,connected:true}:undefined,read:()=>structuredClone(row),canDepart:()=>!occupied,
 commit(prior,next,exit,guard){if(!guard()||JSON.stringify(row)!==JSON.stringify(prior)||next.revision!==row.revision+1)return false;if(exit){if(exit.id!==id||exit.domainRevision!==rev)return false;foot={...exit.foot};}row=structuredClone(next);writes++;return true;}};
 try{
  assert.equal((await router(request)).kind,'rejected');assert(!world.ready(hub));open=true;
  const entered=await router(request);assert.equal(entered.kind,'accepted');if(entered.kind!=='accepted')throw Error('no S1 landing');
  assert.deepEqual(entered.landing,foot);
  const elevator=world.createElevator(host)!;
  const walk=(e:number,n:number)=>{const a=foot,d=Math.hypot(e-a.east,n-a.north),count=Math.ceil(d/.1);for(let i=1;i<=count;i++){
   const next=world.step(hub,foot,a.east+(e-a.east)*i/count,a.north+(n-a.north)*i/count);assert(next,JSON.stringify({foot,e,n,i}));foot={...next,yaw:0};steps++;metres+=d/count;}};
  const arc=(reverse=false)=>{for(let i=1;i<=180;i++){const t=(reverse?180-i:i)*Math.PI/180;walk(256-38*Math.sin(t),256+38*Math.cos(t));}};
  walk(256,294);arc();walk(256,256);assert.equal(elevator.atCar(foot),'middle');
  occupied=true;assert.equal(await elevator.action(id,{action:'ride',target:'lower'}),false);occupied=false;
  assert.equal(await elevator.action(id,{action:'ride',target:'lower'}),true);assert.equal(await elevator.action(id,{action:'exit'}),false);
  now+=9500;assert.equal((await elevator.tick())?.complete,true);assert.equal(await elevator.action(id,{action:'exit'}),true);assert.equal(foot.height,-6);
  walk(256,218);arc(true);const seam={...foot};assert.deepEqual(seam,{east:256,north:294,height:-6,yaw:0});
  const deniedBeyond=!world.supportsStep(hub,seam,{east:256,north:298,height:-6});
  assert(deniedBeyond);
  arc();walk(256,256);assert.equal(elevator.atCar(foot),'lower');
  assert.equal(await elevator.action(id,{action:'ride',target:'middle'}),true);now+=9500;assert.equal((await elevator.tick())?.complete,true);assert.equal(await elevator.action(id,{action:'exit'}),true);
  walk(256,218);arc(true);walk(256,295.2);assert(world.atDockingApproach(foot));
  const returned=await router({...request,sourceDomain:hub,targetDomain:'sky',sourceRevision:rev+1,requestId:'d10-return',acceptedPose:foot});
  assert.equal(returned.kind,'accepted');if(returned.kind==='accepted')assert.deepEqual(returned.landing,{...approach,yaw:Math.PI});
  const local=(domain:string,p:{east:number;north:number;height:number})=>worldFootToPresenceLocal(defaultPresenceWorldDomains.find(x=>x.id===domain)!,p);
  console.log('D10_ENTRY_CHAIN '+JSON.stringify({skySummitTransfer:skyTransferEndpoints,starportS1:approach,starportLocal:local('sky',approach),originalDock:entered.landing,originalDockLocal:local(hub,entered.landing),seam, seamLocal:local(hub,seam),steps,metres,writes,deniedBeyond,originalReturn:true,occupiedRideRejected:true,prematureExitRejected:true,candidateOnly:true,mountAllowed:false,scope:'actual old host and elevator with trusted fixture; no new wing mounted; boundary check is old supportsStep, not proof of new runtime frontier'}));
 }finally{sky.dispose();world.dispose();}
});
