/** Presentation only. Neither elapsed time nor this packet authorizes a transfer. */
export type UndergroundTripKind='first-shaft'|'return-shaft'|'lift';
export type UndergroundTripPresentation=Readonly<{kind:UndergroundTripKind;tripId:number;sourceDomain:string;sourceRevision:number;targetDomain:string;elapsedMs:number;travelMs:25000}>;
export const undergroundTripDuration=25000;
type CabinDomain='west'|'underground/mine';
type CabinRide=Readonly<{id:number;fromDomain:CabinDomain;toDomain:CabinDomain;departedAt:number;travelMs:25000}>;
export type ReturnCabinPresentation=Readonly<{domainId:CabinDomain;domainRevision:number;revision:number;dock:CabinDomain;ride?:CabinRide;elapsedMs:number}>;
const cabinDomain=(d:unknown):d is CabinDomain=>d==='west'||d==='underground/mine';
/** Public cage motion, including empty calls. No rider identity or permission. */
export function parseReturnCabinPresentation(raw:unknown,domain:string,revision:number):ReturnCabinPresentation|undefined{
 if(!cabinDomain(domain)||!obj(raw)||raw.domainId!==domain||raw.domainRevision!==revision||
 !Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(raw.revision)||Number(raw.revision)<0||
 !cabinDomain(raw.dock)||typeof raw.elapsedMs!=='number'||!Number.isFinite(raw.elapsedMs)||raw.elapsedMs<0||raw.elapsedMs>25000)return;
 let ride:CabinRide|undefined;
 if(raw.ride!==undefined){
  const r=raw.ride;
  if(!obj(r)||r.fromDomain!==raw.dock||!cabinDomain(r.toDomain)||r.toDomain===raw.dock||
   !Number.isSafeInteger(r.id)||Number(r.id)<1||!Number.isSafeInteger(r.departedAt)||Number(r.departedAt)<0||r.travelMs!==25000)return;
  ride=Object.freeze({id:Number(r.id),fromDomain:raw.dock,toDomain:r.toDomain,departedAt:Number(r.departedAt),travelMs:25000});
 }else if(raw.elapsedMs!==0)return;
 return Object.freeze({domainId:domain,domainRevision:revision,revision:Number(raw.revision),dock:raw.dock,ride,elapsedMs:raw.elapsedMs});
}
export function sameReturnCabinState(a:ReturnCabinPresentation,b:ReturnCabinPresentation){
 return a.revision===b.revision&&a.dock===b.dock&&a.ride?.id===b.ride?.id&&a.ride?.departedAt===b.ride?.departedAt&&a.ride?.toDomain===b.ride?.toDomain;
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
type FirstShaftRide=Readonly<{id:number;first:true;departedAt:number;travelMs:25000}>;
export type FirstShaftPresentation=Readonly<{domainId:'west';domainRevision:number;revision:number;coverOpen:boolean;ride?:FirstShaftRide;elapsedMs:number}>;
/** Exact original shaft public visual state, not the passenger receipt. */
export function parseFirstShaftPresentation(raw:unknown,domain:string,revision:number):FirstShaftPresentation|undefined{
 if(domain!=='west'||!Number.isSafeInteger(revision)||revision<0||!obj(raw)||!Number.isSafeInteger(raw.revision)||Number(raw.revision)<0||typeof raw.coverOpen!=='boolean')return;
 const r=raw.visualRide;
 let ride:FirstShaftRide|undefined,elapsedMs=0;
 if(r!==undefined){
  if(!raw.coverOpen||!obj(r)||r.first!==true||!Number.isSafeInteger(r.id)||Number(r.id)<1||!Number.isSafeInteger(r.departedAt)||Number(r.departedAt)<0||r.travelMs!==undergroundTripDuration||typeof r.elapsedMs!=='number'||!Number.isFinite(r.elapsedMs)||r.elapsedMs<0||r.elapsedMs>undergroundTripDuration)return;
  ride=Object.freeze({id:Number(r.id),first:true,departedAt:Number(r.departedAt),travelMs:25000});elapsedMs=r.elapsedMs;
 }
 return Object.freeze({domainId:'west',domainRevision:revision,revision:Number(raw.revision),coverOpen:raw.coverOpen,ride,elapsedMs});
}
export function sameFirstShaftState(a:FirstShaftPresentation,b:FirstShaftPresentation){
 return a.revision===b.revision&&a.coverOpen===b.coverOpen&&a.ride?.id===b.ride?.id&&a.ride?.departedAt===b.ride?.departedAt;
}
export function parseUndergroundTripPresentation(raw:unknown,domain:string,revision:number):UndergroundTripPresentation|undefined{
 if(!obj(raw)||raw.sourceDomain!==domain||raw.sourceRevision!==revision||!Number.isSafeInteger(revision)||revision<0||
    !Number.isSafeInteger(raw.tripId)||Number(raw.tripId)<1||raw.travelMs!==undergroundTripDuration||
    typeof raw.elapsedMs!=='number'||!Number.isFinite(raw.elapsedMs)||raw.elapsedMs<0||raw.elapsedMs>undergroundTripDuration||
    typeof raw.targetDomain!=='string')return;
 const pair=[domain,raw.targetDomain].sort().join('|'),kind=raw.kind;
 if(kind==='first-shaft'){if(domain!=='west'||raw.targetDomain!=='underground/mine')return;}
 else if(kind==='return-shaft'){if(pair!=='underground/mine|west')return;}
 else if(kind==='lift'){if(pair!=='underground/mine|underground/mine-2')return;}
 else return;
 return Object.freeze({kind,tripId:Number(raw.tripId),sourceDomain:domain,sourceRevision:revision,targetDomain:raw.targetDomain,elapsedMs:raw.elapsedMs,travelMs:undergroundTripDuration});
}
export function sameUndergroundTrip(a:UndergroundTripPresentation|undefined,b:UndergroundTripPresentation|undefined){
 return !!a&&!!b&&a.kind===b.kind&&a.tripId===b.tripId&&a.sourceDomain===b.sourceDomain&&a.sourceRevision===b.sourceRevision&&a.targetDomain===b.targetDomain;
}
