import type {createNightBFrontService} from './town-night-b-summit-front-service';
import type {createNightBLine2Service} from './town-night-b-summit-line2-service';
import type {createTownD2R30Ropeway} from './town-d2-r30-ropeway';
import type {mountRidgeCableFacilities} from './town-d-r30-cable-facilities';
type Foot={east:number;north:number;height:number};
type Cabin=0|1;
type Front=ReturnType<typeof createNightBFrontService>;
type Upper=ReturnType<typeof createNightBLine2Service>;
export type CableRideFrame=Readonly<{line:1|2;cabin:Cabin;feet:Foot;whiteout:boolean;station:string|null;synchronized:boolean;phase?:'station'|'departure'|'enter-cloud'|'whiteout'|'arrival';elapsedMs?:number;direction?:'up'|'down'}>;
type Ride={line:1|2;cabin:Cabin};
type Input={
 front?:Front;frontFacilities?:ReturnType<typeof mountRidgeCableFacilities>;
 upper?:Upper;upperRopeway?:ReturnType<typeof createTownD2R30Ropeway>;
 /** Actual D2 assembly world origin; never infer it from player position. */
 upperOrigin:Readonly<{east:number;north:number}>;
 /** Active room / scene and actual ground transfer must agree. */
 domain:()=> 'town'|'summit'|undefined;
 /** Host obtains the final supported landing, including external collisions. */
 acceptLanding:(line:1|2,feet:Foot,station:string)=>boolean;
};
/** One ride per local player, no second timetable or position integration.
 * Input adapters supply the authoritative epochs; all world poses derive from
 * the same actual rendered car. The public owner controls movement locking,
 * avatar publication and domain transfers. */
export function createNightBCableRideHost(input:Input){
 let ride:Ride|undefined,last:CableRideFrame|undefined;
 const local=(p:Foot)=>({...p,east:p.east-input.upperOrigin.east,north:p.north-input.upperOrigin.north});
 const world=(p:Foot)=>({...p,east:p.east+input.upperOrigin.east,north:p.north+input.upperOrigin.north});
 const finite=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
 // A parked facility has immutable static car colliders: the caller MUST
 // supply a certified open variant, not move the closed production model.
 const frontGroups=input.frontFacilities&&[-1,1].map(side=>input.frontFacilities!.group.getObjectByName('d-r30-cable-cabin-'+side));
 const upperBound=!!input.upper?.physical&&!!input.upperRopeway&&input.upper.ropeway===input.upperRopeway;
 const frontBound=!!input.front?.physical&&input.front.survey===input.frontFacilities?.survey&&!!frontGroups?.every(g=>g?.parent===input.frontFacilities!.group&&!g.getObjectByName('ridge-cable-parked-car-batch'));
 function updateVisuals(skipUpper=false){
  if(frontBound&&input.front)input.frontFacilities!.presentOperational(input.front.present());
  if(!skipUpper&&upperBound)input.upper!.present();
 }
 function pose():CableRideFrame|undefined{
  if(!ride)return;
  if(input.domain()!==(ride.line===1?'town':'summit'))return last&&{...last,feet:{...last.feet},synchronized:false};
  const p=ride.line===1?input.front?.ridePose({cabin:ride.cabin}):input.upper?.ridePose({cabinIndex:ride.cabin});
  if(p)last={line:ride.line,cabin:ride.cabin,feet:ride.line===1?{...p.feet}:world(p.feet),whiteout:'whiteout'in p&&p.whiteout,station:p.station,synchronized:true,direction:p.direction,...('phase'in p?{phase:p.phase,elapsedMs:p.elapsedMs}:{})};
  // During a network gap, keep the last valid location and lock walking.
  // No local wall-clock extrapolation and no teleport to a station.
  return last&&{...last,feet:{...last.feet},synchronized:!!p};
 }
 function boardCandidate(feet:Foot,line:1|2,cabin:Cabin){
  if(ride||!finite(feet)||(cabin!==0&&cabin!==1))return false;
  if(line===1)return input.domain()==='town'&&frontBound&&!!input.front?.board(feet,cabin);
  return input.domain()==='summit'&&upperBound&&!!input.upper?.board(local(feet),cabin);
 }
 function board(feet:Foot,line:1|2,cabin:Cabin){
  if(!boardCandidate(feet,line,cabin))return false;
  ride={line,cabin};last=undefined;const p=pose();if(!p?.synchronized){ride=undefined;last=undefined;return false;}return true;
 }
 /** Rebuild only the local passenger lock from a server-issued ride snapshot.
  * This deliberately skips boardCandidate: a resumed rider may be mid-span,
  * while the car is not at a platform. The server has already authorized the
  * passenger; the actual scene/domain and production cabin must still resolve
  * synchronously or the snapshot is rejected and walking remains unlocked. */
 function restore(line:1|2,cabin:Cabin){
  if(ride||(cabin!==0&&cabin!==1)||input.domain()!==(line===1?'town':'summit')||
     (line===1?!frontBound:!upperBound))return false;
  ride={line,cabin};last=undefined;
  const frame=pose();
  if(!frame?.synchronized){ride=undefined;last=undefined;return false;}
  return true;
 }
 function clearRide(){ride=undefined;last=undefined;}
 function exitCandidate(){
  if(!ride)return;const p=pose();if(!p?.synchronized||!p.station)return;
  const candidate=ride.line===1?input.front?.exit({cabin:ride.cabin}):input.upper?.exit({cabinIndex:ride.cabin});
  if(!candidate)return;const foot=ride.line===1?candidate:world(candidate);
  if(!finite(foot)||!input.acceptLanding(ride.line,foot,p.station))return;
  return foot;
 }
 function exit(){const foot=exitCandidate();if(!foot)return;ride=undefined;last=undefined;return foot;}
 return {updateVisuals,pose,boardCandidate,board,restore,clearRide,exitCandidate,exit,riding:()=>!!ride,frontBound,upperBound};
}
