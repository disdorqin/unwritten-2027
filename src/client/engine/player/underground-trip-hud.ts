import {createUndergroundLiftCinematic} from '../../../../tools/voxel-tavern/town-blockout/underground-lift-cinematic';
import {sameUndergroundTrip,type UndergroundTripPresentation} from '../../../shared/underground-trip-presentation';
import type {ProtectedArrival} from '../network/legacy-transport-bridge';
/** Reuse the original descent phase sampler, but never its landing request owner.
 * A progress estimate is cosmetic; only the existing verified arrival enables E.
 * The player/scene/physics position is untouched until the actual target lease commits. */
export function createUndergroundTripHud(){
 let active:UndergroundTripPresentation|undefined;
 let cinematic:ReturnType<typeof createUndergroundLiftCinematic>|undefined;
 return {sample(trip:UndergroundTripPresentation|undefined,arrival:ProtectedArrival|undefined,canConfirm:boolean){
  if(!trip){active=undefined;cinematic=undefined;return;}
  if(!sameUndergroundTrip(active,trip)){
   active=trip;cinematic=createUndergroundLiftCinematic();
   cinematic.start({id:trip.tripId,first:trip.kind==='first-shaft',departedAt:0,travelMs:trip.travelMs},trip.elapsedMs);
  }
  const frame=cinematic?.sample(trip.elapsedMs);
  const ready=!!arrival&&arrival.receipt?.kind===trip.kind&&arrival.receipt.tripId===trip.tripId&&arrival.sourceDomain===trip.sourceDomain&&
   arrival.sourceRevision===trip.sourceRevision&&arrival.targetDomain===trip.targetDomain;
  const label=trip.kind==='first-shaft'?'首次下井':trip.kind==='return-shaft'?'返程井':'层间升降笼';
  const phase=ready?(canConfirm?'抵达回执已受理 · 按 E 确认':'抵达回执已受理 · 等待目标支撑'):
   trip.elapsedMs>=trip.travelMs?'等待服务端抵达回执':
   trip.kind==='first-shaft'&&frame?.phase==='blackout'?'即将抵达 · 等待服务端确认':
   trip.kind==='first-shaft'&&frame?.phase==='sway'?'升降笼晃动中':
   trip.kind==='first-shaft'&&(frame?.phase==='flash'||frame?.phase==='screech')?'下井途中':
   '运输中';
  return {label,phase,percent:Math.floor(100*trip.elapsedMs/trip.travelMs),ready,canConfirm:ready&&canConfirm};
 }};
}
