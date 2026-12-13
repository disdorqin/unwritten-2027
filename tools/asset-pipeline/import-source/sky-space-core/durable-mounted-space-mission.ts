/** A single typed adapter over the existing D mission journal. This does not
 * fabricate a departure, a mounted-game lease, or a hull proof. Production
 * installation must supply the actual X01 departure and geometry owner. */
import {createHash} from 'node:crypto';
import {createSpaceMissionJournal,type MissionJournalEntry} from '../../../../src/presence/mounted-space-mission-journal.js';
import {parseSpaceMissionIntent} from '../../../../src/presence/mounted-space-mission.js';
import {bindAcceptedSpaceMission,createMountedSpaceMissionRuntime,type AcceptedSpaceMission,type MountedSpaceMissionPort} from './mounted-space-mission-runtime.ts';
import {advanceMissionFlight} from './mission-flight-handoff.ts';
import type {ThresholdMissionIdentity} from './threshold-mission.ts';
import type {Flight} from './flight.ts';
import type {HullMotion} from './hull-terminal.ts';
import type {TickPacket} from './mission-session.ts';

export type AcceptedDeparture=Readonly<{identity:ThresholdMissionIdentity;flight:Flight;domainId:string;domainRevision:number}>;
export interface DurableSpaceOwner {
 /** Reads the original owner's durable, already accepted free-flight
  * handoff. Never construct this from a browser's fields or berth pose. */
 readDeparture(principal:string):AcceptedDeparture|undefined;
 /** Certifies the exact current motion using static hull AND live selected
  * lease/occupancy; returns the trusted witness digest, not a boolean. */
 clearHull(prior:AcceptedSpaceMission,motion:HullMotion):string|undefined;
 /** Rechecks the exact historical witness against the owner's durable
  * evidence and original source pins. Must not infer it from a client bit. */
 verifyHistoricalHull(prior:AcceptedSpaceMission,motion:HullMotion,witness:string):boolean;
}
const sha=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const principalOK=(x:string)=>/^[a-f0-9]{32}$/.test(x);
type Live={row:MissionJournalEntry;state:AcceptedSpaceMission};
type TickReceipt={packet:TickPacket;motionDigest:string;witness:string;eventsDigest:string};
const tickReceipt=(x:unknown):x is TickReceipt=>!!x&&typeof x==='object'&&
 hash((x as TickReceipt).motionDigest)&&hash((x as TickReceipt).witness)&&hash((x as TickReceipt).eventsDigest)&&!!(x as TickReceipt).packet;

