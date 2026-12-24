type Foot=Readonly<{east:number;north:number;height:number}>;
type Identity=Readonly<{rideId:string;line:number;cabin:number}>;
type RideState={ride?:Identity&{domain:string;domainRevision:number}|null;recovery:boolean};
/** Presentation focus only. A fresh board has no matching mounted ride;
 * a pending exit can keep its already accepted views until it is committed.
 * No permission or movement is derived from an observer scene. */
export function originalRiderScenicFoot(domain:string,revision:number,state:RideState,
 car:(Identity&Foot)|undefined,tour?:{eye:Foot}):Foot|undefined{
 const r=state.ride;
 const foot=r&&!state.recovery&&r.domain===domain&&r.domainRevision===revision&&
  car?.rideId===r.rideId&&car.line===r.line&&car.cabin===r.cabin?car:domain==='town'&&tour?tour.eye:undefined;
 return foot&&[foot.east,foot.north,foot.height].every(Number.isFinite)?foot:undefined;
}
