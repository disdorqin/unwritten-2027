import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';

test('real mounted Node policy admits the same original candidate foot both directions, rejects wrong gate and wrong height',{timeout:240000},async()=>{
 const now=()=>Date.now(),front=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer});
 const scene=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch:now()-1000,candidateRearConnector:true});
 const source=(s:string,t:string,p:{east:number;north:number;height:number})=>scene.worldTransferPolicies!.find(x=>x.accepts(s,t))!.resolve({
   sourceDomain:s,targetDomain:t,playerId:'offline-geometry-probe',sourceRevision:0,requestId:'same-foot-geometry-probe',acceptedPose:{...p,yaw:0}
 },'not-a-network-guest');
 try{
  const gate={east:300,north:668,height:347};
  assert.equal(scene.certification.seam,true);
  for(const [s,t] of [['mountain','summit'],['summit','mountain']]){
   const ok=await source(s,t,gate);assert.equal(ok.kind,'accepted',JSON.stringify({s,t,ok}));if(ok.kind==='accepted')assert.deepEqual(ok.landing,{...gate,yaw:0});
   for(const reject of [{...gate,east:296.2},{...gate,height:340},{...gate,north:663.25}])assert.equal((await source(s,t,reject)).kind,'rejected');
  }
  let both=0;
  for(let east=256;east<449;east++){
    const sample=front.support.sample(east,650);if(!sample)continue;const foot={east,north:650,height:sample.heightH};
    const ab=await source('town','mountain',foot),ba=await source('mountain','town',foot);
    if(ab.kind==='accepted'&&ba.kind==='accepted'){assert.deepEqual(ab.landing,ba.landing);both++;}
  }
  assert(both>0);console.log('MOUNTED_SEAM_POLICY',JSON.stringify({ordinaryOriginalCert:scene.certification,frontDomainBidirectionalSamples:both,summitSameFoot:gate,scope:'real mounted policy, not a browser walk'}));
 }finally{scene.dispose?.();}
});
