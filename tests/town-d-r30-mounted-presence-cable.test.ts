import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCableLineAuthority} from '../src/presence/cable-line-authority';
import {createMountedPresenceCablePolicy} from '../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {toSummitPresencePose} from '../src/shared/za22-summit-presence-domain';
test('certify real mounted two-line services, use canonical clocks and support for board and exit',{timeout:180000},async()=>{
 const dawnEpoch=1795850000000;let now=dawnEpoch+1000;
 const authority=createCableLineAuthority(()=>now);
 const policy=await createMountedPresenceCablePolicy({authority,now:()=>now,dawnEpoch});
 try{
  console.log('mounted authority certificate',policy.certification);
  assert.equal(policy.certification.front,true,JSON.stringify(policy.certification));
  assert.equal(policy.certification.rear,true,JSON.stringify(policy.certification));
  const principalId='1'.repeat(32),requestId='fixture-ride-0001';
  for(const line of [1,2] as const){
   // Isolated fixture exercising the existing reducer, not a production wake or plot grant.
   const domainId=line===1?'town':'summit';
   const service=policy.lines[line]!;
   const pose={east:12,north:12,height:12,yaw:0};
   const base={playerId:'1',principalId,requestId,line,cabin:0 as const,domainId,domainRevision:1,acceptedFoot:pose,acceptedAt:now,now,ride:undefined};
   assert.equal((await policy.resolveCableRideRequest({...base,action:'board'})).kind,'rejected');
   assert.ok(authority.applyEvent(line,{kind:'wake',impact:line===1?'sled':'night-window'}));
   for(let j=0;j<9;j++)assert.ok(authority.applyEvent(line,{kind:'strike-rust'}));
   assert.ok(authority.applyEvent(line,{kind:'pull-brake'}));assert.ok(authority.applyEvent(line,{kind:'pry-cable',effort:1}));
   for(let j=0;j<3;j++)assert.ok(authority.applyEvent(line,{kind:'tighten-cable'}));
   for(let j=0;j<4;j++){assert.ok(authority.applyEvent(line,{kind:'take-weight',index:j}));assert.ok(authority.applyEvent(line,{kind:'hang-weight',index:j}));}
   let success=false,boardingTime=0,ride:Parameters<typeof policy.resolveCableRidePose>[0]|undefined;
   for(let t=0;t<1800;t++,now+=1000){
    const foot=service.exit(0);if(!foot)continue;
    const local=line===2?toSummitPresencePose(foot):foot;if(!local)continue;
    const reply=await policy.resolveCableRideRequest({...base,now,acceptedAt:now,acceptedFoot:{...local,yaw:0},action:'board'});
    if(reply.kind==='accepted'&&'rideEpochMs'in reply){ride={rideId:'1'.repeat(32),line,cabin:0,domain:domainId,domainRevision:1,boardedAt:now,rideEpochMs:reply.rideEpochMs};boardingTime=now;success=true;break;}
   }
   assert.ok(success&&ride,'no real boarding on line '+line);
   const boarded=policy.resolveCableRidePose(ride)!;assert.ok(boarded);
   assert.equal(policy.resolveCableRidePose({...ride,rideEpochMs:ride.rideEpochMs+1}),undefined);
   assert.equal((await policy.resolveCableRideRequest({...base,principalId:undefined,now,action:'board'})).kind,'rejected');
   let moved=false,exit=false;
   for(let t=0;t<1800;t++,now+=1000){
    const current=policy.resolveCableRidePose(ride);assert.ok(current);
    if(Math.hypot(current.east-boarded.east,current.north-boarded.north,current.height-boarded.height)>.5)moved=true;
    if(!moved||now-boardingTime<15000)continue;
    const rejected=await policy.resolveCableRideRequest({...base,action:'exit',now,acceptedAt:now,ride,acceptedFoot:pose});assert.equal(rejected.kind,'rejected');
    const accepted=await policy.resolveCableRideRequest({...base,action:'exit',now,acceptedAt:now,ride,acceptedFoot:current});
    if(accepted.kind==='accepted'&&'landing'in accepted){exit=true;break;}
   }
   assert.ok(moved&&exit,'no real exit on line '+line);
  }
 }finally{policy.dispose();}
});
