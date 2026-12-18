import {currentFerryOperation,ferryDomain,type FerryView,type FerryIntent} from '../network/original-ferry-wire';
import type {ProtectedArrival} from '../network/legacy-transport-bridge';
import {sameProtectedArrival} from '../network/legacy-transport-bridge';
import {secondMineRegisteredFeet,secondMineToWorld} from '../../../shared/underground-second-mine-presence-domain';
import {secondMineAnchors,secondMineBed} from '../../../shared/underground-second-mine-layout';
import type {WorldDomainTransferReply} from '../network/formal-presence';
type Foot={east:number;north:number;height:number};
export const originalFerryChunk='original-river-ferry-r1',originalFerryRoot=originalFerryChunk+'.scene';
export function originalFerryOffer(o:{domain:string;view:FerryView|undefined;locked:boolean;foot:Foot&{grounded:boolean};certified:()=>boolean;artReady:()=>boolean}){
 const {view:v,foot:p,locked}=o;if(o.domain!==ferryDomain||!v||!o.artReady())return;
 const operation=currentFerryOperation(v,locked);if(!operation)return;
 if(operation==='board'){
  const site=v.state==='near-docked'?secondMineRegisteredFeet.nearPier:secondMineRegisteredFeet.farPier;
  if(!p.grounded||!o.certified()||Math.hypot(p.east-site.east,p.north-site.north,p.height-site.height)>1.45)return;
 }
 const label={board:'登上暗河渡船',pole:'准备撑篙',travel:'撑篙启航',disembark:'准备靠岸'}[operation];
 return {label:'E · '+label,intent:{action:'ferry',operation,expectedRevision:v.revision} as FerryIntent,
  target:operation==='board'?(v.state==='near-docked'?secondMineRegisteredFeet.farPier:secondMineRegisteredFeet.nearPier):undefined};
}
/** Original art placement formula. No extrapolation, physics, or authority.
 * The rider camera follows only the accepted snapshot's original ferry pose. */
export function originalFerryVisualFoot(v:FerryView|undefined):Foot|undefined{
 if(!v)return;
 const near=secondMineAnchors.nearPier.north,far=secondMineAnchors.farPier.north;
 if(v.state==='grounded'){const north=(near+far)/2;return secondMineToWorld({east:0,north,height:-.52+secondMineBed(north)});}
 const t=v.state==='traveling-to-far'?v.progress:v.state==='traveling-to-near'?1-v.progress:v.state.startsWith('far-')?1:0;
 return secondMineToWorld({east:0,north:near+(far-near)*t,height:-.18});
}
/** Ambient bank streaming can still own this slot even after the main stream
 * pass returns. Wait for that owner; the caller retains its normal deadline. */
export async function waitForOriginalFerryWorkset(
 busy:()=>boolean,current:()=>boolean,wait=()=>new Promise<void>(resolve=>setTimeout(resolve,16))
):Promise<boolean>{
 while(current()&&busy())await wait();
 return current();
}
/** Separate same-domain protected transfer. Do not weaken the generic
 * cross-domain portal preflight or synthesize a target pose. */
export async function prepareOriginalFerryArrival(a:ProtectedArrival,o:{readCurrent:()=>ProtectedArrival|undefined;prepare(a:ProtectedArrival):Promise<boolean>;release():void;request(a:ProtectedArrival):Promise<WorldDomainTransferReply>}):Promise<WorldDomainTransferReply>{
 const reject=(reason:string)=>({kind:'rejected' as const,requestId:'',reason});
 const fresh=()=>sameProtectedArrival(a,o.readCurrent());
 if(a.sourceDomain!==ferryDomain||a.targetDomain!==ferryDomain||a.receipt?.kind!=='ferry'||!Number.isSafeInteger(a.receipt.tripId)||a.receipt.tripId<1||!fresh())return reject('ferry-arrival-not-current');
 let accepted=false;
 try{if(!await o.prepare(a)||!fresh())return reject('ferry-arrival-target-not-ready');const result=await o.request(a);accepted=result.kind==='accepted';return result;}
 finally{if(!accepted)o.release();}
}
export function originalFerryCommitMatches(a:ProtectedArrival|undefined,domain:string,revision:number,reply:WorldDomainTransferReply){
 return !!a&&a.receipt?.kind==='ferry'&&a.sourceDomain===ferryDomain&&a.targetDomain===ferryDomain&&domain===ferryDomain&&a.sourceRevision===revision&&reply.kind==='accepted'&&reply.domain===ferryDomain&&reply.revision===revision+1&&
  Math.hypot(a.foot.east-reply.landing.east,a.foot.north-reply.landing.north,a.foot.height-reply.landing.height)<=.025&&Math.abs(a.foot.yaw-reply.landing.yaw)<.001;
}
