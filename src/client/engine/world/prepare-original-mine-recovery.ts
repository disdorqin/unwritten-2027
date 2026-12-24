import {sameProtectedArrival,type ProtectedArrival} from '../network/legacy-transport-bridge';
import type {WorldDomainTransferReply} from '../network/formal-presence';
import {originalUndergroundReconnectTarget} from './original-underground-recovery-domain';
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
 if(!originalUndergroundReconnectTarget(a.sourceDomain,a.targetDomain,a.foot)||
   a.receipt?.kind!=='reconnect-fire'||!Number.isSafeInteger(a.receipt.tripId)||a.receipt.tripId<1||!fresh())
   return reject('mine-recovery-not-current');
 let accepted=false;
 try{
  if(!await options.prepare(a)||!fresh())return reject('mine-recovery-target-not-ready');
  const r=await options.request(a);accepted=r.kind==='accepted';return r;
 }finally{if(!accepted)options.release();}
}


/** Same-domain camp recovery has a new authoritative revision, but is not
 * a cross-domain portal. Commit only that exact newly accepted foot. The
 * survival offer omits heading (the client wraps it with zero); preserve
 * the actual finite heading sent by the original authority. */
export function originalMineRecoveryCommitMatches(a:ProtectedArrival|undefined,domain:string,revision:number,reply:WorldDomainTransferReply){
 return !!a&&originalUndergroundReconnectTarget(domain,domain,a.foot)&&a.sourceDomain===domain&&a.targetDomain===domain&&a.sourceRevision===revision&&
  a.receipt?.kind==='reconnect-fire'&&Number.isSafeInteger(a.receipt.tripId)&&a.receipt.tripId>0&&
  reply.kind==='accepted'&&reply.domain===domain&&reply.revision===revision+1&&
  Math.hypot(a.foot.east-reply.landing.east,a.foot.north-reply.landing.north,a.foot.height-reply.landing.height)<=.025&&
  Number.isFinite(reply.landing.yaw);
}
