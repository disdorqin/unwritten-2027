/** Sole Node host port for the fixed X01 mission/flight reducer. This port
 * does not issue departures, create ships, grant access, or own persistence.
 * Only the existing mounted host may supply and CAS the accepted state. */
import {bindMissionFlight,advanceMissionFlight} from './mission-flight-handoff.ts';
import {openThresholdMission,type ThresholdMissionIdentity} from './threshold-mission.ts';
import type {MissionEventFact,TickPacket} from './mission-session.ts';
import type {Pilot} from './combat.ts';
import type {Flight} from './flight.ts';
import type {HullMotion} from './hull-terminal.ts';
import {parseSpaceMissionIntent,type SpaceMissionIntent,type SpaceMissionContact,type MountedSpaceMissionRuntime} from '../../../../src/presence/mounted-space-mission.js';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_.:/-]{1,128}$/.test(v);
const nat=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const zero=():Pilot=>({move:{x:0,y:0,z:0},turn:{x:0,y:0,z:0},fire:false});
type Arena=ReturnType<typeof bindMissionFlight>;
export type AcceptedSpaceMission=Readonly<{
 identity:ThresholdMissionIdentity;domainId:string;domainRevision:number;
 /** Durable accepted sequence survives reconnect; not a client tick. */
 inputSequence:number;arena:Arena;
}>;
/** Called only by the mounted departure owner, never by a network action. */
export function bindAcceptedSpaceMission(identity:ThresholdMissionIdentity,flight:Flight,domainId:string,domainRevision:number):AcceptedSpaceMission{
 if(!id(domainId)||!nat(domainRevision))throw Error('invalid mounted mission domain');
 const m=openThresholdMission(identity,{device:'pc',scope:'offline-candidate',allow:true});
 const arena=bindMissionFlight(flight,m.combat);
 return Object.freeze({identity:m.identity,domainId,domainRevision,inputSequence:0,arena});
}
export interface MountedSpaceMissionPort{
 /** All state belongs to the existing authoritative flight/mission journal. */
 read(principal:string):AcceptedSpaceMission|undefined;
 /** Host checks exact current owner/ship/selection, generation and state CAS.
  * Only successful writes may be published. */
 commit(principal:string,prior:AcceptedSpaceMission,next:AcceptedSpaceMission,events:readonly MissionEventFact[],command:AcceptedSpaceCommand):boolean;
 /** Actual selected hull/surface proof, never a client boolean. */
 hullClear(prior:AcceptedSpaceMission,motion:HullMotion):boolean;
}
export type AcceptedSpaceCommand=Readonly<{kind:'input';intent:SpaceMissionIntent}|{kind:'tick';packet:TickPacket}>;
export function createMountedSpaceMissionRuntime(port:MountedSpaceMissionPort):MountedSpaceMissionRuntime{
 const inputs=new Map<string,{sequence:number;missionId:string;revision:number;generation:number;departureEventId:string;shipId:string;at:number;pilot:Pilot}>();
 const matching=(c:SpaceMissionContact,s:AcceptedSpaceMission|undefined)=>!!s&&c.connected&&s.identity.header.owner===c.principalId&&s.domainId===c.domainId&&s.domainRevision===c.domainRevision;
 const read=(c:SpaceMissionContact)=>{const s=port.read(c.principalId);return matching(c,s)?s:undefined};
 function action(c:SpaceMissionContact,raw:unknown,now:number){
  const i=parseSpaceMissionIntent(raw),s=read(c);
  if(!i||!s||s.arena.terminal||!c.fresh||!Number.isFinite(now)||i.missionId!==s.identity.header.missionId||i.sequence<=s.inputSequence)return false;
  const next={...s,inputSequence:i.sequence};
  if(!port.commit(c.principalId,s,next,[],{kind:'input',intent:i}))return false;
  if(i.action==='release')inputs.delete(c.principalId);
  else inputs.set(c.principalId,{sequence:i.sequence,missionId:i.missionId,revision:c.domainRevision,generation:s.identity.generation,departureEventId:s.identity.departureEventId,shipId:s.identity.header.shipId,at:now,pilot:i.pilot});
  return true;
 }
 /** Driven by existing server loop. Exactly one reducer step per call;
  * no independent wall timer and no client-supplied host tick. */
 function tick(c:SpaceMissionContact,now:number){
  const s=read(c);
  if(!s||s.arena.terminal)return false;
  const i=inputs.get(c.principalId),fresh=!!i&&i.missionId===s.identity.header.missionId&&i.revision===c.domainRevision&&i.generation===s.identity.generation&&i.departureEventId===s.identity.departureEventId&&i.shipId===s.identity.header.shipId&&i.sequence===s.inputSequence&&now>=i.at&&now-i.at<=300;
  const hostTick=s.arena.flight.tick+1;
  const packet={missionId:s.identity.header.missionId,tick:s.arena.mission.battle.tick+1,pilot:fresh?i.pilot:zero()};
  const r=advanceMissionFlight(s.arena,packet,hostTick,m=>port.hullClear(s,m));
  return port.commit(c.principalId,s,{...s,arena:r.state},r.events,{kind:'tick',packet});
 }
 return {
  // A durable terminal result releases the player's world movement owner;
  // the journal remains available for campaign unlock and reconnect.
  blocksMotion(c:SpaceMissionContact){const s=read(c);return !!s&&!s.arena.terminal;},action,tick,
  snapshot(c:SpaceMissionContact){
   const s=read(c);if(!s)return;
   const b=s.arena.mission.battle,f=s.arena.flight;
   // Reducer state and journal stay server-side. Public projection is scoped
   // to the owner, never conveys capture/reward permission.
   return {domainId:s.domainId,domainRevision:s.domainRevision,missionId:s.identity.header.missionId,shipId:s.identity.header.shipId,generation:s.identity.generation,departureEventId:s.identity.departureEventId,inputSequence:s.inputSequence,hostTick:f.tick,missionTick:b.tick,outcome:b.outcome,role:f.role,fuel:f.fuel,body:f.body,actors:b.actors.map(a=>({id:a.id,role:a.role,team:a.team,position:a.position,orientation:a.orientation,shield:a.shield,hull:a.hull})),bolts:b.bolts.map(a=>({id:a.id,position:a.position,velocity:a.velocity,team:a.team})),wave:b.wave};
  },
  disconnect(id:string){inputs.delete(id);}
 };
}
