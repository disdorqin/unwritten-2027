import type {GuestCheckpoint} from '../../../src/presence/anonymous-guest-ledger';
import {createWeiyangElevatorJournal,type ElevatorJournalStore} from '../../../src/presence/weiyang-elevator-journal';
import {validElevatorIntent,type ElevatorFoot} from '../../../src/shared/goal-b-elevator-wire';
import type {createGoalBExpeditionService} from './goal-b-expedition-service';
import type {WeiyangElevatorHost} from './goal-b-weiyang-elevator-authority';
type Contact=NonNullable<ReturnType<WeiyangElevatorHost['context']>>;
type Service=Pick<ReturnType<typeof createGoalBExpeditionService>,'installElevator'|'expedition'>;
type Ports=Readonly<{
 store:ElevatorJournalStore;now():number;
 checkpoint(id:string):GuestCheckpoint|undefined;
 commitGuest(id:string,source:GuestCheckpoint,target:GuestCheckpoint):boolean;
 context(id:string):Contact|undefined;
 /** Current live contacts AND relevant valid offline persisted feet; cannot
  * omit an occupied source car/sill just because a connection is stale. */
 contacts():readonly {principalId:string;domainId:string;foot:ElevatorFoot}[];
 /** Flush the existing accepted walking checkpoint, not a client claim. */
 checkpointWalk(id:string):boolean;
}>;
/** Mount into the existing expedition geometry and guest writer only.
 * The caller owns its existing transport, fixed tick, and correction wire.
 * No event listener, extra server, timer or permissions here. */
export async function installMountedWeiyangElevator(service:Service,ports:Ports){
 const journal=createWeiyangElevatorJournal(ports);
 const canDepart=(rider:string|undefined)=>{
  const c=journal.read(),height={lower:-6,middle:0,upper:6}[c.deck];
  return ports.contacts().every(p=>p.principalId===rider||p.domainId!=='weiyang-hub'||
   Math.abs(p.foot.height-height)>.1||
   Math.abs(p.foot.east-256)>1.8||p.foot.north<253.55||p.foot.north>257.8);
 };
 const authority=await service.installElevator({...ports,read:journal.read,commit:journal.commit,canDepart});
 if(!authority)return;
 async function action(id:string,domainRevision:number,raw:unknown){
  const c=ports.context(id);
  if(!c?.fresh||!c.connected||c.domainId!=='weiyang-hub'||c.domainRevision!==domainRevision||!validElevatorIntent(raw))return {accepted:false as const};
  if(raw.action==='ride'&&!ports.checkpointWalk(id))return {accepted:false as const};
  const accepted=await authority.action(id,raw);
  if(!accepted)return {accepted:false as const};
  if(raw.action==='exit'){
   const cp=ports.checkpoint(id);
   if(cp?.domain!=='weiyang-hub'||cp.revision!==domainRevision||!cp.foot||authority.blocksMotion(id))throw Error('Elevator exit not reconciled');
   return {accepted:true as const,exitFoot:cp.foot};
  }
  return {accepted:true as const};
 }
 return {action,tick:authority.tick,packet:authority.packet,blocksMotion:authority.blocksMotion,
  allowsTransfer:(id:string)=>!authority.blocksMotion(id),read:journal.read};
}