export function createDurableMountedSpaceMission(dir:string,owner:DurableSpaceOwner){
 const journal=createSpaceMissionJournal(dir),live=new Map<string,Live>();
 const witnesses=new WeakMap<AcceptedSpaceMission,{motionDigest:string;witness:string}>();
 function departure(id:string){
  const d=owner.readDeparture(id);
  if(!d||d.identity.header.owner!==id)return;
  // The stable owner receipt is small; do not reconstruct a fresh battle
  // on every movement lock, snapshot or tick.
  const identityHash=sha({identity:d.identity,flight:d.flight,domainId:d.domainId,domainRevision:d.domainRevision});
  return {identityHash,departure:d};
 }
 function initial(d:AcceptedDeparture){
  const copy=structuredClone(d);
  return bindAcceptedSpaceMission(copy.identity,copy.flight,copy.domainId,copy.domainRevision);
 }
 function recover(row:MissionJournalEntry,initial:AcceptedSpaceMission){
  let state=initial,lastWitness:string|undefined;
  if(row.domainId!==state.domainId||row.domainRevision!==state.domainRevision)throw Error('Space journal domain changed');
  for(const command of row.commands){
   if(command.kind==='controls'||command.kind==='release'){
    const input=parseSpaceMissionIntent(command.payload);
    if(!input||input.action!==command.kind||input.missionId!==state.identity.header.missionId||
      input.sequence!==command.sequence||input.sequence<=state.inputSequence||state.arena.terminal)throw Error('Invalid durable space input');
    state={...state,inputSequence:input.sequence};continue;
   }
   if(!tickReceipt(command.payload)||command.sequence!==state.inputSequence)throw Error('Missing durable hull witness');
   const receipt=command.payload,prior=state;
   const advanced=advanceMissionFlight(prior.arena,receipt.packet,prior.arena.flight.tick+1,motion=>
    sha(motion)===receipt.motionDigest&&owner.verifyHistoricalHull(prior,motion,receipt.witness)===true);
   if(sha(advanced.events)!==receipt.eventsDigest)throw Error('Space mission event replay diverged');
   state={...prior,arena:advanced.state};lastWitness=receipt.witness;
  }
  if(state.inputSequence!==row.inputSequence||lastWitness!==row.hullClearDigest)throw Error('Space journal head mismatch');
  return state;
 }
 function load(id:string):Live|undefined{
  if(!principalOK(id))return;
  const cached=live.get(id);
  const row=cached?.row??journal.readStrict(id);
  if(!row)return;
  const accepted=departure(id);
  if(!accepted||accepted.identityHash!==row.identityHash)throw Error('Missing or changed authoritative departure');
  if(cached)return cached;
  const loaded={row,state:recover(row,initial(accepted.departure))};
  live.set(id,loaded);return loaded;
 }
 /** Invoked by the original departure owner, never by a pilot wire command.
  * Missing receipt, changed proof or existing journal cannot mint another. */
 function admit(id:string,guard:()=>boolean){
  if(!principalOK(id))return false;
  if(journal.readStrict(id))return false;
  const first=departure(id);
  if(!first||!guard()||departure(id)?.identityHash!==first.identityHash)return false;
  const state=initial(first.departure);
  const row:MissionJournalEntry={version:1,principal:id,identityHash:first.identityHash,domainId:state.domainId,
   domainRevision:state.domainRevision,inputSequence:0,commands:[]};
  if(!journal.commit(undefined,row))return false;
  live.set(id,{row,state});return true;
 }
 const port:MountedSpaceMissionPort={
  read:id=>load(id)?.state,
  hullClear(prior,motion){
   witnesses.delete(prior);
   if(load(prior.identity.header.owner)?.state!==prior)return false;
   const witness=owner.clearHull(prior,motion);
   if(!hash(witness))return false;
   witnesses.set(prior,{motionDigest:sha(motion),witness});return true;
  },
  commit(id,prior,next,events,command){
   const current=load(id);
   if(!current||current.state!==prior||next.identity!==prior.identity||next.domainId!==prior.domainId||
    next.domainRevision!==prior.domainRevision)return false;
   let record:MissionJournalEntry['commands'][number],hullClearDigest=current.row.hullClearDigest;
   if(command.kind==='input'){
    const i=parseSpaceMissionIntent(command.intent);
    if(!i||i.missionId!==prior.identity.header.missionId||i.sequence<=prior.inputSequence||i.sequence!==next.inputSequence||
     next.arena!==prior.arena||events.length||prior.arena.terminal)return false;
    record={kind:i.action,sequence:i.sequence,payload:i};
   }else{
    const proof=witnesses.get(prior);witnesses.delete(prior);
    const motion:HullMotion={role:prior.arena.flight.role,tick:prior.arena.flight.tick,start:prior.arena.flight.body,end:next.arena.flight.body};
    if(!proof||proof.motionDigest!==sha(motion)||next.inputSequence!==prior.inputSequence||
     next.arena.flight.tick!==prior.arena.flight.tick+1||sha(next.arena.mission.commands.at(-1))!==sha(command.packet))return false;
    hullClearDigest=proof.witness;
    record={kind:'tick',sequence:prior.inputSequence,payload:{packet:command.packet,...proof,eventsDigest:sha(events)}};
   }
   const row:MissionJournalEntry={...current.row,inputSequence:next.inputSequence,commands:[...current.row.commands,record],
    ...(hullClearDigest?{hullClearDigest}:{})};
   if(!journal.commit(current.row,row))return false;
   live.set(id,{row,state:next});return true;
  }
 };
 const runtime=createMountedSpaceMissionRuntime(port);
 return {admit,runtime:{...runtime,disconnect(id:string){runtime.disconnect(id);live.delete(id);}},read(id:string){const s=port.read(id);return s&&structuredClone(s);}};
}
