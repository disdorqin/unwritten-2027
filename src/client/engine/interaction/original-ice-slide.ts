import {castleIceSlideDuration,sampleCastleIceSlide} from '../../../../tools/voxel-tavern/town-blockout/ice-palace-slide';
import {icePalaceBuildingOrigin as building} from '../../../presence/ice-throne-site';
import {EYE_HEIGHT,WALK_METRES_PER_SECOND,type WalkInput,type WalkPose} from '../player/walk-sim';

type Foot=Pick<WalkPose,'east'|'north'|'height'>;
const seatedEye=1.16;
const world=(x:number,y:number,z:number)=>({east:building[0]+x,north:building[1]-z,height:building[2]+y});
const footAt=(t:number)=>{const p=sampleCastleIceSlide(t);return world(p.x,p.y,p.z);};
export const originalIceSlideLaunch=world(-23.13,2.28,21.78),originalIceSlideArrival=world(-19.82,.12,31.68);
const chute=footAt(0),bottom=footAt(castleIceSlideDuration);
// The older seat action jumped sideways to the chute. In the current game
// align across the real upper tread, behind the authored side rail, instead.
const passageNorth=originalIceSlideLaunch.north+.21;
const horizontal=(a:Foot,b:Foot)=>Math.hypot(a.east-b.east,a.north-b.north);
const reached=(a:Foot,b:Foot)=>horizontal(a,b)<.001;
export function createOriginalIceSlide(){
 let run:{phase:'align'|'slide'|'exit';path:Foot[];at:number;aim?:Foot}|undefined;
 const stop=()=>{run=undefined;};
 const offer=(foot:WalkPose,live:boolean,certified:(p:Foot)=>boolean)=>!run&&live&&foot.grounded&&
  horizontal(foot,originalIceSlideLaunch)<=.58&&Math.abs(foot.height-originalIceSlideLaunch.height)<=.10&&
  certified(foot)&&certified(chute)&&certified(originalIceSlideArrival);
 function start(foot:WalkPose,live:boolean,certified:(p:Foot)=>boolean){
  if(!offer(foot,live,certified))return false;
  run={phase:'align',path:[{...foot,north:passageNorth},{...chute,north:passageNorth},chute],at:0};
  return true;
 }
 function drive(foot:WalkPose,dt:number,live:boolean):WalkInput|undefined{
  if(!run)return;
  if(!live||!foot.grounded||run.aim&&!reached(foot,run.aim)){stop();return;}
  const step=Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;
  if(!step)return;
  while(run.path.length&&reached(foot,run.path[0]!))run.path.shift();
  if(run.phase==='align'&&!run.path.length)run.phase='slide';
  if(run.phase==='slide'&&run.at>=castleIceSlideDuration&&reached(foot,bottom)){
   run.phase='exit';run.path=[originalIceSlideArrival];
  }
  if(run.phase==='exit'&&!run.path.length){stop();return;}
  const target=run.phase==='slide'?footAt(run.at=Math.min(castleIceSlideDuration,run.at+step)):run.path[0]!;
  const de=target.east-foot.east,dn=target.north-foot.north,d=Math.hypot(de,dn);
  if(d<1e-8)return {forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
  const metres=Math.min(d,step*(run.phase==='slide'?WALK_METRES_PER_SECOND:2.4));
  // LocalWalkSim applies input magnitude twice; preserve original acceleration
  // through that existing movement/collision owner, with no direct foot writes.
  const m=Math.sqrt(metres/(WALK_METRES_PER_SECOND*step)),sin=Math.sin(foot.yaw),cos=Math.cos(foot.yaw);
  run.aim={...foot,east:foot.east+de/d*metres,north:foot.north+dn/d*metres};
  return {forward:(de*sin+dn*cos)/d*m,right:(de*cos-dn*sin)/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
 }
 const seated=(pose:WalkPose)=>run?.phase==='slide'?{...pose,height:pose.height+seatedEye-EYE_HEIGHT,yaw:Math.PI,pitch:sampleCastleIceSlide(run.at).pitch}:undefined;
 return {offer,start,drive,stop,seated,active:()=>!!run};
}
