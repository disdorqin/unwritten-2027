import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {Entity} from 'playcanvas';
import {syncOriginalSkyDreamArt} from '../../../src/client/engine/world/original-sky-dream-art';
import {weiyangElevatorPose,weiyangOpenCarWalk,weiyangElevatorOffers} from '../../../src/shared/weiyang-elevator-presentation';
import type {ElevatorPacket} from '../../../src/shared/goal-b-elevator-wire';
import {createGoalBWeiyangMainRing} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';

test('staged original sky groups retire their own visibility before scene activation',()=>{
 const r=new Entity('root');
 const groups=['sky-city-dream-falling-petals','sky-city-dormitory-dream-windows','sky-city-dream-street-lanterns','sky-city-dream-resident-echoes'].map(name=>{const n=new Entity(name);r.addChild(n);return n;});
 const local=()=>groups.map(n=>(n as unknown as {_enabled:boolean})._enabled);
 assert(syncOriginalSkyDreamArt(r,false));assert.deepEqual(local(),[false,false,false,false]);
 assert(syncOriginalSkyDreamArt(r,true));assert.deepEqual(local(),[true,true,true,true]);
 assert(syncOriginalSkyDreamArt(r,false));assert.deepEqual(local(),[false,false,false,false]);r.destroy();
});
test('live elevator support and presentation match the original car, do not fill the empty shaft, and permit real local walking',async()=>{
 let packet:ElevatorPacket|undefined={domainId:'weiyang-hub',domainRevision:2,version:1,frame:{deck:'middle',elapsed:0,occupied:false},complete:false,actionReady:true};
 const selection=await loadOriginalWeiyangRooms({fetchBytes:async url=>Uint8Array.from(readFileSync('public'+url.split('?')[0])).buffer,readElevator:()=>packet});
 const index=new SupportIndex(),releases=[...selection.sourceGridSurfaces.values()].map(s=>index.registerSurface(s));
 const ring=createGoalBWeiyangMainRing();let samples=0;
 try{
  for(let e=253.04;e<258.96;e+=.083)for(let n=253.04;n<258.96;n+=.083){
   const r=Math.hypot(e-256,n-256);if(r>3.55)continue;
   const expected=ring.isWalkable(e,n,'middle',.28)&&!ring.blockedAt(e,n,0,.28);
   const legal=index.queryAuthoredWalk({domainId:'weiyang-hub',east:e,north:n,standH:0,radius:.28,maxStep:.03})===0;
   assert.equal(legal,expected,JSON.stringify({e,n,r}));samples++;
  }
  const sim=new LocalWalkSim({east:256,north:252.8,height:0},index);sim.setDomainId('weiyang-hub');
  for(let i=0;i<24;i++)sim.update(1/60,{forward:1,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
  assert.equal(sim.blockedCount,0);assert(Math.abs(sim.pose.north-255.8)<.01);
  assert.equal(weiyangElevatorOffers(packet,sim.pose,true).length,2);
  const base=packet;
  packet={...base,version:2,frame:{deck:'middle',target:'upper',elapsed:2,occupied:true},passengerFoot:{east:256,north:255.8,height:1.875,yaw:0}};
  assert.equal(weiyangElevatorPose(packet)?.height,1.875);assert.equal(weiyangOpenCarWalk(packet,0,256,256,.28),false);
  assert.equal(weiyangElevatorOffers(packet,sim.pose,true).length,0);
  packet={...packet,version:3,complete:true,frame:{deck:'middle',target:'upper',elapsed:5.5,occupied:true},passengerFoot:{east:256,north:255.8,height:6,yaw:0}};
  assert.equal(weiyangElevatorPose(packet)?.dock,'upper');assert.deepEqual(weiyangElevatorOffers(packet,sim.pose,false),[{action:'exit'}]);
  assert.equal(index.queryAuthoredWalk({domainId:'weiyang-hub',east:256,north:256,standH:6,radius:.28,maxStep:.03}),6);
  assert.equal(index.queryAuthoredWalk({domainId:'weiyang-hub',east:256,north:256,standH:0,radius:.28,maxStep:.03}),null);
  packet=undefined;assert.equal(index.queryAuthoredWalk({domainId:'weiyang-hub',east:256,north:256,standH:6,radius:.28,maxStep:.03}),null);
  console.log('RC_ELEVATOR_ORIGINAL_PARITY '+samples+' points');
 }finally{ring.dispose();for(const release of releases)release();}
});
