import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pushPollEvent,retryablePollEvents} from '../tools/voxel-tavern/town-blockout/town-presence-poll';
import {createGoalBElevatorClient} from '../tools/voxel-tavern/town-blockout/goal-b-elevator-client';
import {createGoalBSkyWingClient} from '../tools/voxel-tavern/town-blockout/goal-b-sky-wing-client';
import {createGoalBFlightClient} from '../tools/voxel-tavern/town-blockout/goal-b-flight-client';
import type {ElevatorPacket} from '../src/shared/goal-b-elevator-wire';
test('POLL retains only newest controls for each transport and accepted revision, never replays ambiguous actions',()=>{
 const queue:(string|Uint8Array)[]=[];
 const control=(kind:string,rev:number,sequence:number)=>JSON.stringify({type:'event',kind,domainRevision:rev,intent:{action:'controls',controls:{sequence}}});
 const a=control('flight-action',1,1),b=control('sky-wing-action',2,1),c=control('sky-wing-action',2,2),d=control('sky-wing-action',3,3);
 const exit=JSON.stringify({type:'event',kind:'weiyang-elevator-action',intent:{action:'exit'}});
 const joint=JSON.stringify({type:'event',kind:'d07-joint-action',domainRevision:1,intent:{action:'open',expectedRevision:2}});
 for(const event of [a,b,c,d,exit,joint,'chat'])pushPollEvent(queue,event);
 assert.deepEqual(queue,[a,c,d,exit,joint,'chat']);assert.deepEqual(retryablePollEvents(queue),['chat']);
});
test('ambiguous same-session HTTP failure invalidates only freshness, accepts strictly newer snapshot without rejoin',()=>{
 let now=1000;const events:string[]=[];
 const client=createGoalBElevatorClient(s=>{events.push(s);return true;},()=>now);
 const idle:ElevatorPacket={domainId:'weiyang-hub',domainRevision:1,version:1,frame:{deck:'middle',elapsed:0,occupied:false},complete:false,actionReady:true};
 client.join('weiyang-hub',1);assert.ok(client.receive(idle));assert.ok(client.request({action:'ride',target:'lower'}));
 client.invalidate();assert.equal(client.snapshot(),undefined);assert.ok(client.locked());assert.equal(client.receive(idle),false);
 const moving:ElevatorPacket={...idle,version:2,frame:{deck:'middle',target:'lower',elapsed:2,occupied:true},actionReady:false,passengerFoot:{east:256,north:256,height:-1,yaw:0}};
 now+=500;assert.ok(client.receive(moving));assert.ok(client.fresh());assert.ok(client.locked());assert.equal(client.request({action:'exit'}),false);
 client.invalidate();assert.ok(client.locked());assert.equal(client.request({action:'exit'}),false);
 const complete:ElevatorPacket={...moving,version:3,frame:{...moving.frame,elapsed:5.5},complete:true,actionReady:true,passengerFoot:{...moving.passengerFoot!,height:-6}};
 assert.ok(client.receive(complete));assert.ok(client.request({action:'exit'}));assert.equal(events.length,2);
});
test('wing and aircraft same-session invalidation rejects stale action and recovers without rejoining',()=>{
 const wing=createGoalBSkyWingClient(()=>true,()=>1000);
 const wingPacket={domainId:'sky' as const,domainRevision:2,version:1,departure:{east:0,north:0,height:750},launchReady:true,record:{domainRevision:2,revision:0,inputSequence:0,checkpoint:null}};
 wing.join('sky',2);assert.ok(wing.receive(wingPacket));wing.invalidate();assert.equal(wing.request({action:'launch'}),false);assert.ok(wing.receive({...wingPacket,version:2}));assert.ok(wing.request({action:'launch'}));
 const plane=createGoalBFlightClient(()=>true,()=>1000),packet={domainId:'mountain' as const,domainRevision:1,version:1,assembly:null,flight:{revision:0,inputSequence:0,flight:null},launchReady:true,awaitingSky:false};
 plane.join('mountain',1);assert.ok(plane.receive(packet));plane.invalidate();assert.equal(plane.request({action:'launch'}),false);assert.ok(plane.receive({...packet,version:2}));assert.ok(plane.request({action:'launch'}));
});
