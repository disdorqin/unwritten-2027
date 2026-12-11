import {existsSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {UndergroundDepartureOffer} from '../shared/underground-protected-wire.js';
import type {TransferPose,WorldTransferPolicy} from './world-domain-transfer-router.js';

export const interlayerUpper='underground/mine',interlayerLower='underground/mine-2';
const travelMs=25000;
export type InterlayerReceipt=Readonly<{id:number;linkId:'mine1-mine2-lift';riderId:string;fromDomain:string;toDomain:string;departedAt:number;travelMs:number}>;
export type UndergroundContext=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:TransferPose;now:number}>;
type Trip=Readonly<{id:number;fromDomain:string;toDomain:string;departedAt:number;travelMs:number;rider?:Readonly<{principalId:string;revision:number;foot:TransferPose}>}>;
type Row=Readonly<{version:1;lastId:number;dock:string;trip?:Trip}>;
export type InterlayerStore=Readonly<{load():Row|undefined;save(row:Row):void}>;
export type UndergroundProtectedArrival=Readonly<{kind:'first-shaft'|'return-shaft'|'lift'|'ferry';tripId:number;targetDomain:string;foot:TransferPose}>;
export type UndergroundProtectedDeparture=Readonly<{kind:'first-shaft'|'return-shaft'|'lift';mode:'board'|'call';targetDomain:string;foot:TransferPose;expectedRevision?:number}>;
export type MountedUndergroundRuntime=Readonly<{
 action(context:UndergroundContext,intent:unknown,sequence?:number,preparedDeparture?:UndergroundDepartureOffer):boolean|Promise<boolean>;
 tick?():void;
 /** Certified contact batch; the separate session set includes authenticated
  * guests who temporarily lack geometry-certified contact. */
 observe?(contexts:readonly UndergroundContext[],connectedPrincipals?:ReadonlySet<string>):void;
 /** The authenticated transport closed, even if the last peer left. */
 disconnect?(principalId:string):void;
 /** Only a persisted survival spawn ticket may return a recovery foot. */
 recoveryLanding?(context:UndergroundContext,target:string):TransferPose|undefined;
 transportLanding?(context:UndergroundContext,target:string):TransferPose|undefined;
 /** Prediction only; the sole transfer router still commits membership. */
 protectedArrival?(context:UndergroundContext):UndergroundProtectedArrival|undefined;
 protectedDepartures?(context:UndergroundContext):readonly UndergroundProtectedDeparture[];
 snapshot(context:UndergroundContext):Readonly<Record<string,unknown>>;
 blocksMotion(context:UndergroundContext):boolean;
 allowsTransfer(context:UndergroundContext,target:string):boolean;
 /** Optional server-side continuation of the registered mounted geometry sweep. */
 blocksStep?(principalId:string,domainId:string,from:TransferPose,to:TransferPose):boolean;
}>;
const layer=(d:unknown):d is string=>d===interlayerUpper||d===interlayerLower;
const finite=(p:TransferPose)=>!!p&&[p.east,p.north,p.height,p.yaw].every(Number.isFinite);
const dist=(a:TransferPose,b:TransferPose)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const principal=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const valid=(r:Row)=>!!r&&r.version===1&&Number.isSafeInteger(r.lastId)&&r.lastId>=0&&layer(r.dock)&&(!r.trip||
 (r.trip.id===r.lastId&&r.trip.id>0&&r.trip.fromDomain===r.dock&&layer(r.trip.toDomain)&&r.trip.toDomain!==r.dock&&
  Number.isSafeInteger(r.trip.departedAt)&&r.trip.departedAt>=0&&r.trip.travelMs===travelMs&&
  (!r.trip.rider||principal(r.trip.rider.principalId)&&Number.isSafeInteger(r.trip.rider.revision)&&r.trip.rider.revision>=0&&finite(r.trip.rider.foot))));
/** Owned exclusively under the anonymous guest ledger's existing process lock. */
export function createInterlayerFileStore(dir:string):InterlayerStore{
 const file=join(dir,'interlayer-lift-v1.json');
 return {load(){if(!existsSync(file))return;const r=JSON.parse(readFileSync(file,'utf8')) as Row;if(!valid(r))throw Error('Invalid interlayer state');return r;},
  save(row){if(!valid(row))throw Error('Invalid interlayer write');const tmp=file+'.'+randomUUID()+'.tmp';
   try{writeFileSync(tmp,JSON.stringify(row),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);}
   catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}
  }};
}
/** Single cabin; durable trip allocation precedes receipt publication.
 * The guest ledger is the sole domain commit. Reconcile against its durable
 * revision instead of writing a second independent landing transaction. */
