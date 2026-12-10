import {sameProtectedArrival,type ProtectedArrival} from '../network/legacy-transport-bridge';
import type {WorldDomainTransferReply} from '../network/formal-presence';
import {originalUndergroundRecoverySource} from './original-underground-recovery-domain';
/** Preview only. Preserve the ordinary cross-domain workset guard. A camp
 * recovery holds its own exact local target lease while the original server
 * commits; local position is never changed here. */
export async function prepareOriginalMineRecovery(a:ProtectedArrival,options:{
 readCurrent():ProtectedArrival|undefined;
 prepare(a:ProtectedArrival):Promise<boolean>;
 release():void;
 request(a:ProtectedArrival):Promise<WorldDomainTransferReply>;
}):Promise<WorldDomainTransferReply>{
 const reject=(reason:string)=>({kind:'rejected' as const,requestId:'',reason});
 const fresh=()=>sameProtectedArrival(a,options.readCurrent());
 if(!originalUndergroundRecoverySource(a.sourceDomain)||a.targetDomain!=='underground/mine'||
   a.receipt?.kind!=='reconnect-fire'||!Number.isSafeInteger(a.receipt.tripId)||a.receipt.tripId<1||!fresh())
   return reject('mine-recovery-not-current');
 let accepted=false;
 try{
  if(!await options.prepare(a)||!fresh())return reject('mine-recovery-target-not-ready');
  const r=await options.request(a);accepted=r.kind==='accepted';return r;
 }finally{if(!accepted)options.release();}
}
