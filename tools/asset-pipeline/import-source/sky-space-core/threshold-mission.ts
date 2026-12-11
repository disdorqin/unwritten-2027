/** X01 V2 mission lifecycle. Pure adapter, not a second clock/ledger.
 * The sole host owns the trusted header, selected resources, departure receipt
 * and capture readback. No client may supply those fields as authority. */
import {BERTH_MISSION_REV,openBerthMission,advanceBerthMissionDetailed,confirmBerthMission} from './mission-berth.ts';
import type {BerthMissionCatalog,BerthCaptureBinding,BerthCaptureReadback,BerthMissionJournal} from './mission-berth.ts';
import {checkpoint,recoverMission} from './mission-session.ts';
import type {MissionHeader,MissionSession,TickPacket} from './mission-session.ts';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF,THRESHOLD_ASSET,createThresholdExpeditionCatalog} from './expedition-threshold-interlocks.ts';
import type {ThresholdHostReadback} from './expedition-threshold-interlocks.ts';
import type {OfflinePermit} from './flight.ts';
import {campaignReceipt} from './combat.ts';
import type {Campaign} from './combat.ts';
export const THRESHOLD_MISSION_REV='uw-d22-threshold-mission-v1';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(v);
const hash=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const nat=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const near=(a:unknown,b:readonly number[],eps=1e-8)=>Array.isArray(a)&&a.length===b.length&&a.every(Number.isFinite)&&Math.hypot(...a.map((x,i)=>x-b[i]!))<=eps;
const clone=<T>(v:T):T=>structuredClone(v);
export interface ThresholdMissionIdentity {
 readonly revision:typeof THRESHOLD_MISSION_REV;readonly graphRevision:typeof THRESHOLD_GRAPH;
 readonly sourceProofDigest:typeof THRESHOLD_PROOF;readonly selectionDigest:string;
 readonly departureEventId:string;readonly generation:number;readonly departureRevision:number;
 readonly header:MissionHeader;
}
export interface ThresholdCapture extends BerthCaptureBinding{
 readonly sourceProofDigest:typeof THRESHOLD_PROOF;readonly visualLeaseId:string;readonly supportLeaseId:string;
 readonly departureEventId:string;
}
export interface ThresholdCaptureReadback extends BerthCaptureReadback {
 readonly sourceProofDigest:string;readonly departureEventId:string;
 readonly assembly:ThresholdHostReadback;
}
export interface ThresholdMissionSession {readonly identity:ThresholdMissionIdentity;readonly combat:MissionSession}
export interface ThresholdMissionJournal {readonly identity:ThresholdMissionIdentity;readonly combat:BerthMissionJournal;readonly capture:ThresholdCapture|null}
const allowed=(p:OfflinePermit)=>p.device==='pc'&&p.scope==='offline-candidate'&&p.allow===true;
function identity(i:ThresholdMissionIdentity){
 if(!i||i.revision!==THRESHOLD_MISSION_REV||i.graphRevision!==THRESHOLD_GRAPH||i.sourceProofDigest!==THRESHOLD_PROOF||
 !hash(i.selectionDigest)||!id(i.departureEventId)||!nat(i.generation)||i.generation===0||!nat(i.departureRevision)||
 !i.header||i.header.role!=='expedition')throw Error('invalid threshold mission identity');
 const h=i.header;
 return Object.freeze({revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,
 selectionDigest:i.selectionDigest,departureEventId:i.departureEventId,generation:i.generation,departureRevision:i.departureRevision,
 header:Object.freeze({revision:h.revision,missionId:h.missionId,owner:h.owner,shipId:h.shipId,role:h.role,mode:h.mode,seed:h.seed,departureFlightTick:h.departureFlightTick})});
}
function catalog(i:ThresholdMissionIdentity):BerthMissionCatalog{
 const c=createThresholdExpeditionCatalog(i.selectionDigest,i.sourceProofDigest);
 return Object.freeze({revision:BERTH_MISSION_REV,graphRevision:c.base.graphRevision,selectionDigest:c.base.selectionDigest,stationCenterENH:Object.freeze([256,256,0] as const),berthENH:c.base.berthENH});
}
const sameIdentity=(a:ThresholdMissionIdentity,b:ThresholdMissionIdentity)=>JSON.stringify(identity(a))===JSON.stringify(identity(b));
export function openThresholdMission(i:ThresholdMissionIdentity,p:OfflinePermit):ThresholdMissionSession{
 const fixed=identity(i);
 return {identity:fixed,combat:openBerthMission(catalog(fixed),fixed.header,p)};
}
export function advanceThresholdMission(s:ThresholdMissionSession,packet:TickPacket,hostTick:number){
 const i=identity(s.identity);
 if(JSON.stringify(i.header)!==JSON.stringify(s.combat.header))throw Error('mission header changed');
 const r=advanceBerthMissionDetailed(s.combat,packet,hostTick);
 return {session:{identity:i,combat:r.session},events:r.events};
}
function captureBinding(i:ThresholdMissionIdentity,b:ThresholdCapture){
 if(!b||b.graphRevision!==i.graphRevision||b.selectionDigest!==i.selectionDigest||b.sourceProofDigest!==i.sourceProofDigest||
 b.departureEventId!==i.departureEventId||b.generation!==i.generation||!nat(b.revision)||b.revision<=i.departureRevision||
 !id(b.visualLeaseId)||!id(b.supportLeaseId)||b.visualLeaseId===b.supportLeaseId||!id(b.eventId)||b.eventId===i.departureEventId)
 throw Error('threshold capture identity mismatch');
 return Object.freeze({eventId:b.eventId,missionId:b.missionId,owner:b.owner,shipId:b.shipId,hostTick:b.hostTick,generation:b.generation,revision:b.revision,
 graphRevision:b.graphRevision,selectionDigest:b.selectionDigest,sourceProofDigest:b.sourceProofDigest,visualLeaseId:b.visualLeaseId,supportLeaseId:b.supportLeaseId,departureEventId:b.departureEventId});
}
function readCapture(i:ThresholdMissionIdentity,b:ThresholdCapture,readHost:(b:Readonly<ThresholdCapture>)=>ThresholdCaptureReadback|null){
 const r=readHost(b);
 if(!r||r.sourceProofDigest!==b.sourceProofDigest||r.departureEventId!==b.departureEventId)throw Error('missing threshold capture proof');
 const h=r.assembly,t=h?.threshold,c=createThresholdExpeditionCatalog(i.selectionDigest,i.sourceProofDigest).base;
 if(!h||!t||h.shipId!==b.shipId||h.actorId!==b.owner||h.tick!==b.hostTick||h.generation!==b.generation||h.revision!==b.revision||
 h.graphRevision!==b.graphRevision||h.selectionDigest!==b.selectionDigest||h.sourceProofDigest!==b.sourceProofDigest||
 h.role!=='expedition'||h.site!=='candidate-x01'||h.stance!=='berth'||!near(h.localDatum,c.berthENH)||
 h.selectedShipLeaseReady!==true||h.exactPoseVerified!==true||h.sweptHullClear!==true||h.hatch!=='closed'||h.pressureEqualized!==true||
 h.gearFraction!==0||h.rampFraction!==0||h.foldFraction!==1||h.moving!==false||h.sweepClear!==true||h.occupancyComplete!==true||
 t.shipId!==b.shipId||t.generation!==b.generation||t.revision!==b.revision||t.assetId!==THRESHOLD_ASSET.assetId||t.assetRevision!==THRESHOLD_ASSET.revision||
 t.visualSha256!==THRESHOLD_ASSET.visualSha256||t.supportSha256!==THRESHOLD_ASSET.supportSha256||
 t.visualLeaseId!==b.visualLeaseId||t.supportLeaseId!==b.supportLeaseId||t.visualReady!==true||t.supportReady!==true||
 t.frame!=='station-assembly-enh'||!near(t.visualRootENH,c.berthENH)||!near(t.supportRootENH,c.berthENH)||t.visualYawRadians!==0||t.supportYawRadians!==0)
 throw Error('stale berth assembly or threshold lease');
 const occupants=h.occupants;
 const cockpit=c.berthENH.map((x,j)=>x+c.cockpitFootENH[j]!-c.contactENH[j]!);
 if(!Array.isArray(occupants)||!occupants.length||occupants.length>64||new Set(occupants.map(o=>o.id)).size!==occupants.length||
 occupants.some(o=>!id(o.id)||!['cockpit','cabin'].includes(o.place)||o.footFrame!=='station-assembly-enh'||o.acceptedFootSupportReady!==true||
 !Array.isArray(o.acceptedFootENH)||o.acceptedFootENH.length!==3||!o.acceptedFootENH.every(Number.isFinite)||(o.place==='cockpit'&&!near(o.acceptedFootENH,cockpit,.15)))||
 occupants.filter(o=>o.place==='cockpit').length!==1||!occupants.some(o=>o.id===b.owner&&o.place==='cockpit')||(h.controlOwner!==null&&h.controlOwner!==b.owner))throw Error('invalid captured occupancy');
 return r;
}
export function confirmThresholdMission(s:ThresholdMissionSession,raw:ThresholdCapture,readHost:(b:Readonly<ThresholdCapture>)=>ThresholdCaptureReadback|null,p:OfflinePermit){
 if(!allowed(p))throw Error('capture denied');
 const i=identity(s.identity),b=captureBinding(i,raw);
 // Reconstruct from host-owned journal before the callback. Never trust a
 // caller's computed battle or a callback mutation of session/header.
 const combat=recoverMission(i.header,checkpoint(s.combat),p);
 const r=confirmBerthMission(catalog(i),combat,b,()=>readCapture(i,b,readHost),p);
 const journal:ThresholdMissionJournal={identity:i,combat:r.journal,capture:b};
 return {battle:r.battle,journal};
}
export function recoverThresholdMission(trusted:ThresholdMissionIdentity,j:ThresholdMissionJournal,readHost:(b:Readonly<ThresholdCapture>)=>ThresholdCaptureReadback|null,p:OfflinePermit){
 const i=identity(trusted);
 if(!allowed(p)||!j||!sameIdentity(i,j.identity)||!j.capture||!j.combat.capture)throw Error('threshold journal identity mismatch');
 const b=captureBinding(i,j.capture);
 const fields=['eventId','missionId','owner','shipId','hostTick','generation','revision','graphRevision','selectionDigest'] as const;
 if(Object.keys(j.combat.capture).length!==fields.length||fields.some(k=>!Object.hasOwn(j.combat.capture!,k)||j.combat.capture![k]!==b[k]))throw Error('capture journal mismatch');
 const combat=recoverMission(i.header,j.combat.combat,p);
 if(j.combat.revision!==BERTH_MISSION_REV||j.combat.graphRevision!==i.graphRevision||j.combat.selectionDigest!==i.selectionDigest||j.combat.combat.returned!==null)throw Error('combat journal mismatch');
 return confirmThresholdMission({identity:i,combat},b,readHost,p);
}
export function proposeThresholdCampaign(trusted:ThresholdMissionIdentity,j:ThresholdMissionJournal,readHost:(b:Readonly<ThresholdCapture>)=>ThresholdCaptureReadback|null,campaign:Campaign,p:OfflinePermit){
 const r=recoverThresholdMission(trusted,j,readHost,p),b=r.journal.capture!;
 // Reuse the returned battle, not another mutable callback read. The
 // proposal is still only a candidate; host CAS must consume it once.
 const i=r.journal.identity,h=i.header;
 const proposed=campaignReceipt(campaign,r.battle);
 return {campaign:proposed.campaign,intent:proposed.unlockIntent?Object.freeze({action:proposed.unlockIntent,owner:h.owner,missionId:h.missionId,shipId:h.shipId,captureEventId:b.eventId,hostTick:b.hostTick,idempotencyKey:h.owner+':'+proposed.unlockIntent,authority:null,mountAllowed:false as const,graphRevision:i.graphRevision,selectionDigest:i.selectionDigest,
 sourceProofDigest:i.sourceProofDigest,departureEventId:i.departureEventId,generation:b.generation,revision:b.revision,visualLeaseId:b.visualLeaseId,supportLeaseId:b.supportLeaseId}):null};
}
