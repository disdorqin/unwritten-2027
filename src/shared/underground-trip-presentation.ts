/** Presentation only. Neither elapsed time nor this packet authorizes a transfer. */
export type UndergroundTripKind='first-shaft'|'return-shaft'|'lift';
export type UndergroundTripPresentation=Readonly<{kind:UndergroundTripKind;tripId:number;sourceDomain:string;sourceRevision:number;targetDomain:string;elapsedMs:number;travelMs:25000}>;
export const undergroundTripDuration=25000;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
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
