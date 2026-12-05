import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSION_REV,openMission,advanceMission,confirmReturn,checkpoint,recoverMission,proposeCampaign } from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import type { MissionHeader,MissionSession,DockReadback } from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import { assistedPilot } from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import type { Campaign,Mode } from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import { newFlight,launch,stepFlight,planRoute,guidance,reached,capture } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import { createSystem } from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import { Vec,vec3 } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
function header(mode:Mode,id:string):MissionHeader {
 return {revision:MISSION_REV,missionId:id,owner:'guest-a',shipId:'fleet-transport-01',role:'transport-engineering',mode,seed:'D-F4-42',departureFlightTick:0};
}
const neutral={move:Vec.ZERO,turn:Vec.ZERO,fire:false};
test('D22 idle allied victory is not personal progression',()=>{
 const h={...header('defense','idle-defense'),seed:'D-F4-loss',role:'interceptor' as const};
 let s=openMission(h,permit);
 while(s.battle.outcome==='active')s=advanceMission(s,{missionId:h.missionId,tick:s.battle.tick+1,pilot:neutral});
 assert.equal(s.battle.outcome,'victory');
 assert.equal(s.battle.playerHits,0);assert.equal(s.battle.playerDamage,0);
 s=confirmReturn(s,realDock(h),permit);
 const r=proposeCampaign({wins:['escort'],completed:[],unlockProposed:false},s,permit);
 assert.deepEqual(r.campaign.wins,['escort']);assert.equal(r.intent,null);
 console.log('D22 idle victory',s.battle.tick,'no contribution or unlock');
});
function run(s:MissionSession){
 while(s.battle.outcome==='active')s=advanceMission(s,{missionId:s.header.missionId,tick:s.battle.tick+1,pilot:assistedPilot(s.battle)});
 return s;
}
function realDock(h:MissionHeader):DockReadback{
 const g=createSystem();let f=launch(g,newFlight(h.role),permit);
 for(let i=0;i<100;i++)f=stepFlight(g,f,{translation:vec3(0,1,0),rotation:Vec.ZERO,throttle:0});
 for(const w of planRoute(g,f,'dock')){
   let n=0;
   while(!reached(g,f,w)&&n++<30000){
    f=stepFlight(g,f,guidance(g,f,w));
    assert.notEqual(f.phase,'failed');
   }
   assert.ok(n<30000);
 }
 f=capture(g,f,'dock',permit);
 return {eventId:'dock-'+h.missionId,owner:h.owner,missionId:h.missionId,shipId:h.shipId,flight:f};
}
test('D22 valid controls only, strict sequence and mobile rejection',()=>{
 const h=header('escort','mission-1');const s=openMission(h,permit);
 assert.throws(()=>openMission(h,{...permit,device:'mobile'}));
 assert.throws(()=>advanceMission(s,{missionId:'other',tick:1,pilot:neutral}));
 assert.throws(()=>advanceMission(s,{missionId:h.missionId,tick:2,pilot:neutral}));
 assert.throws(()=>advanceMission(s,{missionId:h.missionId,tick:1,pilot:{...neutral,move:vec3(2,0,0)}}));
 assert.throws(()=>advanceMission(s,{missionId:h.missionId,tick:1,pilot:{...neutral,fire:1 as unknown as boolean}}));
 const a=advanceMission(s,{missionId:h.missionId,tick:1,pilot:neutral});
 assert.equal(s.battle.tick,0);assert.equal(a.battle.tick,1);
 assert.throws(()=>advanceMission(a,{missionId:h.missionId,tick:1,pilot:neutral}));
});
test('D22 checkpoint recovery, two victories, physical dock readback and idempotent intent',()=>{
 let campaign:Campaign={wins:[],completed:[],unlockProposed:false};
 for(const mode of ['escort','defense'] as const){
   const h=header(mode,'session-'+mode);
   let s=openMission(h,permit);
   for(let i=0;i<100;i++)s=advanceMission(s,{missionId:h.missionId,tick:s.battle.tick+1,pilot:assistedPilot(s.battle)});
   const cp=checkpoint(s);
   const recovered=recoverMission(h,JSON.parse(JSON.stringify(cp)),permit);
   assert.deepEqual(recovered.battle,s.battle);
   assert.throws(()=>recoverMission({...h,owner:'other'},cp,permit));
   const corrupted=structuredClone(cp);
   const bad={...corrupted,commands:[...corrupted.commands,{missionId:h.missionId,tick:2,pilot:neutral}]};
   assert.throws(()=>recoverMission(h,bad,permit));
   s=run(s);const again=run(recovered);
   assert.deepEqual(s.battle,again.battle);assert.equal(s.battle.outcome,'victory');
   const d=realDock(h);
   assert.throws(()=>confirmReturn(s,{...d,owner:'other'},permit));
   assert.throws(()=>confirmReturn(s,{...d,shipId:'different'},permit));
   assert.throws(()=>confirmReturn(s,{...d,flight:newFlight(h.role)},permit));
   assert.throws(()=>confirmReturn(s,{...d,flight:{...d.flight,body:{...d.flight.body,position:vec3(30,0,0)}}},permit));
   s=confirmReturn(s,d,permit);
   assert.throws(()=>confirmReturn(s,d,permit));
   const restored=recoverMission(h,JSON.parse(JSON.stringify(checkpoint(s))),permit);
   assert.deepEqual(restored.battle,s.battle);
   const r=proposeCampaign(campaign,restored,permit);
   if(mode==='escort')assert.equal(r.intent,null);
   else {assert.equal(r.intent?.idempotencyKey,'guest-a:candidate:weiyang-pve-complete');assert.equal(r.intent?.authority,null);}
   campaign=r.campaign;
   assert.equal(proposeCampaign(campaign,restored,permit).intent,null);
   assert.ok(s.battle.playerHits>0&&s.battle.playerDamage>0);
   console.log('D22',mode,'battle ticks',s.battle.tick,'physical dock ticks',d.flight.tick,'player hits',s.battle.playerHits,'damage',s.battle.playerDamage,'recover exact');
 }
});
