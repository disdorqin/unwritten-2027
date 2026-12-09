import {existsSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {MountedUndergroundRuntime,UndergroundContext,UndergroundProtectedArrival} from './underground-interlayer-transport.js';
import type {TransferPose,WorldTransferPolicy} from './world-domain-transfer-router.js';

export type ReturnDomain='west'|'underground/mine';
export type ReturnPoint=Readonly<{east:number;north:number;height:number}>;
export type ReturnRide=Readonly<{id:number;fromDomain:ReturnDomain;toDomain:ReturnDomain;departedAt:number;travelMs:25000;riderId?:string}>;
type Trip=ReturnRide&Readonly<{rider?:{principal:string;revision:number;foot:TransferPose}}>;
type Row=Readonly<{version:1;revision:number;lastId:number;dock:ReturnDomain;trip?:Trip}>;
export type ReturnStore=Readonly<{load():Row|undefined;save(r:Row):void}>;
export type ReturnSnapshot=Readonly<{revision:number;dock:ReturnDomain;eligible:boolean;boardReady:boolean;callReady:boolean;ride?:ReturnRide;ownRide:boolean}>;
const domain=(d:unknown):d is ReturnDomain=>d==='west'||d==='underground/mine';
const other=(d:ReturnDomain):ReturnDomain=>d==='west'?'underground/mine':'west';
const principal=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const integer=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
const finite=(p:TransferPose)=>!!p&&[p.east,p.north,p.height,p.yaw].every(Number.isFinite);
const distance=(a:ReturnPoint,b:ReturnPoint)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
function valid(r:Row){return !!r&&r.version===1&&integer(r.revision)&&integer(r.lastId)&&domain(r.dock)&&(!r.trip||r.trip.id===r.lastId&&r.trip.id>0&&r.trip.fromDomain===r.dock&&r.trip.toDomain===other(r.dock)&&integer(r.trip.departedAt)&&r.trip.travelMs===25000&&(!r.trip.rider||principal(r.trip.rider.principal)&&integer(r.trip.rider.revision)&&finite(r.trip.rider.foot)));}
export function createReturnShaftFileStore(dir:string):ReturnStore{
 const file=join(dir,'return-shaft-v1.json');
 return {load(){if(!existsSync(file))return;const r=JSON.parse(readFileSync(file,'utf8')) as Row;if(!valid(r))throw Error('Invalid return shaft state');return r;},
 save(r){if(!valid(r))throw Error('Invalid return shaft write');const tmp=file+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,JSON.stringify(r),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);}catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}}};
}
/** One real cage for the entire town. Empty calls and rides use the same clock
 * and cabin; each authenticated guest must have completed their own first fall.
 * Source checkpoint remains fixed until the existing sole router commits exit. */
