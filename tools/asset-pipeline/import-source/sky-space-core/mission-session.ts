/** D22. Pure mission journal/host port around the D20/D21 simulation.
 * No network, database, authorization, or reward side effects.
 * Only the future sole Presence host can supply trusted headers and dock
 * readbacks. Client packets contain controls, never Battle or Flight state.
 */
import { createBattle,tickBattleDetailed,returnToPort,campaignReceipt } from './combat.ts';
import type { Battle,Campaign,Mode,Pilot,CombatEvent } from './combat.ts';
import { SHIPS } from './flight.ts';
import type { ShipRole,Flight,OfflinePermit } from './flight.ts';
import { DOCK } from './system.ts';
import { Vec } from './vendor/inertialref/spatial/index.ts';
export const MISSION_REV='uw-d22-mission-journal-v1';
export const MAX_TICKS=6000;
export interface MissionHeader {
  revision:typeof MISSION_REV;
  missionId:string;
  owner:string;
  shipId:string;
  role:ShipRole;
  mode:Mode;
  seed:string;
  departureFlightTick:number;
}
export interface TickPacket {missionId:string;tick:number;pilot:Pilot}
export interface DockReadback {
  /** A host-owned capture event, NOT a client field. */
  eventId:string;missionId:string;owner:string;shipId:string;
  flight:Flight;
}
export interface MissionJournal {
  header:MissionHeader;
  commands:readonly TickPacket[];
  returned:DockReadback|null;
}
export interface MissionSession {
  header:MissionHeader;
  battle:Battle;
  commands:readonly TickPacket[];
  returned:DockReadback|null;
}
const candidatePermit={device:'pc',scope:'offline-candidate',allow:true} as const;
const allowed=(p:OfflinePermit)=>p.device==='pc'&&p.scope==='offline-candidate'&&p.allow===true;
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
const clone=<T>(x:T):T=>structuredClone(x);
function validHeader(h:MissionHeader) {
  if(h.revision!==MISSION_REV||![h.missionId,h.owner,h.shipId,h.seed].every(validId)||
    !Object.hasOwn(SHIPS,h.role)||!['escort','defense'].includes(h.mode)||
    !Number.isSafeInteger(h.departureFlightTick)||h.departureFlightTick<0)throw Error('invalid trusted mission header');
}
function equalHeader(a:MissionHeader,b:MissionHeader){
  return a.revision===b.revision&&a.missionId===b.missionId&&a.owner===b.owner&&a.shipId===b.shipId&&a.role===b.role&&a.mode===b.mode&&a.seed===b.seed&&a.departureFlightTick===b.departureFlightTick;
}
function normalizePacket(p:TickPacket,h:MissionHeader,tick:number):TickPacket {
  if(p.missionId!==h.missionId||!Number.isSafeInteger(p.tick)||p.tick!==tick||tick<1||tick>MAX_TICKS)throw Error('wrong mission or out-of-order tick');
  const clean=(v:unknown)=>{
    if(!v||typeof v!=='object')throw Error('invalid control');
    const {x,y,z}=v as {x:number;y:number;z:number};
    if(![x,y,z].every(n=>Number.isFinite(n)&&Math.abs(n)<=1))throw Error('invalid control');
    return {x,y,z};
  };
  if(typeof p.pilot?.fire!=='boolean')throw Error('invalid fire input');
  return {missionId:p.missionId,tick:p.tick,pilot:{move:clean(p.pilot.move),turn:clean(p.pilot.turn),fire:p.pilot.fire}};
}
export function openMission(h:MissionHeader,p:OfflinePermit):MissionSession {
  if(!allowed(p))throw Error('mission denied');
  validHeader(h);
  const battle={...createBattle(h.mode,h.seed,h.role,candidatePermit),mission:h.missionId};
  return {header:clone(h),battle,commands:[],returned:null};
}
export interface MissionEventFact {
  readonly eventId:string;readonly missionId:string;readonly owner:string;readonly shipId:string;
  readonly hostTick:number;readonly event:Readonly<CombatEvent>;
}
export function advanceMission(s:MissionSession,packet:TickPacket):MissionSession {
  return advanceMissionDetailed(s,packet).session;
}
/** Host-facing deterministic facts from the very same accepted control step.
 * IDs are scoped to a trusted mission header; the host alone authenticates
 * input, broadcasts events and commits durable rewards. */
