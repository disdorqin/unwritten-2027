import type {UndergroundContext,UndergroundProtectedArrival} from './underground-interlayer-transport.js';
import {parseUndergroundTripPresentation,parseReturnCabinPresentation,undergroundTripDuration,type UndergroundTripKind,type UndergroundTripPresentation} from '../shared/underground-trip-presentation.js';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Same durable cabin snapshot for every authenticated observer, not just the rider. */
export function projectReturnCabin(c:UndergroundContext,state:Readonly<Record<string,unknown>>){
 const s=state.returnShaft;
 if(!obj(s)||!Number.isFinite(c.now))return;
 const ride=s.ride;
 if(ride!==undefined&&(!obj(ride)||typeof ride.departedAt!=='number'||!Number.isSafeInteger(ride.departedAt)||ride.departedAt>c.now))return;
 return parseReturnCabinPresentation({domainId:c.domainId,domainRevision:c.domainRevision,revision:s.revision,dock:s.dock,ride,
  elapsedMs:obj(ride)?Math.min(undergroundTripDuration,c.now-Number(ride.departedAt)):0},c.domainId,c.domainRevision);
}
/** Derive a read-only trip from the existing durable owner's private snapshot.
 * Empty calls, competing owners, and malformed/foreign receipts cannot animate a passenger.
 * No storage, clock, action handler, or transfer permission is introduced here. */
export function projectUndergroundTrip(c:UndergroundContext,state:Readonly<Record<string,unknown>>,locked:boolean,arrival:UndergroundProtectedArrival|null):UndergroundTripPresentation|undefined{
 if(!locked||!Number.isFinite(c.now))return;
 const rows:UndergroundTripPresentation[]=[];
 const first=obj(state.firstShaft)?state.firstShaft.receipt:undefined;
 const ret=obj(state.returnShaft)&&state.returnShaft.ownRide===true?state.returnShaft.ride:undefined;
 const lift=obj(state.lift)?state.lift.receipt:undefined;
 const candidates:[UndergroundTripKind,unknown][]=[['first-shaft',first],['return-shaft',ret],['lift',lift]];
 for(const [kind,r] of candidates){
  if(r===undefined)continue;
  if(!obj(r)||r.fromDomain!==c.domainId||typeof r.departedAt!=='number'||!Number.isSafeInteger(r.departedAt)||r.departedAt<0||r.departedAt>c.now||
    r.travelMs!==undergroundTripDuration||(kind!=='return-shaft'&&r.riderId!==c.principalId)||(kind==='lift'&&r.linkId!=='mine1-mine2-lift'))return;
  const parsed=parseUndergroundTripPresentation({kind,tripId:r.id,sourceDomain:c.domainId,sourceRevision:c.domainRevision,targetDomain:r.toDomain,
    elapsedMs:Math.min(undergroundTripDuration,c.now-r.departedAt),travelMs:r.travelMs},c.domainId,c.domainRevision);
  if(!parsed)return;rows.push(parsed);
 }
 if(rows.length!==1)return;
 const p=rows[0]!;
 if(arrival&&(arrival.kind!==p.kind||arrival.tripId!==p.tripId||arrival.targetDomain!==p.targetDomain||p.elapsedMs!==p.travelMs))return;
 return p;
}
