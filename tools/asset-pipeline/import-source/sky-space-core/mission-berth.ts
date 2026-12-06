/** D22: versioned adapter for the real D19 expedition berth.
 * Existing combat reducer/journal is reused. No second clock, reward ledger,
 * server, authority or motion owner. The sole host must authenticate readback
 * and atomically consume the returned proposal. */
import {openMission,advanceMissionDetailed,checkpoint,recoverMission} from './mission-session.ts';
import type {MissionHeader,MissionSession,MissionJournal,TickPacket} from './mission-session.ts';
import {returnToPort,campaignReceipt} from './combat.ts';
import type {Campaign} from './combat.ts';
import type {Flight,OfflinePermit} from './flight.ts';
import {DOCK} from './system.ts';
import {Vec,vec3} from './vendor/inertialref/spatial/index.ts';
import type {FrameState} from './vendor/inertialref/spatial/index.ts';
export const BERTH_MISSION_REV='uw-d22-expedition-berth-v1';
export interface BerthMissionCatalog {
 readonly revision:typeof BERTH_MISSION_REV;
 readonly graphRevision:string;
 readonly selectionDigest:string;
 readonly stationCenterENH:readonly [number,number,number];
 readonly berthENH:readonly [number,number,number];
}
export interface BerthCaptureBinding {
 readonly eventId:string;readonly missionId:string;readonly owner:string;readonly shipId:string;
 readonly hostTick:number;readonly generation:number;readonly revision:number;
 readonly graphRevision:string;readonly selectionDigest:string;
}
export interface BerthCaptureReadback extends BerthCaptureBinding {
 readonly flight:Flight;
 readonly berthLeaseReady:boolean;readonly exactHullCapture:boolean;
 readonly hatchClosed:boolean;readonly pressureSafe:boolean;readonly allOccupantsOnboard:boolean;
}
export interface BerthMissionJournal {
 readonly revision:typeof BERTH_MISSION_REV;
 readonly graphRevision:string;readonly selectionDigest:string;
 readonly combat:MissionJournal;
 readonly capture:BerthCaptureBinding|null;
}
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(v);
const hash=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const allowed=(p:OfflinePermit)=>p.device==='pc'&&p.scope==='offline-candidate'&&p.allow===true;
const same=(a:readonly number[],b:readonly number[])=>a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&v===b[i]);
const clone=<T>(x:T):T=>structuredClone(x);
function catalog(c:BerthMissionCatalog){
 if(c.revision!==BERTH_MISSION_REV||!id(c.graphRevision)||!hash(c.selectionDigest)||
 !same(c.stationCenterENH,[256,256,0])||!same(c.berthENH,[274,444,-6]))throw Error('invalid exact berth catalog');
}
function exactBerth(b:FrameState,c:BerthMissionCatalog){
 const [e,n,h]=c.berthENH.map((v,i)=>v-c.stationCenterENH[i]!);
 const q=b.orientation;
 return b.frame===DOCK&&[b.position,b.velocity,b.angularVelocity].every(Vec.isFinite3)&&
 Vec.distance(b.position,vec3(e!,h!,-n!))<1e-9&&Vec.length(b.velocity)<1e-9&&Vec.length(b.angularVelocity)<1e-9&&
 [q.x,q.y,q.z,q.w].every(Number.isFinite)&&Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)<1e-9&&Math.hypot(q.x,q.y,q.z)<1e-9;
}
export function openBerthMission(c:BerthMissionCatalog,h:MissionHeader,p:OfflinePermit){
 catalog(c);if(!allowed(p)||h.role!=='expedition')throw Error('wrong first-piece role');
 return openMission(h,p);
}
/** Battle tick remains relative; commands must be accepted on the sole host's
 * actual 20Hz timeline. No independent timer advances the game here. */
