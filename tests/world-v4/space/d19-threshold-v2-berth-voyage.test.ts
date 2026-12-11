import {assertPinned} from '../underground/pinned-file.mjs';
/** New single real berth/planet/return trajectory, using all existing
 * collision and fixed-datum proofs. No live host or permission. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {createSystem,SITES,SYSTEM,DOCK,siteFrame,enhToLocal} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {SystemModel} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,stepFlight,guidance,reached,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight,Waypoint} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {createStowedTransit} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-transit.ts';
import {createBerthTransit,createPrecisionAlignment,exactVerticalContactPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/berth-transit.ts';
import {createGearMotion,gearOperationPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/gear-motion.ts';
import {createRampMotion,rampOperationPose,foldOperationPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/ramp-motion.ts';
import {Vec,Quaternion as Q,reframe,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {FrameState,Vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import {THRESHOLD_MISSION_REV,openThresholdMission,advanceThresholdMission,confirmThresholdMission,recoverThresholdMission,proposeThresholdCampaign} from '../../../tools/asset-pipeline/import-source/sky-space-core/threshold-mission.ts';
import type {ThresholdMissionIdentity,ThresholdMissionSession,ThresholdCapture,ThresholdCaptureReadback} from '../../../tools/asset-pipeline/import-source/sky-space-core/threshold-mission.ts';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF,THRESHOLD_ASSET,createThresholdExpeditionCatalog} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks.ts';
import {MISSION_REV} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import {assistedPilot} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('threshold-v2 exact accepted controller foot replay on real berth/X01 full voyage, one tick timeline',()=>{
 const site='candidate-x01',role='expedition';
 const c=read(B+'d19-stowed-hull-corridors-receipt.json').rows.find((x:any)=>x.site===site&&x.role===role),env=read(B+'d19-station-transit-envelope-receipt.json'),legacy=read(B+'d19-original-station-envelope-receipt.json'),berth=read(B+'d19-expedition-berth-route-receipt.json'),contact=read(B+'d19-x01-contact-motion-receipt.json'),ground=read(B+'d19-x01-cockpit-ground-receipt.json'),fold=read(B+'d19-expedition-berth-survey.json').variant.foldSweep;
 const a=read(B+'d19-approach-candidate-x01.json'),m=read(B+'d18-c17-composed-route-receipt.json'),ship=read(B+'d10-stable-station-expedition.json');
 const ge=read(B+'d19-gear-motion-survey.json').rows.find((x:any)=>x.role===role),ra=read(B+'d19-ramp-motion-survey.json').rows.find((x:any)=>x.site===site&&x.role===role),gear=createGearMotion(ge),ramp=createRampMotion(ra);
 const radial=read(B+'d19-admitted-planet-envelope-receipt.json').rows.find((x:any)=>x.site===site);
 assert.equal(c.meshHash,radial.meshHash);assert.equal(c.sourceDigest,radial.sourceDigest);
 assert.equal(c.sourceDigest,a.sourceDigest);assert.equal(c.meshHash,a.meshHash);assert.equal(ground.meshHash,c.meshHash);assert.equal(contact.meshHash,c.meshHash);
 assert.equal(contact.gearSha256,ge.sha256);assert.equal(ground.gearSha256,ge.sha256);assert.deepEqual(c.rootENH,contact.exactNominalRootENH);assert.equal(ground.rampSha256,c.compressedRampSha256);
 assert.equal(env.movingHullRadiusM,c.boundingRadiusM);assert.equal(legacy.combinedOuterRadiusM,env.actualStationOuterRadiusM);assert(berth.continuousFixedYawSweepClear&&fold.certified);
 const files=new Map<string,string>();
 for(const [p,h] of Object.entries({...a.resourceHashes,...env.sourceHashes,...legacy.legacyAssetHashes}))files.set('public'+p,h as string);
 for(const [p,h] of Object.entries(ship.near.resourceHashes))files.set(p,h as string);
 const variant=read('assets-source/world-v4/space/d19-landing-kit/variant.json');
 for(const r of variant.assetDefinitions.filter((x:any)=>x.assetId.endsWith('.expedition')||x.assetId.endsWith('.ramp')))files.set('public'+r.uri,r.sha256);
 const threshold=read('assets-source/world-v4/space/d19-threshold-v2/variant.json'),bound=read(B+'d19-threshold-v2-hull-envelope-receipt.json'),actual=read(B+'d19-x01-threshold-v2-geometry-receipt.json'),controller=read(B+'d19-x01-threshold-v2-controller-receipt.json');
 assert(bound.exteriorEnvelopeUnchanged&&bound.aabbMarginM>0&&bound.radialMarginM>0&&bound.originalRadiusM===c.boundingRadiusM);
 assert.deepEqual(bound.assemblyRootENH,c.rootENH);assert.equal(bound.sourceDigest,c.sourceDigest);assert.equal(bound.meshHash,c.meshHash);
 assert.equal(sha(B+'d19-stowed-hull-corridors-receipt.json'),bound.originalEnvelopeReceiptSha256);
 assert.equal(sha('assets-source/world-v4/space/d19-threshold-v2/variant.json'),bound.variantSha256);
 assert.equal(actual.thresholdSha256,threshold.sha256);assert.equal(actual.thresholdSidecarSha256,threshold.sidecarSha256);assert.deepEqual(actual.failures,[]);
 assert(controller.out.pass&&controller.back.pass&&controller.out.blocked===0&&controller.back.blocked===0);
 files.set('public'+threshold.uri,threshold.sha256);files.set(threshold.sidecar,threshold.sidecarSha256);
 for(const [p,h] of Object.entries(controller.sourceHashes))files.set(p,h as string);
 for(const [p,h] of files)assertPinned(p,h);
 let transit:ReturnType<typeof createStowedTransit>,station:ReturnType<typeof createBerthTransit>,freeChecks=0;
 const sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:m.rows.find((x:any)=>x.site===s.id).bodyFixedAnchorRadius}));
 const model:SystemModel={revision:'d19-real-berth-x01-threshold-v2',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:(...x)=>transit.pointClear(...x),hullSegmentClear:x=>{freeChecks++;return station.freeClear(x)&&transit.clear(x);}}};
 const g=createSystem(model);transit=createStowedTransit(g,c);station=createBerthTransit(g,env);
 let tick=0,s:Flight=newFlight(role,0),local:FrameState=station.pose('depart',0,0,1740),folded=true,gearFraction=0,rampFraction=0;
 const events:any[]=[];let constraintTicks=0,freeTicks=0,gearTicks=0,rampTicks=0,foldTicks=0,contactTicks=0,alignmentTicks=0;
 const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
 const selectionDigest=sha(B+'registry-candidate.json');
 let mission:ThresholdMissionSession|undefined,missionEvents=0,firstCombatTick=0,lastCombatTick=0;
 function evt(kind:string){events.push({kind,tick,gearFraction,rampFraction,folded,frame:local.frame,position:local.position});}
 function constraint(direction:'depart'|'arrive'){
  assert(station.exactEndpoint(local,direction==='depart'?'base':'top'));assert(folded&&gearFraction===0&&rampFraction===0);
  const start=tick,n=1740;let prev=local.position;
  for(let k=1;k<=n;k++){tick++;local=station.pose(direction,start,tick,n);assert.equal(local.position.x,station.base.x);assert.equal(local.position.z,station.base.z);assert(Vec.distance(prev,local.position)<.4);prev=local.position;constraintTicks++;}
  assert(station.exactEndpoint(local,direction==='depart'?'top':'base'));evt(direction==='depart'?'berth-exit':'berth-return');
 }
 function foldRamp(target:boolean){
  assert(station.exactEndpoint(local,'top'));assert(gearFraction===0&&rampFraction===0&&folded!==target);
  // 30 proven one-degree swept intervals, 2 ticks/interval, at clear
  // free-air top. Geometry certificate covers the entire continuous arc.
  const start=tick;
  for(let k=1;k<=60;k++){tick++;const p=foldOperationPose(ramp,c.rootENH,{tick,startTick:start,durationTicks:60,direction:target?'fold':'unfold',freeAir:true,hatchClosed:true,gearStowed:true,rampCompressed:true,occupantsClear:true});assert(!p.walkableCandidate&&!p.mountAllowed);assert.equal(p.fraction,target?k/60:1-k/60);
   const [x,y,z]=p.transform.position,[qx,,,qw]=p.transform.rotation,[,sy,sz]=p.transform.scale;const cs=qw*qw-qx*qx,sn=2*qw*qx;
   assert(Math.hypot(x,y+cs*sy-sn*sz+10.24,z+sn*sy+cs*sz-.05)<1e-8);foldTicks++;}
  folded=target;evt(target?'folded-in-free-air':'unfolded-compressed-in-free-air');
 }
 function flight(waypoints:Waypoint[]){
  assert(!folded&&gearFraction===0&&rampFraction===0);
  s={...s,tick,phase:'flight',body:reframe(g,local,SYSTEM,tick*DT)};
  const start=tick;
  for(const [i,w] of waypoints.entries()){
   let n=0;while(!reached(g,s,w)&&n++<500000){s=stepFlight(g,s,guidance(g,s,w));assert.equal(s.phase,'flight',JSON.stringify({i,tick:s.tick,stats:transit.stats(),local:reframe(g,s.body,siteFrame(site),s.tick*DT)}));assert(s.fuel>0);
    if(mission?.combat.battle.outcome==='active'){
     const bt=mission.combat.battle.tick+1;
     const result=advanceThresholdMission(mission,{missionId:mission.identity.header.missionId,tick:bt,pilot:assistedPilot(mission.combat.battle)},s.tick);
     mission=result.session;missionEvents+=result.events.length;
     if(!firstCombatTick)firstCombatTick=s.tick;lastCombatTick=s.tick;
     assert(result.events.every(e=>e.hostTick===s.tick));
    }
   }
   assert(n<500000,'waypoint timeout '+i);
  }
  tick=s.tick;freeTicks+=tick-start;local=reframe(g,s.body,waypoints.at(-1)!.frame,tick*DT);
 }
 function align(target:Vec3,margin:Vec3){
  const start=tick,n=20,box={min:Vec.sub(target,margin),max:Vec.add(target,margin)},plan=createPrecisionAlignment(local,target,Q.IDENTITY,box,tick,n);
  const first=plan.pose(start);assert(Vec.distance(first.position,local.position)<1e-9);
  let prev=first.position;
  for(let k=1;k<=n;k++){tick++;local=plan.pose(tick);assert(Vec.distance(prev,local.position)<.1);alignmentTicks++;prev=local.position;}
  assert(Vec.distance(local.position,target)<1e-9&&Vec.length(local.velocity)<1e-8);evt('exact-local-alignment');
 }
 function moveGear(direction:'deploy'|'retract'){
  assert.equal(local.frame,siteFrame(site));assert(Vec.distance(local.position,hover)<1e-8&&rampFraction===0);
  const start=tick;for(let k=1;k<=80;k++){tick++;const p=gearOperationPose(gear,{tick,startTick:start,durationTicks:80,direction,stationaryAtCertifiedStance:true,hatchClosed:true,rampRetracted:true,occupantsClear:true});assert(!p.mountAllowed);gearFraction=p.fraction;gearTicks++;}
  assert.equal(gearFraction,direction==='deploy'?1:0);evt('gear-'+direction);
 }
 function moveContact(direction:'contact'|'lift'){
  assert(gearFraction===1&&rampFraction===0);assert(Vec.distance(local.position,direction==='contact'?hover:root)<1e-8);
  const start=tick;for(let k=1;k<=40;k++){tick++;local=exactVerticalContactPose(siteFrame(site),root,Q.IDENTITY,.1,direction,start,tick,40);assert(local.position.y>=root.y-1e-9&&local.position.y<=hover.y+1e-9);contactTicks++;}
  assert(Vec.distance(local.position,direction==='contact'?root:hover)<1e-8);evt(direction);
 }
 function moveRamp(direction:'deploy'|'retract'){
  assert(gearFraction===1&&Vec.distance(local.position,root)<1e-8);
  const start=tick;for(let k=1;k<=100;k++){tick++;const p=rampOperationPose(ramp,{tick,startTick:start,durationTicks:100,direction,stationaryAtCertifiedStance:true,gearDeployed:true,hatchClosed:true,occupantsClear:true});rampFraction=p.fraction;rampTicks++;}
  assert.equal(rampFraction,direction==='deploy'?1:0);evt('ramp-'+direction);
 }
 const root=enhToLocal(c.rootENH),hover=Vec.add(root,vec3(0,.1,0));
 evt('original-berth');constraint('depart');foldRamp(false);
 const identity:ThresholdMissionIdentity={revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,selectionDigest,departureEventId:'x01-berth-exit-1740',generation:1,departureRevision:4,header:{revision:MISSION_REV,missionId:'x01-defense-v2',owner:'guest-a',shipId:'expedition-01',role:'expedition',mode:'defense',seed:'D-F4-42',departureFlightTick:tick}};
 mission=openThresholdMission(identity,permit);
 const initial={...s,tick,phase:'flight' as const,body:reframe(g,local,SYSTEM,tick*DT)};
 flight(transit.route(initial,'out'));align(hover,vec3(.08,.06,.08));moveGear('deploy');moveContact('contact');moveRamp('deploy');
 // Replay measured central foot points, not a wait window or predicted
 // terrain heights. Source ray certificate is offline, not host acceptance.
 assert(ground.floorHeadPairs>0&&ground.closedLeafBlockedRays===15);
 const f=read(B+'d19-x01-threshold-v2-feet.json');
 assert(f.zeroResidual&&sha(B+'d19-x01-threshold-v2-feet.json')===actual.feetSha256);
 assert.deepEqual(f.out.at(-1),f.back[0]);assert.equal(f.out.length+f.back.length,actual.poses);
 assert.equal(f.out.length,controller.out.frames+1);assert.equal(f.back.length,controller.back.frames+1);
 let boardingWalkTicks=0,foot:number[]|undefined,maxFootDeltaM=0,maxFootStepM=0;
 for(const [direction,path] of [f.out,f.back].entries()){
  assert(gearFraction===1&&rampFraction===1);
  for(const next of path){
   assert(next.length===3&&next.every(Number.isFinite));
   if(foot){const delta=Math.hypot(next[0]-foot[0],next[1]-foot[1]),step=Math.abs(next[2]-foot[2]);assert(delta<=.050001);assert(step<=.180001);maxFootDeltaM=Math.max(maxFootDeltaM,delta);maxFootStepM=Math.max(maxFootStepM,step);}
   foot=next;tick++;boardingWalkTicks++;
  }
  events.push({kind:direction===0?'actual-controller-ground-replay':'actual-controller-cockpit-replay',tick,footENH:foot});
 }
 assert(Math.hypot(...foot!.map((x,i)=>x-f.out[0][i]))<.01);
 assert.throws(()=>foldOperationPose(ramp,c.rootENH,{tick,startTick:tick,durationTicks:60,direction:'fold',freeAir:false,hatchClosed:true,gearStowed:true,rampCompressed:true,occupantsClear:true}));
 moveRamp('retract');moveContact('lift');moveGear('retract');
 const resume={...s,tick,phase:'flight' as const,body:reframe(g,local,SYSTEM,tick*DT)};
 flight([...transit.route(resume,'return'),{frame:DOCK,point:station.top,orientation:Q.IDENTITY,speed:250,radius:.02,capture:true}]);
 align(station.top,vec3(.8,.8,.8));foldRamp(true);constraint('arrive');
 assert(station.exactEndpoint(local,'base'));assert.equal(freeChecks,freeTicks);assert.equal(transit.stats().denied,0);
 const bad={...s.body,frame:DOCK,position:station.base,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO};
 const badCapture=reframe(g,bad,SYSTEM,tick*DT);assert(!station.freeClear({role,tick,start:badCapture,end:badCapture}));
 assert.throws(()=>createPrecisionAlignment({...local,velocity:vec3(5,0,0)},station.base,Q.IDENTITY,{min:Vec.sub(station.base,vec3(1,1,1)),max:Vec.add(station.base,vec3(1,1,1))},tick,20));
 assert.equal(tick,freeTicks+constraintTicks+gearTicks+rampTicks+foldTicks+contactTicks+alignmentTicks+boardingWalkTicks);
 assert.equal(mission.combat.battle.outcome,'victory');assert(mission.combat.battle.playerHits>0);
 assert.equal(firstCombatTick,identity.header.departureFlightTick+1);
 assert.equal(lastCombatTick,identity.header.departureFlightTick+mission.combat.battle.tick);
 const catalog=createThresholdExpeditionCatalog(selectionDigest,THRESHOLD_PROOF),datum=catalog.base.berthENH;
 const b:ThresholdCapture={eventId:'x01-return-'+tick,missionId:identity.header.missionId,owner:identity.header.owner,shipId:identity.header.shipId,hostTick:tick,generation:1,revision:9,graphRevision:THRESHOLD_GRAPH,selectionDigest,sourceProofDigest:THRESHOLD_PROOF,departureEventId:identity.departureEventId,visualLeaseId:'return-v',supportLeaseId:'return-s'};
 const readback:ThresholdCaptureReadback={...b,flight:{...s,tick,phase:'docked',body:local,foot:null,site:null},berthLeaseReady:true,exactHullCapture:true,hatchClosed:true,pressureSafe:true,allOccupantsOnboard:true,
 assembly:{shipId:b.shipId,actorId:b.owner,tick,generation:b.generation,revision:b.revision,graphRevision:b.graphRevision,selectionDigest,sourceProofDigest:THRESHOLD_PROOF,role:'expedition',site:'candidate-x01',stance:'berth',localDatum:datum,selectedShipLeaseReady:true,exactPoseVerified:true,sweptHullClear:true,hatch:'closed',pressureEqualized:true,gearFraction:gearFraction as 0,rampFraction:rampFraction as 0,foldFraction:folded?1:0,moving:false,sweepClear:true,occupancyComplete:true,controlOwner:null,supportedWalkRoute:false,occupants:[{id:b.owner,place:'cockpit',acceptedFootENH:datum.map((v,i)=>v+catalog.base.cockpitFootENH[i]!-catalog.base.contactENH[i]!) as unknown as ENH,footFrame:'station-assembly-enh',acceptedFootSupportReady:true}],threshold:{shipId:b.shipId,generation:b.generation,revision:b.revision,assetId:THRESHOLD_ASSET.assetId,assetRevision:THRESHOLD_ASSET.revision,visualSha256:THRESHOLD_ASSET.visualSha256,supportSha256:THRESHOLD_ASSET.supportSha256,visualLeaseId:b.visualLeaseId,supportLeaseId:b.supportLeaseId,visualReady:true,supportReady:true,visualRootENH:datum,supportRootENH:datum,visualYawRadians:0,supportYawRadians:0,frame:'station-assembly-enh'}}};
 let negative=0;const reject=(fn:()=>unknown)=>{assert.throws(fn);negative++;};
 const readHost=()=>readback;
 const completed=confirmThresholdMission(mission,b,readHost,permit);
 assert.equal(completed.battle.outcome,'returned');
 assert.deepEqual(recoverThresholdMission(identity,JSON.parse(JSON.stringify(completed.journal)),readHost,permit).battle,completed.battle);
 for(const patch of [{sourceProofDigest:'0'.repeat(64)},{departureEventId:'wrong'},{generation:2},{revision:4},{visualLeaseId:'return-s'},{supportLeaseId:'old'},{hostTick:tick-1},{selectionDigest:'f'.repeat(64)},{graphRevision:'d19-real-berth-x01-offline-v1'}]){
  reject(()=>confirmThresholdMission(mission!,{...b,...patch} as ThresholdCapture,readHost,permit));
 }
 for(const patch of [{occupancyComplete:false},{pressureEqualized:false},{gearFraction:1},{rampFraction:1},{foldFraction:0},{hatch:'open'},{controlOwner:'other'},{occupants:[]},{occupants:[...readback.assembly.occupants,{...readback.assembly.occupants[0]!,id:'other-guest-on-same-pilot-foot'}]}]){
  reject(()=>confirmThresholdMission(mission!,b,()=>({...readback,assembly:{...readback.assembly,...patch}} as ThresholdCaptureReadback),permit));
 }
 for(const patch of [{visualReady:false},{supportReady:false},{visualSha256:'0'.repeat(64)},{supportSha256:'0'.repeat(64)},{visualRootENH:[0,0,0]},{frame:'candidate-x01-chart-enh'}]){
  reject(()=>confirmThresholdMission(mission!,b,()=>({...readback,assembly:{...readback.assembly,threshold:{...readback.assembly.threshold,...patch}}} as ThresholdCaptureReadback),permit));
 }
 reject(()=>recoverThresholdMission({...identity,selectionDigest:'f'.repeat(64)},completed.journal,readHost,permit));
 const malformed=JSON.parse(JSON.stringify(completed.journal));delete malformed.combat.capture.eventId;
 reject(()=>recoverThresholdMission(identity,malformed,readHost,permit));
 const mutable={...b};const guarded=confirmThresholdMission(mission,mutable,frozen=>{assert(Object.isFrozen(frozen));mutable.eventId='forged';return readback;},permit);assert.equal(guarded.journal.capture!.eventId,b.eventId);
 const priorCampaign={wins:['escort' as const],completed:['prior-escort'],unlockProposed:false};
 let calls=0;const proposed=proposeThresholdCampaign(identity,completed.journal,()=>{calls++;return readback;},priorCampaign,permit);
 assert.equal(calls,1);assert.equal(proposed.intent?.authority,null);assert.equal(proposed.intent?.idempotencyKey,'guest-a:candidate:weiyang-pve-complete');
 assert.equal(proposed.intent?.visualLeaseId,b.visualLeaseId);assert.equal(proposed.intent?.sourceProofDigest,THRESHOLD_PROOF);
 assert.equal(proposeThresholdCampaign(identity,completed.journal,readHost,proposed.campaign,permit).intent,null);
 console.log('D22_THRESHOLD_MISSION '+JSON.stringify({mission:identity.header.missionId,graphRevision:THRESHOLD_GRAPH,selectionDigest,sourceProofDigest:THRESHOLD_PROOF,departureTick:identity.header.departureFlightTick,firstCombatTick,lastCombatTick,combatTicks:mission.combat.battle.tick,combatEvents:missionEvents,hits:mission.combat.battle.playerHits,captureTick:tick,body:local.position,negative,returned:completed.battle.outcome,replay:true,singleRead:true,proposalOnly:true,actualFlightClock:true,combatSpatialCoupling:false,hostReadbackFixture:true,liveHost:false,mountAllowed:false}));
 console.log('D19_THRESHOLD_VOYAGE '+JSON.stringify({role,site,sourceFiles:files.size,tick,freeTicks,freeChecks,constraintTicks,alignmentTicks,gearTicks,rampTicks,foldTicks,contactTicks,boardingWalkTicks,maxFootDeltaM,maxFootStepM,actualFootReplaySha256:actual.feetSha256,thresholdVisualSha256:threshold.sha256,thresholdSupportSha256:threshold.sidecarSha256,unchangedExteriorEnvelope:true,events,remainingFuel:s.fuel,actualGeometryBound:true,stationEnvelopeM:station.exclusion,stats:transit.stats(),sameExactBerth:true,groundWalkingLive:false,authorityFixtureOnly:true,admittedPlanetGeometryConditional:true,candidateOnly:true,mountAllowed:false}));
});
