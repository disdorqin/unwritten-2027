import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {prepareLegacyFrontRidgeConnectorSupport,LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as pin,certifyOriginalRidgeGroundStep} from '../../src/client/engine/physics/legacy-front-ridge';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,createAuthoredRidgeStepper} from '../../src/client/engine/player/walk-sim';
const base={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
test('actual surveyed ridge triangle is independent of render cadence, without bypassing original slope check',async()=>{
 const source=await prepareLegacyFrontRidgeConnectorSupport(Uint8Array.from(readFileSync('public'+pin.supportUri)).buffer,pin.reviewSha256);
 const s=new SupportIndex();s.registerSurface({...source.createProvider('ridge-actual',{west:448,east:512,south:718,north:782}),id:'ridge-s:actual',domainId:'mountain',centreFootOnly:true,allowsGroundStep:(a,b)=>certifyOriginalRidgeGroundStep(source.sample,a,b)});
 const p={east:478.65,north:744.5,height:source.sample(478.65,744.5)!.heightH},de=477.5-p.east,dn=743.5-p.north,d=Math.hypot(de,dn);
 const input={...base,forward:dn/d,right:de/d};
 const old=new LocalWalkSim(p,s);old.setDomainId('mountain');old.update(1/240,input);assert.equal(old.blockedCount,1);assert.equal(old.pose.east,p.east);
 const expected=new LocalWalkSim(p,s);expected.setDomainId('mountain');expected.update(1/60,input);assert.equal(expected.blockedCount,0);assert.equal(certifyOriginalRidgeGroundStep(source.sample,p,expected.pose),true);
 for(const hz of [60,120,240,300]){
  const sim=new LocalWalkSim(p,s);sim.setDomainId('mountain');const stepper=createAuthoredRidgeStepper();
  for(let i=0;i<hz/60;i++)stepper.update(sim,1/hz,input,true);
  assert.deepEqual(sim.pose,expected.pose);assert.equal(sim.blockedCount,0);
 }
 const sim=new LocalWalkSim(p,s);sim.setDomainId('mountain');const clock=createAuthoredRidgeStepper();
 clock.update(sim,1/240,{...input,lookDx:20},true);assert.ok(Math.abs(sim.pose.yaw-(2*Math.PI-.04))<1e-9);
 assert.equal(sim.pose.east,p.east);
 clock.update(sim,1/240,input,true);clock.update(sim,1/240,input,true);
 clock.update(sim,1/240,base,true);clock.update(sim,1/240,input,true);assert.equal(sim.pose.east,p.east);
});
