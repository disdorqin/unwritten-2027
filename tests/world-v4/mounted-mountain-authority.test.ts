import assert from 'node:assert/strict';
import test from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import {loadMountedMountainRoute} from '../../src/client/engine/world/mounted-mountain-route';
import {readFile} from 'node:fs/promises';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import {certifyOriginalRidgeGroundStep} from '../../src/client/engine/physics/legacy-front-ridge';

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
  // Same 10 Hz wire foot as the ordinary host. On this sloped original tile
  // the old five-point maximum was 13 cm above the server's centre support.
  const route=await loadMountedMountainRoute({fetchBytes:async u=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer});
  for(const radiusOnly of [true,false]){
   const ground=new SupportIndex();
   for(const tile of route.surfaces.values())if(tile.domainId==='town')ground.registerSurface(radiusOnly?{...tile,centreFootOnly:undefined}:tile);
   const east=507.5,north=363.5,sim=new LocalWalkSim({east,north,height:front.support.sample(east,north)!.heightH},ground);
   sim.setDomainId('town');
   const input={right:-1/Math.sqrt(10),forward:3/Math.sqrt(10),lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
   for(let i=0;i<6;i++)sim.update(1/60,input);
   const p=sim.pose,cm=(v:number)=>Math.round(v*100)/100,wire={east:cm(p.east),north:cm(p.north),height:cm(p.height)};
   assert.equal(p.grounded,true);assert.equal(sim.blockedCount,0);
   assert.deepEqual([wire.east,wire.north],[507.26,364.21]);
   assert.equal(scene.mountedGuestMotion.supportsStep('town',wire,wire,0),!radiusOnly);
   assert.equal(wire.height,radiusOnly?25.95:25.82);
  }
  // Keep the actual D failure samples, not a synthetic slope or a relaxed
  // step limit. 34/2 is the whole run, only 20+2 coordinates were retained.
  const trace=JSON.parse(await readFile('assets-source/world-v4/review-d6-pre/d-front-ridge-playtest-receipt.json','utf8'));
  let checked=0,maxEndpointDrift=0;
  const guardIndex=new SupportIndex(),releases=[...route.surfaces.values()].filter(t=>t.domainId==='town').map(t=>guardIndex.registerSurface(t));
  for(const row of trace)for(const {from,to} of row.bad){
    assert.equal(scene.mountedGuestMotion.supportsStep('town',from,to),false);
    assert.equal(certifyOriginalRidgeGroundStep(front.support.sample,from,to),false);
    assert.equal(guardIndex.allowsGroundStep('town',from,to),false);
    assert.equal(guardIndex.allowsGroundStep('summit',from,to),true);
    for(const p of [from,to])maxEndpointDrift=Math.max(maxEndpointDrift,Math.abs(front.support.sample(p.east,p.north)!.heightH-p.height));
    checked++;
  }
  assert.equal(checked,22);
  const start={east:507.5,north:363.5,height:front.support.sample(507.5,363.5)!.heightH};
  const end={east:507.26,north:364.21,height:front.support.sample(507.26,364.21)!.heightH};
  assert.equal(certifyOriginalRidgeGroundStep(front.support.sample,start,end),true);
  assert(guardIndex.allowsGroundStep('town',start,end));
  assert(scene.mountedGuestMotion.supportsStep('town',start,end));
  const bad=trace[0].bad[0],a={...bad.from,height:front.support.sample(bad.from.east,bad.from.north)!.heightH},b={...bad.to,height:front.support.sample(bad.to.east,bad.to.north)!.heightH};
  const de=b.east-a.east,dn=b.north-a.north,d=Math.hypot(de,dn),sim=new LocalWalkSim(a,guardIndex);sim.setDomainId('town');
  const p=sim.update(d/7.5,{right:de/d,forward:dn/d,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
  assert.deepEqual([p.east,p.north,p.height],[a.east,a.north,a.height]);assert.equal(sim.blockedCount,1);
  // Real mounted provider retirement also retires the source-specific veto.
  for(const release of releases.reverse())release();
  assert.equal(guardIndex.diagnostics.analyticSurfaces,0);
  assert(guardIndex.allowsGroundStep('town',bad.from,bad.to));
  console.log('C_ORIGINAL_RIDGE_GUARD '+JSON.stringify({reported:trace.map((r:{deny:number})=>r.deny),checked,maxEndpointDrift,legalRoute:true,authority:'original Node policy'}));
  let both=0;
  for(let east=256;east<449;east++){
    const sample=front.support.sample(east,650);if(!sample)continue;const foot={east,north:650,height:sample.heightH};
    const ab=await source('town','mountain',foot),ba=await source('mountain','town',foot);
    if(ab.kind==='accepted'&&ba.kind==='accepted'){assert.deepEqual(ab.landing,ba.landing);both++;}
  }
  assert(both>0);console.log('MOUNTED_SEAM_POLICY',JSON.stringify({ordinaryOriginalCert:scene.certification,frontDomainBidirectionalSamples:both,summitSameFoot:gate,scope:'real mounted policy, not a browser walk'}));
 }finally{scene.dispose?.();}
});
