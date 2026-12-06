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
import {bindMissionFlight,advanceMissionFlight} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-flight-handoff.ts';
import {BERTH_MISSION_REV,openBerthMission,confirmBerthMission,recoverBerthMission,proposeBerthCampaign} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-berth.ts';
import type {BerthMissionCatalog,BerthCaptureBinding,BerthCaptureReadback} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-berth.ts';
import {MISSION_REV} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import type {MissionHeader} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import {assistedPilot} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks.ts';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('D22 real flight -> battle -> actual captured berth, one clock',()=>{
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
 for(const [p,h] of files)assert.equal(sha(p),h,p);
 let transit:ReturnType<typeof createStowedTransit>,station:ReturnType<typeof createBerthTransit>,freeChecks=0;
 const sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:m.rows.find((x:any)=>x.site===s.id).bodyFixedAnchorRadius}));
 const model:SystemModel={revision:'d19-real-berth-x01-threshold-v2',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:(...x)=>transit.pointClear(...x),hullSegmentClear:x=>{freeChecks++;return station.freeClear(x)&&transit.clear(x);}}};
 const g=createSystem(model);transit=createStowedTransit(g,c);station=createBerthTransit(g,env);
 let tick=0,s:Flight=newFlight(role,0),local:FrameState=station.pose('depart',0,0,1740),folded=true,gearFraction=0,rampFraction=0;
 const events:any[]=[];let constraintTicks=0,freeTicks=0,gearTicks=0,rampTicks=0,foldTicks=0,contactTicks=0,alignmentTicks=0;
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
   let n=0;while(!reached(g,s,w)&&n++<500000){s=stepFlight(g,s,guidance(g,s,w));assert.equal(s.phase,'flight',JSON.stringify({i,tick:s.tick,stats:transit.stats(),local:reframe(g,s.body,siteFrame(site),s.tick*DT)}));assert(s.fuel>0);}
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
 flight(transit.route(resume,'return'));
 const standoff=vec3(0,50000,0);
 // Existing precision constraint at a fully clear standoff, NOT at berth.
 align(standoff,vec3(2,2,2));
 const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
 const catalog:BerthMissionCatalog={revision:BERTH_MISSION_REV,graphRevision:THRESHOLD_GRAPH,selectionDigest:sha(B+'registry-candidate.json'),stationCenterENH:env.stationCenterENH,berthENH:env.berthENH};
 const header:MissionHeader={revision:MISSION_REV,missionId:'threshold-return-escort',owner:'offline-guest',shipId:'expedition-x01',role,mode:'escort',seed:'D-F4-42',departureFlightTick:tick};
 const atEntry:Flight={...s,tick,phase:'flight',body:reframe(g,local,SYSTEM,tick*DT)};
 let arena=bindMissionFlight(atEntry,openBerthMission(catalog,header,permit));
 const arenaStart=tick,fuelAtEntry=s.fuel,arenaTrace=createHash('sha256');let battleTicks=0,battleChecks=0,eventCount=0,maxStep=0;
 const ids=new Set<string>();
 const firstPacket={missionId:header.missionId,tick:1,pilot:assistedPilot(arena.mission.battle)};
 assert.throws(()=>advanceMissionFlight(arena,firstPacket,tick+2,()=>true));
 assert.throws(()=>advanceMissionFlight(arena,firstPacket,tick+1,()=>false));assert.equal(arena.flight.tick,tick);assert.equal(arena.mission.battle.tick,0);
 while(!arena.terminal){
  const old=arena.flight,packet={missionId:header.missionId,tick:arena.mission.battle.tick+1,pilot:assistedPilot(arena.mission.battle)};
  const r=advanceMissionFlight(arena,packet,tick+1,motion=>{battleChecks++;return station.freeClear(motion)&&transit.clear(motion);});
  arena=r.state;tick++;battleTicks++;
  assert.equal(arena.flight.tick,tick);assert.equal(arena.mission.battle.tick,battleTicks);
  assert.equal(arena.flight.phase,'flight');assert(arena.flight.fuel<=old.fuel);
  const d=Vec.distance(old.body.position,arena.flight.body.position);maxStep=Math.max(maxStep,d);assert(d<100);
  for(const e of r.events){assert(e.hostTick===tick&&!ids.has(e.eventId));ids.add(e.eventId);eventCount++;}
  arenaTrace.update(JSON.stringify([arena.flight.tick,arena.flight.body,arena.flight.fuel])+'\n');
 }
 assert.equal(arena.mission.battle.outcome,'victory');assert(arena.mission.battle.playerHits>0);assert.equal(battleChecks,battleTicks);
 assert.equal(tick,arenaStart+battleTicks);assert.throws(()=>advanceMissionFlight(arena,{...firstPacket,tick:battleTicks+1},tick+1,()=>true));
 s=arena.flight;local=reframe(g,s.body,DOCK,tick*DT);evt('actual-battle-terminal-resume-flight');
 const battleEndBody=s.body;
 flight([{frame:DOCK,point:station.top,orientation:Q.IDENTITY,speed:250,radius:.02,capture:true}]);
 align(station.top,vec3(.8,.8,.8));foldRamp(true);constraint('arrive');
 assert(station.exactEndpoint(local,'base'));assert.equal(freeChecks,freeTicks);assert.equal(transit.stats().denied,0);
 const bad={...s.body,frame:DOCK,position:station.base,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO};
 const b=reframe(g,bad,SYSTEM,tick*DT);assert(!station.freeClear({role,tick,start:b,end:b}));
 assert.throws(()=>createPrecisionAlignment({...local,velocity:vec3(5,0,0)},station.base,Q.IDENTITY,{min:Vec.sub(station.base,vec3(1,1,1)),max:Vec.add(station.base,vec3(1,1,1))},tick,20));
 assert.equal(tick,freeTicks+constraintTicks+gearTicks+rampTicks+foldTicks+contactTicks+alignmentTicks+boardingWalkTicks+battleTicks);
 const capture:BerthCaptureBinding={eventId:'threshold-real-capture',missionId:header.missionId,owner:header.owner,shipId:header.shipId,hostTick:tick,generation:1,revision:1,graphRevision:catalog.graphRevision,selectionDigest:catalog.selectionDigest};
 const exactFlight:Flight={...s,tick,phase:'docked',body:local,site:null,foot:null};
 const readback:BerthCaptureReadback={...capture,flight:exactFlight,berthLeaseReady:true,exactHullCapture:true,hatchClosed:true,pressureSafe:true,allOccupantsOnboard:true};
 const returned=confirmBerthMission(catalog,arena.mission,capture,()=>readback,permit);
 assert.equal(returned.battle.outcome,'returned');
 assert.deepEqual(recoverBerthMission(catalog,header,JSON.parse(JSON.stringify(returned.journal)),()=>readback,permit).battle,returned.battle);
 const proposal=proposeBerthCampaign(catalog,header,returned.journal,()=>readback,{wins:[],completed:[],unlockProposed:false},permit);
 assert.equal(proposal.intent,null);assert.deepEqual(proposal.campaign.wins,['escort']);
 assert.equal(proposeBerthCampaign(catalog,header,returned.journal,()=>readback,proposal.campaign,permit).intent,null);
 console.log('D22_CONTINUOUS_VOYAGE '+JSON.stringify({role,site,sourceFiles:files.size,tick,freeTicks,freeChecks,constraintTicks,alignmentTicks,gearTicks,rampTicks,foldTicks,contactTicks,boardingWalkTicks,battleTicks,battleChecks,eventCount,playerHits:arena.mission.battle.playerHits,playerDamage:arena.mission.battle.playerDamage,battleStartTick:arenaStart,battleEndTick:arenaStart+battleTicks,battleFuelUsed:fuelAtEntry-arena.flight.fuel,maxBattleStepM:maxStep,battleTraceSha256:arenaTrace.digest('hex'),battleEndBody,actualCapture:exactFlight.body,sourceProofDigest:THRESHOLD_PROOF,returned:returned.battle.outcome,journalRecovered:true,duplicateProposalDenied:true,maxFootDeltaM,maxFootStepM,actualFootReplaySha256:actual.feetSha256,thresholdVisualSha256:threshold.sha256,thresholdSupportSha256:threshold.sidecarSha256,unchangedExteriorEnvelope:true,events,remainingFuel:s.fuel,actualGeometryBound:true,stationEnvelopeM:station.exclusion,stats:transit.stats(),sameExactBerth:true,groundWalkingLive:false,authorityFixtureOnly:true,continuousCombatFlight:true,combatDynamics:'existing scripted translating arena, no local N-body gravity; player boundary position/velocity/attitude from actual body; per-step exterior hull checks',admittedPlanetGeometryConditional:true,candidateOnly:true,mountAllowed:false}));
});
