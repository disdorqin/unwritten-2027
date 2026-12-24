import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {ordinaryStepPastA31Gate} from '../../tools/voxel-tavern/town-blockout/town-a31-gate-handoff';
import {mountainCrossing} from '../../src/client/engine/world/mounted-mountain-route';

test('original gate guard is local to high E300/N668, preserves the shared signed foot',()=>{
 const before={east:300,north:667.9,height:347},gate={...before,north:668},after={...before,north:668.10};
 assert(ordinaryStepPastA31Gate('mountain',before,after));
 assert(ordinaryStepPastA31Gate('mountain',gate,after));
 assert(ordinaryStepPastA31Gate('summit',gate,before));
 assert(!ordinaryStepPastA31Gate('mountain',before,gate));
 assert(!ordinaryStepPastA31Gate('summit',after,gate));
 const notNear=[{...before,east:304},{...before,height:340}];
 for(const from of notNear)assert(!ordinaryStepPastA31Gate('mountain',from,{...from,north:after.north}));
 assert(!ordinaryStepPastA31Gate('town',before,after));
 assert.deepEqual(mountainCrossing('mountain',before,after),{point:gate,target:'summit'});
 assert.equal(mountainCrossing('mountain',{...before,east:302},{...after,east:302}),undefined,'beyond authorized door');
});

test('actual original rear authority denies unauthorised walk and airborne crossing but keeps lawful two-way transfer',{timeout:180_000},async()=>{
 const dawnEpoch=Date.UTC(2026,11,23),now=()=>dawnEpoch+1000;
 const p=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch,candidateRearConnector:true});
 const before={east:300,north:667.90,height:347},gate={...before,north:668},after={...before,north:668.10};
 const m=p.mountedGuestMotion,foot={...gate,yaw:0};
 try{
  assert(p.certification.seam);
  assert(m.supportsStep('mountain',before,gate,.10));assert(m.supportsStep('summit',after,gate,.10));
  assert(m.supportsStep('summit',gate,after,.10));assert(m.supportsStep('mountain',gate,before,.10));
  assert(!m.supportsStep('mountain',before,after,.10));assert(!m.supportsStep('summit',after,before,.10));
  assert(!m.supportsAirStep('mountain',{...before,height:347.35},{...after,height:347.43},before));
  for(const [sourceDomain,targetDomain] of [['mountain','summit'],['summit','mountain']] as const){
   const authority=p.worldTransferPolicies.find(x=>x.accepts(sourceDomain,targetDomain))!;
   const resolve=(acceptedPose:typeof foot)=>authority.resolve({sourceDomain,targetDomain,acceptedPose,playerId:'original-gate-test',sourceRevision:0,requestId:'lawful-gate-test'},'isolated-only');
   const result=await resolve(foot);
   assert.equal(result.kind,'accepted');
   if(result.kind==='accepted')assert.deepEqual(result.landing,foot);
   assert.equal((await resolve({...foot,east:302})).kind,'rejected');
  }
 }finally{p.dispose();}
});