export function createReturnShaftTransport(o:{
 store:ReturnStore;now:()=>number;checkpoint:(id:string)=>GuestCheckpoint|undefined;eligible:(id:string)=>boolean;
 departure:(c:UndergroundContext)=>boolean;landing:(d:ReturnDomain,yaw:number)=>TransferPose|undefined;
 blocksSurface:(a:ReturnPoint,b:ReturnPoint)=>boolean;
}){
 let row=o.store.load()??{version:1,revision:0,lastId:0,dock:'underground/mine'} as Row;
 if(!valid(row))throw Error('Invalid return shaft recovered row');
 const save=(r:Row)=>{o.store.save(r);row=r;};
 function reconcile(){
  const t=row.trip;if(!t||o.now()<t.departedAt+t.travelMs)return;
  const r=t.rider,c=r&&o.checkpoint(r.principal);
  if(!r||!c||c.revision>r.revision)save({version:1,revision:row.revision+1,lastId:row.lastId,dock:t.toDomain});
 }
 function owned(c:UndergroundContext){const t=row.trip;return t?.rider?.principal===c.principalId&&t.rider.revision===c.domainRevision&&t.fromDomain===c.domainId?t:undefined;}
 function read():ReturnRide|undefined{reconcile();const t=row.trip;return t&&{id:t.id,fromDomain:t.fromDomain,toDomain:t.toDomain,departedAt:t.departedAt,travelMs:t.travelMs};}
 function action(c:UndergroundContext,value:unknown){
  if(!domain(c.domainId)||!principal(c.principalId)||!finite(c.foot)||!value||typeof value!=='object'||!o.eligible(c.principalId))return false;
  const v=value as Record<string,unknown>;
  if(Object.keys(v).some(k=>!['action','operation','expectedRevision'].includes(k))||v.action!=='return-shaft'||v.operation!=='depart'||!integer(v.expectedRevision))return false;
  reconcile();if(row.trip||v.expectedRevision!==row.revision||!o.departure(c)||!o.landing(other(c.domainId),c.foot.yaw))return false;
  const id=row.lastId+1,from=row.dock,to=other(from),rider=from===c.domainId?{principal:c.principalId,revision:c.domainRevision,foot:{...c.foot}}:undefined;
  save({...row,revision:row.revision+1,lastId:id,trip:{id,fromDomain:from,toDomain:to,departedAt:o.now(),travelMs:25000,...(rider?{rider}:{})}});return true;
 }
 function snapshot(c:UndergroundContext):ReturnSnapshot|undefined{
  if(!domain(c.domainId))return;const ride=read(),eligible=o.eligible(c.principalId),at=eligible&&o.departure(c);
  return {revision:row.revision,dock:row.dock,eligible,boardReady:!!at&&!ride&&row.dock===c.domainId,callReady:!!at&&!ride&&row.dock!==c.domainId,ride,ownRide:!!owned(c)};
 }
 function arrival(c:UndergroundContext):UndergroundProtectedArrival|undefined{
  const t=owned(c);
  if(!t?.rider||o.now()<t.departedAt+t.travelMs||distance(t.rider.foot,c.foot)>.025||!o.eligible(c.principalId)||!o.departure(c))return;
  const foot=o.landing(t.toDomain,c.foot.yaw);
  if(foot&&finite(foot))return {kind:'return-shaft',tripId:t.id,targetDomain:t.toDomain,foot};
 }
 const runtime:MountedUndergroundRuntime={
  protectedArrival:arrival,
  protectedDepartures(c){
   if(!domain(c.domainId)||!principal(c.principalId)||!finite(c.foot))return [];
   const s=snapshot(c);
   if(!s||(!s.boardReady&&!s.callReady)||row.lastId===Number.MAX_SAFE_INTEGER)return [];
   const targetDomain=other(c.domainId),foot=o.landing(targetDomain,c.foot.yaw);
   return foot&&finite(foot)?[{kind:'return-shaft',mode:s.boardReady?'board':'call',targetDomain,foot,expectedRevision:s.revision}]:[];
  },
  action,tick:reconcile,snapshot(c){const s=snapshot(c);return s?{returnShaft:s}:{};},
  blocksMotion:c=>!!owned(c),allowsTransfer(c,t){const r=owned(c);return !r||t===r.toDomain&&o.now()>=r.departedAt+r.travelMs;},
  blocksStep:(_id,d,a,b)=>d==='west'&&o.blocksSurface(a,b)
 };
 const transfer:WorldTransferPolicy={accepts:(s,t)=>domain(s)&&domain(t)&&s!==t,resolve(r,id){
  const c={principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now:o.now()};
  const t=owned(c);
  if(r.principalId!==id||!t||!t.rider||t.toDomain!==r.targetDomain||o.now()<t.departedAt+t.travelMs||distance(t.rider.foot,c.foot)>.025||!o.eligible(id)||!o.departure(c))return {kind:'rejected',reason:'return-shaft-not-arrived'};
  const arrived=arrival(c);return arrived?{kind:'accepted',targetDomain:arrived.targetDomain,landing:arrived.foot}:{kind:'rejected',reason:'return-shaft-unsafe-landing'};
 }};
 return {runtime,transfer,read,snapshot,dock:()=>{reconcile();return row.dock;}};
}
