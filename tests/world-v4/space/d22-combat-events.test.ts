import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {SHIPS} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {ShipRole} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {assistedPilot} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import type {Mode} from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import {MISSION_REV,openMission,advanceMissionDetailed,checkpoint,recoverMission} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
import type {MissionHeader,MissionEventFact} from '../../../tools/asset-pipeline/import-source/sky-space-core/mission-session.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
test('all four fleet roles, escort and defense: deterministic one-reducer host facts and exact damage accounting',()=>{
 const rows=[];
 for(const role of Object.keys(SHIPS) as ShipRole[])for(const mode of ['escort','defense'] as Mode[]){
  const h:MissionHeader={revision:MISSION_REV,missionId:'fleet-'+role+'-'+mode,owner:'guest-a',shipId:'ship-'+role,role,mode,seed:'D-F4-42',departureFlightTick:12000};
  let s=openMission(h,permit);const facts:MissionEventFact[]=[];
  while(s.battle.outcome==='active'){
   const step=advanceMissionDetailed(s,{missionId:h.missionId,tick:s.battle.tick+1,pilot:assistedPilot(s.battle)});
   s=step.session;facts.push(...step.events);
  }
  assert(s.battle.result&&s.battle.tick<=6000);
  const replay=checkpoint(s);let r=openMission(h,permit);const again:MissionEventFact[]=[];
  for(const p of replay.commands){const v=advanceMissionDetailed(r,p);r=v.session;again.push(...v.events);}
  assert.deepEqual(r.battle,s.battle);assert.deepEqual(again,facts);assert.deepEqual(recoverMission(h,replay,permit).battle,s.battle);
  const ids=new Set<string>(),fired=new Map<number,{owner:string;damage:number;tick:number;expires:number}>(),hit=new Set<number>();let damage=0,hits=0,terminals=0;
  for(const f of facts){
   assert(!ids.has(f.eventId));ids.add(f.eventId);assert.equal(f.hostTick,h.departureFlightTick+f.event.tick);assert.equal(f.shipId,h.shipId);assert.equal(f.owner,h.owner);assert(Object.isFrozen(f)&&Object.isFrozen(f.event));
   const e=f.event;
   if(e.kind==='fire'){assert(!fired.has(e.boltId));fired.set(e.boltId,{owner:e.actorId,damage:e.damage,tick:e.tick,expires:e.expires});}
   if(e.kind==='impact'){
    const b=fired.get(e.boltId);assert(b);assert.equal(b.owner,e.actorId);assert(!hit.has(e.boltId));hit.add(e.boltId);
    assert(e.tick>=b.tick&&e.tick<=b.expires&&e.fraction>=0&&e.fraction<=1);
    assert(e.shieldLost>=0&&e.hullLost>=0&&e.shieldLost+e.hullLost<=b.damage+1e-9);
    if(e.actorId==='player'){damage+=e.shieldLost+e.hullLost;hits++;}
   }
   if(e.kind==='terminal'){terminals++;assert.equal(e.result,s.battle.result);assert.equal(e.tick,s.battle.tick);}
  }
  assert.equal(terminals,1);assert.equal(hits,s.battle.playerHits);assert.equal(damage,s.battle.playerDamage);assert.equal(facts.at(-1)?.event.kind,'terminal');
  rows.push({role,mode,outcome:s.battle.outcome,ticks:s.battle.tick,facts:facts.length,bolts:fired.size,impacts:hit.size,playerHits:hits,playerDamage:damage,eventsDigest:createHash('sha256').update(JSON.stringify(facts)).digest('hex')});
 }
 console.log('D22_FLEET_EVENTS '+JSON.stringify({rows,allEightDeterministic:true,uniqueEventIds:true,damageAccountingExact:true,candidateOnly:true,mountAllowed:false,scope:'Same existing 20Hz combat reducer; host event facts only. No broadcast, reward or actual multiplayer authority.'}));
});
