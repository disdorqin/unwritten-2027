import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {summitGuestPassportPosition} from '../../src/presence/summit-passport-guest';
import {summitPassportSites} from '../../src/presence/summit-passport-authority';
import {summitWingRackStand,isWithinSummitWingRackReach} from '../../src/shared/summit-wing-pickup';
import assert from 'node:assert/strict';
import test from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import {loadMountedMountainRoute,originalFrontRepairAnchors,originalFrontDockRestoreNeedsOwner} from '../../src/client/engine/world/mounted-mountain-route';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {readA31FrontCable} from '../../tools/voxel-tavern/town-blockout/town-a31-cable-binding';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority,releaseWakeFront} from '../../src/presence/cable-line-authority';
import type {MountedRepairRequest} from '../../src/presence/mounted-cable-policy';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import {certifyOriginalRidgeGroundStep} from '../../src/client/engine/physics/legacy-front-ridge';
import {frontRepairSites,frontRepairStaticParts,frontRepairDynamicParts} from '../../src/shared/original-front-repair-parts';
import {originalFrontRepairBlocker} from '../../src/client/engine/world/original-front-repair-art';

test('real mounted Node policy admits the same original candidate foot both directions, rejects wrong gate and wrong height',{timeout:240000},async()=>{
 let time=Date.now();
 const now=()=>time,front=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer});
 const authority=createCableLineAuthority(now);
 const scene=await createMountedPresenceCablePolicy({authority,now,dawnEpoch:now()-1000,candidateRearConnector:true});
 const source=(s:string,t:string,p:{east:number;north:number;height:number})=>scene.worldTransferPolicies!.find(x=>x.accepts(s,t))!.resolve({
   sourceDomain:s,targetDomain:t,playerId:'offline-geometry-probe',sourceRevision:0,requestId:'same-foot-geometry-probe',acceptedPose:{...p,yaw:0}
 },'not-a-network-guest');
 try{
  // The summit wire rounds horizontal world coordinates to 4 cm. Verify
  // the decoded stands, not just ideal unquantized points or grant fixtures.
  for(const stand of [...Object.values(summitPassportSites(347)),{...summitWingRackStand,area:'summit' as const}]){
   const room=stand.area==='summit'?'summit':'mountain';
   const offset=room==='summit'?{east:300,north:676}:{east:0,north:0};
   const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(x=>x.id===room)!,
    {east:stand.east+offset.east,north:stand.north+offset.north,height:stand.height})!;
   const record={east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100)};
   const decoded=summitGuestPassportPosition(room,record,0,0)!;
   assert.equal(decoded.area,stand.area);
   assert(Math.hypot(decoded.east-stand.east,decoded.north-stand.north,decoded.height-stand.height)<.03);
   const foot={east:decoded.east+offset.east,north:decoded.north+offset.north,height:decoded.height};
   assert(scene.mountedGuestMotion.supportsStep(room,foot,foot,0),JSON.stringify(foot));
   assert.equal(isWithinSummitWingRackReach(decoded),stand.east===summitWingRackStand.east);
   if(isWithinSummitWingRackReach(decoded))assert(scene.supportsSummitWingClaim(foot));
  }
  const gate={east:300,north:668,height:347};
  assert.equal(scene.certification.seam,true);
  for(const [s,t] of [['mountain','summit'],['summit','mountain']]){
   const ok=await source(s,t,gate);assert.equal(ok.kind,'accepted',JSON.stringify({s,t,ok}));if(ok.kind==='accepted')assert.deepEqual(ok.landing,{...gate,yaw:0});
   for(const reject of [{...gate,east:296.2},{...gate,height:340},{...gate,north:663.25}])assert.equal((await source(s,t,reject)).kind,'rejected');
  }
  // Same 10 Hz wire foot as the ordinary host. On this sloped original tile
  // the old five-point maximum was 13 cm above the server's centre support.
  const route=await loadMountedMountainRoute({fetchBytes:async u=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer});
  const hall=route.registry.chunks.find(c=>c.chunkId==='uw.final.legacy.railway-hall')!;
  assert.equal(hall.domainId,'town');const i=hall.instances[0],hallAsset=route.registry.sharedAssets![i.assetId];
  const collisionBytes=await readFile('public'+hallAsset.collision.uri),visualBytes=await readFile('public'+hallAsset.visual.lods[0].uri);
  assert.equal(createHash('sha256').update(collisionBytes).digest('hex'),hallAsset.collision.sha256);
  assert.equal(createHash('sha256').update(visualBytes).digest('hex'),hallAsset.visual.lods[0].sha256);
  const hallS=toSupportColliders(parseCollisionSidecar(JSON.parse(collisionBytes.toString('utf8')),i.assetId),i.instanceId,i.transform,{domainId:'town'});
  assert.equal(hallS.floors.length,4);assert.equal(hallS.blockers.length,31);
  const index=new SupportIndex();for(const c of [...hallS.floors,...hallS.blockers])index.insert(c);
  const actual=readA31FrontCable(scene.front).frontRepair!;
  assert.deepEqual(actual.anchors,originalFrontRepairAnchors);
  assert.deepEqual(scene.front.frontOperation?.repairProps?.sites,frontRepairSites);
  const fixtureIndex=new SupportIndex();
  for(const site of frontRepairSites){
   fixtureIndex.insert(originalFrontRepairBlocker(site));
   assert(fixtureIndex.bodyBlocked({east:site.east,north:site.north,standH:site.height,supportHeight:site.height,radius:.27,domainId:'town'}));
   assert.equal(fixtureIndex.query({east:site.east,north:site.north,heightH:site.height+2,maxDrop:3,domainId:'town'}),null);
  }
  for(const p of [{east:436.8,north:523.2,height:140},{east:439.98,north:515.98,height:140}]){
   assert(actual.clear(p));
   assert.equal(fixtureIndex.bodyBlocked({...p,standH:p.height,supportHeight:p.height,radius:.27,domainId:'town'}),false);
  }
  assert.equal(frontRepairStaticParts('cableWheel',frontRepairSites[1].foundationDepth).length,7);
  assert.deepEqual(frontRepairDynamicParts('weightFrame',undefined).slice(0,4).map(p=>p.w),[0,0,0,0]);
  const brake={east:524.6,north:326.6,height:26.14};
  assert.equal(index.query({east:brake.east,north:brake.north,heightH:brake.height+.2,maxDrop:.4,domainId:'town'})?.topH,brake.height);
  assert.equal(index.bodyBlocked({east:brake.east,north:brake.north,standH:brake.height,radius:.27,domainId:'town'}),false);
  assert.equal(scene.mountedGuestMotion.supportsStep('town',brake,brake,0),true);
  assert.equal(scene.lines[1]?.supported(brake),true);
  const stale={...brake,height:26};assert.equal(scene.mountedGuestMotion.supportsStep('town',stale,stale,0),false);
  const wall={east:510,north:319.65,height:26.14};
  assert(index.bodyBlocked({east:wall.east,north:wall.north,standH:wall.height,radius:.27,domainId:'town'}));
  assert.equal(scene.mountedGuestMotion.supportsStep('town',wall,wall,0),false);
  assert.equal(index.query({east:560,north:329,heightH:26.3,maxDrop:.4,domainId:'town'}),null);
  // Match the ordinary production release: wake only after original geometry
  // certification, then let the mounted policy authorize every game event.
  assert.equal(releaseWakeFront(authority,scene.frontReleaseReady),true);
  const request=(foot:typeof brake,event:MountedRepairRequest['event'],domainId='town'):MountedRepairRequest=>({
    principalId:'offline-real-hall-regression',domainId,domainRevision:0,
    acceptedFoot:{...foot,yaw:0},line:1,event,now:now(),
  });
  const strike={kind:'strike-rust'} as const;
  assert.equal(scene.authorizeMountedCableRepair(request(stale,strike)),false);
  assert.equal(scene.authorizeMountedCableRepair(request(wall,strike)),false);
  assert.equal(scene.authorizeMountedCableRepair(request(brake,strike,'west')),false);
  const pull={kind:'pull-brake'} as const;
  assert.equal(authority.applyEvent(1,pull),undefined);
  for(let i=1;i<=9;i++){
    assert.equal(scene.authorizeMountedCableRepair(request(brake,strike)),true);
    assert(authority.applyEvent(1,strike));
    assert.equal(authority.snapshot(1).impacts,i);
  }
  assert.equal(scene.authorizeMountedCableRepair(request(brake,pull)),true);
  assert(authority.applyEvent(1,pull));
  assert.equal(authority.snapshot(1).brakePulled,true);
  assert.equal(authority.flags().cableLine1Open,false);
  function findStance(anchor: {east:number;north:number}) {
    for(let ring=0;ring<=8;ring++)for(let x=-ring;x<=ring;x++)for(let z=-ring;z<=ring;z++){
      if(Math.max(Math.abs(x),Math.abs(z))!==ring||Math.hypot(x,z)*.25>2.20)continue;
      const east=anchor.east+x*.25,north=anchor.north+z*.25,height=actual.surfaceAt(east,north);
      if(height===undefined)continue;
      const p={east:Math.round(east*100)/100,north:Math.round(north*100)/100,height:Math.round(height*100)/100};
      if(scene.mountedGuestMotion.supportsStep('town',p,p,0)&&scene.lines[1]?.supported(p))return p;
    }
    throw Error('No server movement and repair stance near '+JSON.stringify(anchor));
  }
  const wheel=findStance(actual.anchors.cableWheel),tower=findStance(actual.anchors.weightTower),frame=findStance(actual.anchors.weightFrame);
  const startPry=now();
  function operate(foot:typeof brake,event:MountedRepairRequest['event'],t=now()){
    assert.equal(scene.authorizeMountedCableRepair({...request(foot,event),now:t}),true,JSON.stringify({foot,event}));
    assert(authority.applyEvent(1,event),JSON.stringify(event));
  }
  for(let i=0;i<8;i++)operate(wheel,{kind:'pry-cable',effort:.125},startPry+300*i);
  for(let i=0;i<3;i++)operate(wheel,{kind:'tighten-cable'});
  for(let index=0;index<4;index++){
    operate(tower,{kind:'take-weight',index});
    operate(frame,{kind:'hang-weight',index});
  }
  assert.equal(authority.snapshot(1).stage,'full-line');
  assert.equal(authority.flags().cableLine2Open,false);
  const frontBinding=readA31FrontCable(scene.front).front;
  assert(frontBinding?.ready===true,'original front cable service must be ready after repair');
  const svc=frontBinding.service;
  const deck=route.registry.chunks.find(c=>c.chunkId==='original-front-base-dock')!;
  const asset=deck.assets![0]!,instance=deck.instances[0]!;
  const bytes=await readFile('public'+asset.collision.uri);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.collision.sha256);
  assert.equal(createHash('sha256').update(await readFile('public'+asset.visual.lods[0]!.uri)).digest('hex'),asset.visual.lods[0]!.sha256);
  const slab=toSupportColliders(parseCollisionSidecar(JSON.parse(bytes.toString()),asset.assetId),instance.instanceId,instance.transform,{domainId:'town'});
  const ground=new SupportIndex();
  for(const tile of route.surfaces.values())if(tile.domainId==='town')ground.registerSurface(tile);
  for(const c of [...hallS.floors,...hallS.blockers])ground.insert(c);
  const exits=([0,1] as const).map(cabin=>({east:526+(cabin?1.55:-1.55),north:351.9,height:26}));
  const sample=(p:typeof brake)=>ground.query({...p,heightH:p.height+.43,maxDrop:5,domainId:'town'})?.topH;
  for(const p of exits)assert(sample(p)!<25.5);
  for(const c of [...slab.floors,...slab.blockers])ground.insert(c);
  for(const p of exits){
    assert.equal(sample(p),26);
    assert.equal(actual.surfaceAt(p.east,p.north),26);
    assert(!ground.bodyBlocked({...p,standH:26,radius:.27,domainId:'town'}));
  }
  // Drive the service clock only. No rider or inventory is inserted into Presence.
  const requestRide={playerId:'probe',principalId:'a'.repeat(32),requestId:'board',domainId:'town',domainRevision:0,line:1,cabin:0} as const;
  let ride:import('../../src/shared/cable-ride').CableRideSnapshot|undefined;
  const stops:string[]=[];
  for(let i=0;i<1800&&stops.at(-1)!=='summit';i++,time+=500){
    const a=svc.ridePose({cabin:0});
    if(!ride){
      if(a?.station!=='base')continue;
      const acceptedFoot={...exits[0]!,yaw:0};
      if(scene.readCableDockOffer?.('town',0,acceptedFoot,undefined)?.action!=='board')continue;
      const reply=await scene.resolveCableRideRequest({...requestRide,action:'board',acceptedFoot,now:time,acceptedAt:time,ride});
      assert(reply.kind==='accepted'&&'rideEpochMs' in reply);
      ride={rideId:'probe',domain:'town',domainRevision:0,line:1,cabin:0,boardedAt:time,rideEpochMs:reply.rideEpochMs};
      stops.push('base');continue;
    }
    const pose=scene.resolveCableRidePose(ride);assert(pose);
    const offer=scene.readCableDockOffer?.('town',0,pose,ride);
    if(!a?.station){assert(!offer);continue;}
    if(stops.at(-1)===a.station)continue;
    assert.equal(offer?.action,'exit');
    const reply=await scene.resolveCableRideRequest({...requestRide,requestId:'exit',action:'exit',acceptedFoot:pose,now:time,acceptedAt:time,ride});
    assert(reply.kind==='accepted'&&'landing' in reply);
    assert(Math.abs(sample(reply.landing)!-reply.landing.height)<.01);
    stops.push(a.station);
  }
  assert.deepEqual(stops,['base','middle','summit']);
  console.log('ORIGINAL_LOWER_CABLE_REPAIR '+JSON.stringify({wheel,tower,frame,stage:authority.snapshot(1).stage,scope:'Node mounted route; independent stances, not a continuous walk or ride'}));


  console.log('FINAL_RAILWAY_HALL_AUTHORITY '+JSON.stringify({floors:4,blockers:31,brake,anchor:actual.anchors.brake,staleHeightRejected:true,wallRejected:true,scope:'actual builder/client S + mounted server policy; not browser ride'}));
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

test('only the authored H26 dock seam retains its saved foot until the dock lease mounts',()=>{
 const foot={east:522.33,north:355.44,height:26};
 assert(originalFrontDockRestoreNeedsOwner('town',foot));
 assert(!originalFrontDockRestoreNeedsOwner('town',{...foot,height:19.7745}));
 assert(!originalFrontDockRestoreNeedsOwner('town',{east:foot.east,north:foot.north}));
 assert(!originalFrontDockRestoreNeedsOwner('town',{...foot,north:358}));
 assert(!originalFrontDockRestoreNeedsOwner('mountain',foot));
});
