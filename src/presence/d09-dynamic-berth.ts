/** Exclusive D19 berth transaction over an actual dynamic resource owner.
 * No owner is created from D09 static V/S or client claims. Missing dynamic
 * source/readback, occupancy inventory or canonical pose keeps it closed. */
import {randomBytes} from 'node:crypto';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
import type {D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import {D19_BOUNDARY,D19_STATIONARY_DECK_BOUNDS,D19_END_TICK,type D19MotionPose} from '../shared/world-v4/space/d09-dynamic-berth-source.js';
export type D09ThresholdLease=Readonly<{ship:string;berth:string;generation:number;selectionDigest:string;scope:string;mountAllowed:boolean;candidateOnly:boolean;graph:string;proof:string;visualPin:string;supportPin:string;visualLease:string;supportLease:string}>;
export type D09BerthReservation=Readonly<{id:string;principal:string;epoch:number;domainRevision:number;selectionDigest:string;visualLease:string;supportLease:string}>;
export type D09DepartureRecord=Readonly<{principal:string;domainId:string;domainRevision:number;selectionDigest:string;generation:number;physicalBerth?:true;shipId:string}>;
export type D09DynamicBody=D07Body&Readonly<{principal:string}>;
type Foot=Readonly<{east:number;north:number;height:number}>;
const valid=(f:Foot)=>[f.east,f.north,f.height].every(Number.isFinite);
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Uses conservative whole original swept hull envelope; no floor is invented
 * in it. Used only to reject occupied or crossing motion during reservation. */
function d19SweptBox(B:typeof D19_BOUNDARY|typeof D19_STATIONARY_DECK_BOUNDS,a:Foot,b:Foot,radius=.28,bodyHeight=1.8){
 if(!valid(a)||!valid(b)||!Number.isFinite(radius)||radius<0||!Number.isFinite(bodyHeight)||bodyHeight<0)return true;
 const lo=[B.west-radius,B.south-radius,B.bottom-bodyHeight],hi=[B.east+radius,B.north+radius,B.top],A=[a.east,a.north,a.height],C=[b.east,b.north,b.height];
 let enter=0,leave=1;
 for(let i=0;i<3;i++){const q=A[i]!,d=C[i]!-q;if(Math.abs(d)<1e-12){if(q<lo[i]!||q>hi[i]!)return false;continue;}
 const f=(lo[i]!-q)/d,g=(hi[i]!-q)/d;enter=Math.max(enter,Math.min(f,g));leave=Math.min(leave,Math.max(f,g));if(enter>leave)return false;}
 return true;
}
export function d19SweptColumn(a:Foot,b:Foot,radius=.28,bodyHeight=1.8){return d19SweptBox(D19_BOUNDARY,a,b,radius,bodyHeight);}
export function d19SweptDeck(a:Foot,b:Foot,radius=.28,bodyHeight=1.8){return d19SweptBox(D19_STATIONARY_DECK_BOUNDS,a,b,radius,bodyHeight);}
export function d19DeckVacant(bodies:readonly D09DynamicBody[]|undefined){
 return !!bodies&&bodies.every(b=>typeof b.principal==='string'&&!!b.principal&&valid(b)&&Number.isFinite(b.radius)&&b.radius>=.28&&Number.isFinite(b.bodyHeight)&&b.bodyHeight>=1.8&&!d19SweptDeck(b,b,b.radius,b.bodyHeight));
}
/** Stage owns the real actual V/S and all original deck/gear/fold dependencies.
 * Before CAS it has applied the next pose with rollback; finalization only
 * frees previous staged ownership, never grants new motion. */
export type D09DynamicResourceView=Readonly<{reservationId:string;tick:number;visualLease:string;supportLease:string;pose:D19MotionPose}>;
export interface D09DynamicResourceStage {
 view():D09DynamicResourceView|undefined;
 rollback():void;
 /** Must be synchronous, nonthrowing, no new allocations or resource reads. */
 finalize():void;
}
export interface D09DynamicResourcePort {
 /** Real active dynamic root, exact revised *static* D19 deck and folded ramp,
  * stowed gear, exact selected source, plus both resource leases present. */
 ready(source:D09ExpeditionVerified,lease:D09ThresholdLease):boolean;
 pose(tick:number):D19MotionPose;
 prepareStart(reservation:D09BerthReservation,source:D09ExpeditionVerified,lease:D09ThresholdLease,pose:D19MotionPose):D09DynamicResourceStage|undefined;
 prepareAdvance(reservation:D09BerthReservation,prior:D19MotionPose,next:D19MotionPose):D09DynamicResourceStage|undefined;
 prepareFinish(reservation:D09BerthReservation,end:D19MotionPose):D09DynamicResourceStage|undefined;
 current(reservation:D09BerthReservation):D09DynamicResourceView|undefined;
}
type Selection=Readonly<{principal:string;revision:number;epoch:number;source:D09ExpeditionVerified}>;
type Host=Readonly<{
 provider?:D09DynamicResourcePort;
 selection:(principal:string,revision:number,epoch:number,lease:D09ThresholdLease)=>Selection|undefined;
 /** Inventory includes all authenticated accepted bodies and relevant durable
  * checkpoints, even disconnected/aged, not just fresh live contacts. */
 bodies?:()=>readonly D09DynamicBody[]|undefined;
 lockedSelection:(r:D09BerthReservation)=>boolean;
 start:(r:D09BerthReservation)=>void;
 finish:(r:D09BerthReservation)=>void;
}>;
export function createD09DynamicBerth(host:Host){
 let current:Readonly<{reservation:D09BerthReservation;tick:number}>|undefined,preparing=false,failed=false;
 const provider=host.provider;
 const clear=(id:string)=>{const bodies=host.bodies?.();return !!bodies&&bodies.filter(b=>b.principal===id).length===1&&
  bodies.every(b=>typeof b.principal==='string'&&!!b.principal&&valid(b)&&Number.isFinite(b.radius)&&b.radius>=.28&&Number.isFinite(b.bodyHeight)&&b.bodyHeight>=1.8&&
   (b.principal===id?d19SweptColumn(b,b,b.radius,b.bodyHeight):!d19SweptColumn(b,b,b.radius,b.bodyHeight)&&!d19SweptDeck(b,b,b.radius,b.bodyHeight)));};
 const ready=(id:string,rev:number,epoch:number,lease:D09ThresholdLease)=>{try{const s=host.selection(id,rev,epoch,lease);return !failed&&!preparing&&!current&&!!provider&&!!s&&s.source.ship==='expedition'&&lease.generation===epoch&&clear(id)&&provider.ready(s.source,lease);}catch{return false;}};
 const matches=(r:D09BerthReservation,p:D19MotionPose,v:D09DynamicResourceView|undefined)=>!!v&&r.id===v.reservationId&&v.tick===p.tick&&r.visualLease===v.visualLease&&r.supportLease===v.supportLease&&equal(v.pose,p);
 const live=(r:D09BerthReservation)=>!failed&&!!current&&equal(r,current.reservation)&&host.lockedSelection(r)&&clear(r.principal);
 function transaction(stage:D09DynamicResourceStage|undefined,r:D09BerthReservation,p:D19MotionPose,guard:()=>boolean,commit:()=>boolean,onCommitted:()=>void){
  if(!stage)return false;
  let committed=false,commitAttempt=false,uncertain=false;
  try{if(!matches(r,p,stage.view())||!guard())return false;commitAttempt=true;if(!commit())return false;committed=true;onCommitted();stage.finalize();return true;}
  catch{failed=true;uncertain=commitAttempt;return false;}
  finally{if(!committed&&!uncertain)try{stage.rollback();}catch{failed=true;}}
 }
 function reserve(record:D09DepartureRecord,lease:D09ThresholdLease,guard:()=>boolean,commit:(r:D09BerthReservation)=>boolean){
  if(!record.physicalBerth||record.domainId!=='weiyang-hub'||record.shipId!==lease.ship||record.selectionDigest!==lease.selectionDigest||!ready(record.principal,record.domainRevision,record.generation,lease)||!guard())return false;
  const s=host.selection(record.principal,record.domainRevision,record.generation,lease);if(!s||!provider)return false;
  const r=Object.freeze({id:randomBytes(18).toString('hex'),principal:record.principal,epoch:s.epoch,domainRevision:s.revision,selectionDigest:record.selectionDigest,visualLease:lease.visualLease,supportLease:lease.supportLease});
  preparing=true;
  try{const p=provider.pose(0);return transaction(provider.prepareStart(r,s.source,lease,p),r,p,()=>host.lockedSelection(r)&&clear(r.principal)&&guard(),()=>commit(r),()=>{current={reservation:r,tick:0};host.start(r);});}catch{failed=true;return false;}finally{preparing=false;}
 }
 function advance(r:D09BerthReservation,prior:D19MotionPose,next:D19MotionPose,commit:()=>boolean){
  if(!provider||preparing||!live(r)||current?.tick!==prior.tick||next.tick!==prior.tick+1||next.tick>D19_END_TICK)return false;
  preparing=true;
  try{if(!equal(prior,provider.pose(prior.tick))||!equal(next,provider.pose(next.tick))||!matches(r,prior,provider.current(r)))return false;
   return transaction(provider.prepareAdvance(r,prior,next),r,next,()=>live(r),commit,()=>{current={reservation:current!.reservation,tick:next.tick};});}catch{failed=true;return false;}finally{preparing=false;}
 }
 function finish(r:D09BerthReservation,end:D19MotionPose,commit:()=>boolean){
  if(!provider||preparing||!live(r)||current?.tick!==D19_END_TICK||end.tick!==D19_END_TICK||end.foldFraction!==0)return false;
  preparing=true;
  try{if(!equal(end,provider.pose(D19_END_TICK))||!matches(r,end,provider.current(r)))return false;
   return transaction(provider.prepareFinish(r,end),r,end,()=>live(r),commit,()=>{host.finish(r);current=undefined;});}catch{failed=true;return false;}finally{preparing=false;}
 }
 return Object.freeze({ready,reserve,advance,finish,locked:()=>!!current||preparing||failed,
  permitsStep(id:string,a:Foot,b:Foot){return !current&&!preparing&&!failed||id!==current?.reservation.principal&&!d19SweptColumn(a,b)&&!d19SweptDeck(a,b);},
  rejoinReservation:()=>current?.reservation});
}
