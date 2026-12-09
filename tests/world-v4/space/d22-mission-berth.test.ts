import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {BERTH_MISSION_REV,openBerthMission,advanceBerthMission,confirmBerthMission,recoverBerthMission,proposeBerthCampaign} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-berth.ts';
import type {BerthMissionCatalog,BerthCaptureBinding,BerthCaptureReadback} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-berth.ts';
import {MISSION_REV} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import type {MissionHeader} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import {assistedPilot} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import type {Campaign} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import {createSystem} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {createBerthTransit} from '../../../tools/asset-pipeline/import-source/sky-space-core/berth-transit.ts';
import {newFlight} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {Vec,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
const B='assets-source/world-v4/review-d6-pre/',names=['d19-station-transit-envelope-receipt.json','d19-expedition-berth-voyage-receipt.json','d19-expedition-interlocks-receipt.json'],bytes=names.map(n=>fs.readFileSync(B+n)),[envelope,voyage]=bytes.map(b=>JSON.parse(b.toString('utf8')));
const c:BerthMissionCatalog={revision:BERTH_MISSION_REV,graphRevision:'d19-real-berth-x01-offline-v1',selectionDigest:createHash('sha256').update(Buffer.concat(bytes)).digest('hex'),stationCenterENH:envelope.stationCenterENH,berthENH:envelope.berthENH};
test('D22 actual D19 berth readback; shared 20Hz host tick, recovery and idempotent proposals',()=>{
 assert(voyage.sameExactBerth&&voyage.actualGeometryBound);
 const g=createSystem({revision:c.graphRevision,starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites:[],physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:()=>false,hullSegmentClear:()=>false}});
 const station=createBerthTransit(g,envelope);
 let campaign:Campaign={wins:[],completed:[],unlockProposed:false},negative=0;
 const reject=(f:()=>unknown)=>{assert.throws(f);negative++;};
 const results=[];
 for(const mode of ['escort','defense'] as const){
  const h:MissionHeader={revision:MISSION_REV,missionId:'berth-'+mode,owner:'guest-a',shipId:'expedition-01',role:'expedition',mode,seed:'D-F4-42',departureFlightTick:100000};
  let s=openBerthMission(c,h,permit);
  const packet={missionId:h.missionId,tick:1,pilot:assistedPilot(s.battle)};
  reject(()=>advanceBerthMission(s,packet,h.departureFlightTick+2));
  while(s.battle.outcome==='active'){
   const tick=s.battle.tick+1;s=advanceBerthMission(s,{missionId:h.missionId,tick,pilot:assistedPilot(s.battle)},h.departureFlightTick+tick);
  }
  assert.equal(s.battle.outcome,'victory');assert(s.battle.playerHits>0);
  const hostTick=h.departureFlightTick+voyage.tick+s.battle.tick,body=station.pose('arrive',hostTick-1740,hostTick,1740);
  assert(station.exactEndpoint(body,'base'));
  const b:BerthCaptureBinding={eventId:'capture-'+mode,missionId:h.missionId,owner:h.owner,shipId:h.shipId,hostTick,generation:2,revision:8,graphRevision:c.graphRevision,selectionDigest:c.selectionDigest};
  const readback:BerthCaptureReadback={...b,flight:{...newFlight(h.role,hostTick),body},berthLeaseReady:true,exactHullCapture:true,hatchClosed:true,pressureSafe:true,allOccupantsOnboard:true};
  const read=()=>readback;
  reject(()=>confirmBerthMission(c,s,b,()=>null,permit));
  for(const patch of [{shipId:'other'},{owner:'other'},{revision:9},{generation:1},{hostTick:hostTick-1},{berthLeaseReady:false},{berthLeaseReady:'yes' as unknown as boolean},{exactHullCapture:false},{hatchClosed:false},{pressureSafe:false},{allOccupantsOnboard:false},{flight:newFlight(h.role,hostTick)},{flight:{...readback.flight,body:{...body,position:vec3(18,-6,-187.99)}}}]){
   reject(()=>confirmBerthMission(c,s,b,()=>({...readback,...patch}),permit));
  }
  reject(()=>confirmBerthMission(c,s,{...b,hostTick:h.departureFlightTick+s.battle.tick},read,permit));
  // Caller mutation during readback cannot change capture fields or add
  // arbitrary journal metadata.
  const mutable={...b,unexpected:'injected'};
  const guarded=confirmBerthMission(c,s,mutable,frozen=>{assert(Object.isFrozen(frozen));mutable.eventId='forged';mutable.hostTick++;return readback;},permit);
  assert.deepEqual(guarded.journal.capture,b);assert(!('unexpected' in guarded.journal.capture!));
  const r=confirmBerthMission(c,s,b,read,permit);
  const restored=recoverBerthMission(c,h,JSON.parse(JSON.stringify(r.journal)),read,permit);
  assert.deepEqual(restored.battle,r.battle);
  const proposal=proposeBerthCampaign(c,h,r.journal,read,campaign,permit);
  if(mode==='escort')assert.equal(proposal.intent,null);
  else {assert.equal(proposal.intent?.idempotencyKey,'guest-a:candidate:weiyang-pve-complete');assert.equal(proposal.intent?.captureEventId,b.eventId);assert.equal(proposal.intent?.authority,null);}
  if(mode==='defense'){
   const mutated=JSON.parse(JSON.stringify(r.journal));
   const guardedProposal=proposeBerthCampaign(c,h,mutated,()=>{mutated.capture.eventId='forged';mutated.capture.hostTick++;return readback;},campaign,permit);
   assert.equal(guardedProposal.intent?.captureEventId,b.eventId);assert.equal(guardedProposal.intent?.hostTick,b.hostTick);
  }
  campaign=proposal.campaign;
  assert.equal(proposeBerthCampaign(c,h,r.journal,read,campaign,permit).intent,null);
  reject(()=>recoverBerthMission({...c,selectionDigest:'0'.repeat(64)},h,r.journal,read,permit));
  results.push({mode,ticks:s.battle.tick,hits:s.battle.playerHits,damage:s.battle.playerDamage,hostTick,exactBerth:body.position,returned:r.battle.outcome});
 }
 console.log('D22_BERTH '+JSON.stringify({results,negative,selectionDigest:c.selectionDigest,sourceFiles:names,sharedTick:true,candidateOnly:true,mountAllowed:false,hostReadbackFixture:true,continuousCombatFlight:false}));
});
