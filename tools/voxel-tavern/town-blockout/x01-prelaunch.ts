/** Original D19 fixed-tick berth path. This is a geometry/staging contract,
 * not a live motion grant. A mounted owner must supply an exclusive dynamic
 * ship reservation and atomically move the actual ship V/S for each step. */
import {createHash} from 'node:crypto';
import {createRampMotion,expeditionFoldPose,foldOperationPose,type RampMotion} from '../../asset-pipeline/import-source/sky-space-core/ramp-motion.ts';
import {newFlight,DT} from '../../asset-pipeline/import-source/sky-space-core/flight.ts';
import {SYSTEM} from '../../asset-pipeline/import-source/sky-space-core/system.ts';
import {reframe,Vec} from '../../asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {loadX01StaticHull} from '../../asset-pipeline/import-source/sky-space-core/x01-static-hull.ts';
import type {X01MountedThresholdLease,X01DepartureRecord} from './x01-space-mission-host.ts';
import {X01_BERTH_LIFT_TICKS,X01_BERTH_UNFOLD_TICKS,X01_BERTH_HANDOFF_TICK} from '../../../src/shared/world-v4/space/x01-prelaunch-wire.ts';
export {X01_BERTH_LIFT_TICKS,X01_BERTH_UNFOLD_TICKS,X01_BERTH_HANDOFF_TICK};
const SOURCE='assets-source/world-v4/review-d6-pre/';
type Hull=ReturnType<typeof loadX01StaticHull>;
function pin(read:(p:string)=>Uint8Array,path:string,sha:string){
 const raw=Buffer.from(read(SOURCE+path+'.json')),normalized=Buffer.from(raw.toString('utf8').replaceAll('\r\n','\n'));
 if(createHash('sha256').update(normalized).digest('hex')!==sha)throw Error('X01 berth source mismatch '+path);
 return JSON.parse(normalized.toString('utf8'));
}
export function originalX01Prelaunch(hull:Hull,read:(p:string)=>Uint8Array){
 const rampRows=pin(read,'d19-ramp-motion-survey','d9ccfc5d6a4c57b5a62b5bee729f56770c4ba703efbdbe53c1f0b8f58fc39eb3').rows as RampMotion[];
 const sweep=pin(read,'d19-expedition-berth-survey','06d5c14cd0b88c0618b7f71b2fa81d8e9c3440c5f1d614180e01ff856c1ebbc2').variant.foldSweep;
 const ramp=createRampMotion(rampRows.find(r=>r.site==='candidate-x01'&&r.role==='expedition')!);
 if(sweep.certified!==true||sweep.requiresFreeAir!==true||sweep.unexpectedCount!==0||sweep.degrees!==30||sweep.intervals!==30)throw Error('X01 original fold envelope mismatch');
 const pose=(tick:number)=>{
  if(!Number.isSafeInteger(tick)||tick<0||tick>X01_BERTH_HANDOFF_TICK)throw Error('unsafe X01 stage tick');
  const lift=Math.min(tick,X01_BERTH_LIFT_TICKS),body=hull.station.pose('depart',0,lift,X01_BERTH_LIFT_TICKS);
  const fold=tick<X01_BERTH_LIFT_TICKS?expeditionFoldPose(ramp,[64,64,25.82],1):foldOperationPose(ramp,[64,64,25.82],{tick,startTick:X01_BERTH_LIFT_TICKS,durationTicks:X01_BERTH_UNFOLD_TICKS,direction:'unfold',freeAir:true,hatchClosed:true,gearStowed:true,rampCompressed:true,occupantsClear:true});
  // The fold transform remains at its original folded fraction during lift;
  // its motion is permitted only after the exact free-air top.
  if(tick>=X01_BERTH_LIFT_TICKS&&!hull.station.exactEndpoint(body,'top'))throw Error('not at original clear air datum');
  return Object.freeze({tick,stage:tick<X01_BERTH_LIFT_TICKS?'berth-lift' as const:tick<X01_BERTH_HANDOFF_TICK?'free-air-unfold' as const:'handoff' as const,body,foldFraction:fold.fraction,foldTransform:fold.transform,heightDelta:body.position.y-hull.station.base.y});
 };
 const complete=(tick:number)=>{
  if(tick!==X01_BERTH_HANDOFF_TICK)throw Error('X01 berth handoff before actual terminal tick');
  const p=pose(tick);if(p.foldFraction!==0||!hull.station.exactEndpoint(p.body,'top')||Vec.length(p.body.velocity)!==0)throw Error('X01 handoff unsafe');
  const f=newFlight('expedition',tick);
  return {...f,phase:'flight' as const,body:reframe(hull.graph,p.body,SYSTEM,tick*DT)};
 };
 return {pose,complete};
}
export type X01PrelaunchPose=ReturnType<ReturnType<typeof originalX01Prelaunch>['pose']>;
export type X01DynamicBerthReservation=Readonly<{id:string;principal:string;epoch:number;domainRevision:number;selectionDigest:string;visualLease:string;supportLease:string}>;
/** This port must be owned by the actual D09 moving ship and collision host.
 * It is intentionally separate from static berth V/S. Every successful call
 * must mean the real ship and support moved to the exact original next pose,
 * with closed hatch, sole seated occupant, stowed gear, compressed ramp and
 * whole swept column clearance. No browser boolean or local file pin suffices.
 * A prepared transaction commits the durable tick through the callback and
 * either finalizes both providers or rolls the stage back. */
export interface X01DynamicBerthPort {
 ready(principal:string,domainRevision:number,epoch:number,lease:X01MountedThresholdLease):boolean;
 reserve(record:X01DepartureRecord,lease:X01MountedThresholdLease,guard:()=>boolean,commit:(reservation:X01DynamicBerthReservation)=>boolean):boolean;
 advance(reservation:X01DynamicBerthReservation,prior:X01PrelaunchPose,next:X01PrelaunchPose,commit:()=>boolean):boolean;
 finish(reservation:X01DynamicBerthReservation,end:X01PrelaunchPose,commit:()=>boolean):boolean;
}