export function advanceBerthMission(s:MissionSession,packet:TickPacket,hostTick:number){return advanceBerthMissionDetailed(s,packet,hostTick).session;}
export function advanceBerthMissionDetailed(s:MissionSession,packet:TickPacket,hostTick:number){
 const expected=s.header.departureFlightTick+packet.tick;
 if(!Number.isSafeInteger(expected)||hostTick!==expected)throw Error('shared tick mismatch');
 return advanceMissionDetailed(s,packet);
}
function validateCapture(c:BerthMissionCatalog,s:MissionSession,b:BerthCaptureBinding,readHost:(b:Readonly<BerthCaptureBinding>)=>BerthCaptureReadback|null){
 catalog(c);
 const h=s.header;
 if(h.role!=='expedition'||!id(b.eventId)||b.missionId!==h.missionId||b.owner!==h.owner||b.shipId!==h.shipId||
 b.graphRevision!==c.graphRevision||b.selectionDigest!==c.selectionDigest||
 ![b.hostTick,b.generation,b.revision].every(v=>Number.isSafeInteger(v)&&v>=0)||b.generation===0||
 !Number.isSafeInteger(h.departureFlightTick+s.battle.tick)||b.hostTick<=h.departureFlightTick+s.battle.tick)throw Error('capture binding mismatch');
 // Snapshot only canonical contract fields before any host callback.
 const binding=Object.freeze({eventId:b.eventId,missionId:b.missionId,owner:b.owner,shipId:b.shipId,hostTick:b.hostTick,generation:b.generation,revision:b.revision,graphRevision:b.graphRevision,selectionDigest:b.selectionDigest});
 const r=readHost(binding);
 if(!r||Object.keys(binding).some(k=>r[k as keyof BerthCaptureReadback]!==binding[k as keyof BerthCaptureBinding])||
 r.berthLeaseReady!==true||r.exactHullCapture!==true||r.hatchClosed!==true||r.pressureSafe!==true||r.allOccupantsOnboard!==true)throw Error('capture not confirmed by host');
 const f=r.flight;
 if(f.role!==h.role||f.tick!==binding.hostTick||f.phase!=='docked'||f.foot!==null||f.site!==null||!exactBerth(f.body,c))throw Error('not captured at real berth');
 return binding;
}
/** Return record is separate from the legacy origin-dock journal. */
export function confirmBerthMission(c:BerthMissionCatalog,s:MissionSession,b:BerthCaptureBinding,readHost:(b:Readonly<BerthCaptureBinding>)=>BerthCaptureReadback|null,p:OfflinePermit){
 if(!allowed(p)||s.returned||!['victory','defeat'].includes(s.battle.outcome))throw Error('return denied');
 const capture=validateCapture(c,s,b,readHost);
 const journal:BerthMissionJournal={revision:BERTH_MISSION_REV,graphRevision:capture.graphRevision,selectionDigest:capture.selectionDigest,combat:checkpoint(s),capture:clone(capture)};
 return {battle:returnToPort(s.battle,p,true),journal};
}
export function recoverBerthMission(c:BerthMissionCatalog,h:MissionHeader,j:BerthMissionJournal,readHost:(b:Readonly<BerthCaptureBinding>)=>BerthCaptureReadback|null,p:OfflinePermit){
 catalog(c);
 if(!allowed(p)||h.role!=='expedition'||j.revision!==BERTH_MISSION_REV||j.graphRevision!==c.graphRevision||j.selectionDigest!==c.selectionDigest||j.combat.returned!==null)throw Error('journal identity mismatch');
 const s=recoverMission(h,j.combat,p);
 return j.capture?confirmBerthMission(c,s,j.capture,readHost,p):{battle:s.battle,journal:clone(j)};
}
/** Never returns rewards or permissions. Host must atomically apply the key
 * against its trusted ledger, not accept a caller-supplied campaign. */
export function proposeBerthCampaign(c:BerthMissionCatalog,h:MissionHeader,j:BerthMissionJournal,readHost:(b:Readonly<BerthCaptureBinding>)=>BerthCaptureReadback|null,campaign:Campaign,p:OfflinePermit){
 const r=recoverBerthMission(c,h,j,readHost,p);
 const capture=r.journal.capture;
 if(!capture||r.battle.outcome!=='returned')throw Error('not returned');
 const proposed=campaignReceipt(campaign,r.battle);
 return {campaign:proposed.campaign,intent:proposed.unlockIntent?Object.freeze({action:proposed.unlockIntent,owner:h.owner,missionId:h.missionId,shipId:h.shipId,captureEventId:capture.eventId,hostTick:capture.hostTick,idempotencyKey:h.owner+':'+proposed.unlockIntent,authority:null,mountAllowed:false as const}):null};
}