export function advanceMissionDetailed(s:MissionSession,packet:TickPacket){
  if(s.returned||s.battle.outcome!=='active')throw Error('mission terminal');
  const c=normalizePacket(packet,s.header,s.battle.tick+1);
  const hostTick=s.header.departureFlightTick+c.tick;
  if(!Number.isSafeInteger(hostTick))throw Error('invalid shared host tick');
  const r=tickBattleDetailed(s.battle,c.pilot);
  const events:MissionEventFact[]=r.events.map((event,i)=>Object.freeze({
    eventId:s.header.missionId+':'+c.tick+':'+i,missionId:s.header.missionId,owner:s.header.owner,shipId:s.header.shipId,
    hostTick,event:Object.freeze(event)
  }));
  return {session:{...s,battle:r.battle,commands:[...s.commands,c]},events:Object.freeze(events)};
}
function validDock(s:MissionSession,d:DockReadback) {
  if(!validId(d.eventId)||d.missionId!==s.header.missionId||d.owner!==s.header.owner||d.shipId!==s.header.shipId)throw Error('wrong capture binding');
  const f=d.flight,b=f.body,q=b.orientation;
  if(!Number.isSafeInteger(f.tick)||f.tick<=s.header.departureFlightTick||f.role!==s.header.role||
    f.phase!=='docked'||b.frame!==DOCK||f.site!==null||f.foot!==null||
    ![b.position,b.velocity,b.angularVelocity].every(Vec.isFinite3)||
    ![q.x,q.y,q.z,q.w].every(Number.isFinite)||Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)>1e-6||
    Vec.length(b.position)>.15||Vec.length(b.velocity)>.35||Vec.length(b.angularVelocity)>.15||Math.abs(q.w)<.995)
    throw Error('not a valid captured dock state');
}
export function confirmReturn(s:MissionSession,d:DockReadback,p:OfflinePermit):MissionSession {
  if(!allowed(p)||s.returned||!['victory','defeat'].includes(s.battle.outcome))throw Error('return denied');
  validDock(s,d);
  return {...s,battle:returnToPort(s.battle,candidatePermit,true),returned:clone(d)};
}
export function checkpoint(s:MissionSession):MissionJournal {
  // Do not accept or persist a caller-supplied computed Battle. Replay the
  // trusted command journal on recovery, under the exact revision.
  return clone({header:s.header,commands:s.commands,returned:s.returned});
}
export function recoverMission(trusted:MissionHeader,journal:MissionJournal,p:OfflinePermit):MissionSession {
  if(!allowed(p))throw Error('recovery denied');
  validHeader(trusted);validHeader(journal.header);
  if(!equalHeader(trusted,journal.header)||!Array.isArray(journal.commands)||journal.commands.length>MAX_TICKS)throw Error('checkpoint identity mismatch');
  let s=openMission(trusted,p);
  for(const packet of journal.commands)s=advanceMission(s,packet);
  if(journal.returned!==null)s=confirmReturn(s,journal.returned,p);
  return s;
}
/** Returns only a proposal; the host must atomically consume the idempotency
 * key with its own authoritative campaign ledger. No actual reward here. */
export function proposeCampaign(c:Campaign,s:MissionSession,p:OfflinePermit) {
  if(!allowed(p)||!s.returned||s.battle.outcome!=='returned')throw Error('proposal denied');
  validDock(s,s.returned);
  const r=campaignReceipt(c,s.battle);
  return {campaign:r.campaign,intent:r.unlockIntent?{
    action:r.unlockIntent,owner:s.header.owner,missionId:s.header.missionId,
    idempotencyKey:s.header.owner+':'+r.unlockIntent,authority:null,mountAllowed:false as const
  }:null};
}
