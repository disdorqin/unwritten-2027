import {EYE_HEIGHT,LOOK_SENSITIVITY,type WalkInput,type WalkPose} from './walk-sim';
type Passenger=Readonly<{rideId:string;eye:Readonly<Pick<WalkPose,'east'|'north'|'height'|'yaw'>>}>;
/** Local presentation only. No mutation of Presence ownership or walking. */
export function createOriginalTourPassengerLook(){
 let id:string|undefined,yaw=0,pitch=0;
 return (view:Passenger|undefined,look?:Pick<WalkInput,'lookDx'|'lookDy'>,drawnEye?:Passenger['eye']):WalkPose|undefined=>{
  if(view?.rideId!==id){id=view?.rideId;yaw=0;pitch=0;}
  if(!view)return;
  if(look&&Number.isFinite(look.lookDx)&&Number.isFinite(look.lookDy)){
   yaw=(yaw-look.lookDx*LOOK_SENSITIVITY)%(2*Math.PI);
   pitch=Math.max(-1.42,Math.min(1.42,pitch+look.lookDy*LOOK_SENSITIVITY));
  }
  const eye=drawnEye??view.eye;
  return {...eye,yaw:eye.yaw+yaw,pitch,height:eye.height-EYE_HEIGHT,grounded:false};
 };
}
