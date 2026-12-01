import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCableRideClient} from '../tools/voxel-tavern/town-blockout/cable-ride-client';

test('cable ride client sends intent only and accepts only matching server grants',async()=>{
 const sent:unknown[]=[];const client=createCableRideClient(message=>sent.push(message));
 client.resume(true,null);
 const action=client.request('board',1,0);
 const request=sent[0] as Record<string,unknown>;
 assert.deepEqual(Object.keys(request).sort(),['action','cabin','kind','line','requestId','type'].sort());
 assert.equal('landing'in request,false);assert.equal('pose'in request,false);
 const id=request.requestId as string;
 assert.equal(client.receive({type:'cable-ride-result',requestId:id,action:'exit',line:1,cabin:0,kind:'accepted',ride:null,landing:{east:0,north:0,height:0,yaw:0}}),true);
 assert.equal(client.snapshot(),undefined);
 assert.equal(client.receive({type:'cable-ride-result',requestId:id,action:'board',line:1,cabin:0,kind:'accepted',ride:{rideId:'a'.repeat(32),line:1,cabin:0,domain:'town',domainRevision:0,boardedAt:1,rideEpochMs:1}}),true);
 assert.equal((await action).kind,'accepted');assert.equal(client.snapshot()?.rideId,'a'.repeat(32));
});

test('cable ride client restores only server snapshots and disconnect settles pending requests',async()=>{
 const sent:unknown[]=[];const client=createCableRideClient(message=>sent.push(message),250);
 client.resume(false,{rideId:'a'.repeat(32)});assert.equal(client.snapshot(),undefined);
 client.resume(true,{rideId:'b'.repeat(32),line:2,cabin:1,domain:'summit',domainRevision:4,boardedAt:100,rideEpochMs:90});
 assert.equal(client.snapshot()?.rideId,'b'.repeat(32));
 const pending=client.request('exit',2,1);client.disconnect();
 assert.equal((await pending).kind,'unavailable');assert.equal(client.pending(),0);assert.equal(client.supported(),false);
 assert.equal(client.snapshot()?.rideId,'b'.repeat(32));
});
