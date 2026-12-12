import {starportAssemblyParts,type StarportAssemblySite} from '../../../shared/starport-assembly';
import type {AircraftPoint} from '../../../shared/aircraft-flight';
import type {GoalBFlightRuntimeSnapshot} from '../../../shared/goal-b-flight-wire';

/** Client affordance only. Use the mounted engine's actual geometry, not
 * navigation coordinates cloned from a fixture. The existing Presence bridge
 * rechecks freshness and the server owns the irreversible ignition/launch. */
export function starportDepartureOffer(view:GoalBFlightRuntimeSnapshot|undefined,ctx:{
 domain:string;revision:number;foot:AircraftPoint;certifiedGround:boolean;
 sourceMounted:boolean;skyArrivalMounted:boolean;rack:StarportAssemblySite;runwayStart:AircraftPoint;
}):'ignite'|'launch'|undefined{
 if(!view||ctx.domain!=='mountain'||view.domainId!==ctx.domain||ctx.revision!==view.domainRevision||
    !ctx.sourceMounted||!ctx.certifiedGround||view.awaitingSky||view.flight?.flight&&view.flight.flight.phase!=='landed')return;
 const a=view.assembly;if(!a||!starportAssemblyParts.every(p=>a.installed.includes(p)))return;
 const p=ctx.foot,dist=(q:AircraftPoint)=>Math.hypot(p.east-q.east,p.north-q.north,p.height-q.height);
 if(!a.ignited){
  if(ctx.rack.reach!==undefined&&dist(ctx.rack.ignitionPoint)<=ctx.rack.reach&&ctx.rack.approachable?.(p,ctx.rack.ignitionPoint))return 'ignite';
 }else if(view.launchReady&&ctx.skyArrivalMounted&&dist(ctx.runwayStart)<=1)return 'launch';
}

// The return edge is computed by the mounted sky host, not a map marker.
export function skyWingDepartureOffer(view:import('../../../shared/goal-b-sky-wing-wire').SkyWingPacket|undefined,
 revision:number,p:AircraftPoint){
 if(!view?.launchReady||view.domainId!=='sky'||view.domainRevision!==revision||view.record.domainRevision!==revision)return false;
 const a=view.departure;
 return Math.hypot(p.east-a.east,p.north-a.north,p.height-a.height)<=.35;
}
