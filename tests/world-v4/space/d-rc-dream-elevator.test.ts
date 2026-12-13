import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {Entity} from 'playcanvas';
import {createSkyDreamBridge,skyDreamOffer} from '../../../src/client/engine/network/sky-dream-bridge';
import {syncOriginalSkyDream} from '../../../src/client/engine/world/original-sky-dream-art';
import {weiyangElevatorPose,weiyangOpenCarWalk,weiyangElevatorOffers} from '../../../src/shared/weiyang-elevator-presentation';
import type {ElevatorPacket} from '../../../src/shared/goal-b-elevator-wire';
import {createGoalBWeiyangMainRing} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';

test('sky dream consumes only its own revision, keeps mask authoritative, and retires original resident visuals',()=>{
 const sent:string[]=[],bridge=createSkyDreamBridge(s=>{sent.push(s);return true;});
 bridge.join('sky',7);
 const packet={type:'event',kind:'sky-dream-state',domainRevision:7,active:true,mask:0};
 assert(!bridge.receive({...packet,domainRevision:6}));assert(bridge.receive(packet));
 assert.equal(skyDreamOffer(bridge.state(),{east:-31,north:19,height:750}),'陈星垣');
 assert(bridge.request({action:'begin'}));
 const ticket='a'.repeat(48),line={type:'event',kind:'sky-dream-dialogue',domainRevision:7,who:'陈星垣',handoff:false,lines:['one','two'],ticket:{id:ticket},review:'candidate'};
 assert(!bridge.receive({...line,domainRevision:8}));assert(bridge.receive(line));
 assert(!bridge.request({action:'finish',ticket:{id:'b'.repeat(48)}}));
 assert(bridge.request({action:'finish',ticket:{id:ticket}}));
 assert.equal(bridge.state()?.mask,0);assert(bridge.receive({...packet,mask:1}));
 assert.equal(skyDreamOffer(bridge.state(),{east:-31,north:19,height:750}),undefined);
 const r=new Entity('root'),echo=new Entity('sky-city-dream-resident-echoes');r.addChild(echo);
 // Detached nodes have an inactive hierarchy; test the own visibility flag.
 const local=()=> (echo as unknown as {_enabled:boolean})._enabled;
 syncOriginalSkyDream([r],false);assert.equal(local(),false);
 syncOriginalSkyDream([r],true);assert.equal(local(),true);
 bridge.join('weiyang-hub',8);assert(!bridge.receive(packet));assert.equal(bridge.dialogue(),undefined);
 syncOriginalSkyDream([r],false);assert.equal(local(),false);r.destroy();
 assert.equal(JSON.parse(sent.at(-1)!).intent.ticket.id,ticket);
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