export function createInterlayerTransport(o:Readonly<{
 store:InterlayerStore;now:()=>number;
 checkpoint:(id:string)=>GuestCheckpoint|undefined;
 certify:(context:UndergroundContext)=>boolean;
 departure:(context:UndergroundContext,target:string)=>TransferPose|undefined;
}>){
 let row=o.store.load()??{version:1,lastId:0,dock:interlayerUpper} as Row;
 if(!valid(row))throw Error('Invalid recovered interlayer state');
 function save(next:Row){o.store.save(next);row=next;}
 function reconcile(){
  const t=row.trip;if(!t||o.now()<t.departedAt+t.travelMs)return;
  const r=t.rider,c=r&&o.checkpoint(r.principalId);
  // Empty call, expired/revoked identity, or the already committed receiving
  // checkpoint. A still-live passenger at the source keeps their receipt.
  if(!r||!c||c.revision>r.revision)save({version:1,lastId:row.lastId,dock:t.toDomain});
 }
 function trip(){reconcile();return row.trip;}
 function ride():InterlayerReceipt|undefined{
  const t=trip();return t&&{id:t.id,linkId:'mine1-mine2-lift',riderId:t.rider?.principalId??'empty',fromDomain:t.fromDomain,toDomain:t.toDomain,departedAt:t.departedAt,travelMs:t.travelMs};
 }
 function owned(c:UndergroundContext){
  const t=trip();return t?.rider?.principalId===c.principalId&&t.rider.revision===c.domainRevision&&t.fromDomain===c.domainId?t:undefined;
 }
 function action(c:UndergroundContext,value:unknown){
  if(!principal(c.principalId)||!layer(c.domainId)||!finite(c.foot)||!value||typeof value!=='object')return false;
  const v=value as Record<string,unknown>;
  if(v.action!=='lift'||(v.operation!=='depart'&&v.operation!=='arrive')||!layer(v.targetDomain)||v.targetDomain===c.domainId)return false;
  const active=trip();
  if(active){
   const mine=owned(c);
   return !!mine&&mine.toDomain===v.targetDomain&&(v.operation==='depart'||v.tripId===mine.id&&o.now()>=mine.departedAt+mine.travelMs);
  }
  if(v.operation!=='depart'||!o.certify(c)||!o.departure(c,v.targetDomain))return false;
  if(row.lastId===Number.MAX_SAFE_INTEGER)return false;
  const id=row.lastId+1;
  // Calling an empty cage is a physical 25s journey, not a second cabin.
  const t:Trip=row.dock===c.domainId?
   {id,fromDomain:c.domainId,toDomain:v.targetDomain,departedAt:o.now(),travelMs,rider:{principalId:c.principalId,revision:c.domainRevision,foot:{...c.foot}}}:
   {id,fromDomain:row.dock,toDomain:c.domainId,departedAt:o.now(),travelMs};
  save({...row,lastId:id,trip:t});return true;
 }
 function arrival(c:UndergroundContext):UndergroundProtectedArrival|undefined{
  const t=owned(c);
  if(!t?.rider||o.now()<t.departedAt+t.travelMs||dist(t.rider.foot,c.foot)>.025)return;
  const foot=o.departure(c,t.toDomain);
  if(foot&&finite(foot))return {kind:'lift',tripId:t.id,targetDomain:t.toDomain,foot};
 }
 const runtime:MountedUndergroundRuntime={
  protectedArrival:arrival,
  protectedDepartures(c){
   if(!principal(c.principalId)||!layer(c.domainId)||!finite(c.foot)||trip()||!o.certify(c)||row.lastId===Number.MAX_SAFE_INTEGER)return [];
   const targetDomain=c.domainId===interlayerUpper?interlayerLower:interlayerUpper;
   const foot=o.departure(c,targetDomain);
   return foot&&finite(foot)?[{kind:'lift',mode:row.dock===c.domainId?'board':'call',targetDomain,foot}]:[];
  },
  action,
  snapshot(c){
   const t=owned(c),r=ride();
   return {held:null,lift:{lowerOpeningCertified:layer(c.domainId)&&o.certify(c),...(t&&r?{receipt:r}:{})}};
  },
  blocksMotion:c=>!!owned(c),
  allowsTransfer(c,target){const t=owned(c);return !t||target===t.toDomain&&o.now()>=t.departedAt+t.travelMs;}
 };
 const transfer:WorldTransferPolicy={
  accepts:(s,t)=>layer(s)&&layer(t)&&s!==t,
  resolve(r,id){
   if(r.principalId!==id)return {kind:'rejected',reason:'locked'};
   const c:UndergroundContext={principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now:o.now()};
   const t=owned(c);
   if(!t||!t.rider||t.toDomain!==r.targetDomain||o.now()<t.departedAt+t.travelMs||dist(t.rider.foot,c.foot)>.025)
    return {kind:'rejected',reason:'lift-not-arrived'};
   const arrived=arrival(c);
   if(!arrived)return {kind:'rejected',reason:'unsafe-landing'};
   return {kind:'accepted',targetDomain:arrived.targetDomain,landing:arrived.foot};
  }
 };
 return {runtime,transfer,ride};
}
