import {createCalibration,createBellows,createTrackSwitch,bellowsBand} from '../../tools/voxel-tavern/town-blockout/town-crater-surface-play.js';
export type MachineIntent={kind:'pull-track-switch'|'pump-bellows'}|{kind:'turn-dial';index:0|1|2;direction:-1|1};
type Angles=[number,number,number];
export type CraterMachines={day:number;at:number;angles:Angles;thrown:boolean;pressure:number;heldMs:number;cast:boolean};
export function validCraterMachines(m?:CraterMachines){return m===undefined||!!m&&Number.isSafeInteger(m.day)&&Number.isSafeInteger(m.at)&&m.at>=0&&
 Array.isArray(m.angles)&&m.angles.length===3&&m.angles.every(x=>Number.isFinite(x)&&Math.abs(x)<=Math.PI*2)&&typeof m.thrown==='boolean'&&
 Number.isFinite(m.pressure)&&m.pressure>=0&&m.pressure<=1&&Number.isFinite(m.heldMs)&&m.heldMs>=0&&typeof m.cast==='boolean';}
// Advance the original rule in bounded physical ticks. An idle/restarted
// host does not award a ten-second hold across a gap in which pressure dropped out.
export function stepCraterMachines(old:CraterMachines|undefined,day:number,at:number,intent?:MachineIntent):CraterMachines|undefined{
 if(!validCraterMachines(old)||!Number.isSafeInteger(day)||!Number.isSafeInteger(at)||at<0||old&&(at<old.at||day<old.day))return;
 const m=old??{day,at,angles:[0,0,0] as Angles,thrown:false,pressure:.3,heldMs:0,cast:false};
 const bellows=createBellows(m),dial=createCalibration(day,m.angles),track=createTrackSwitch(m.thrown);
 if(day!==m.day)track.dawnReset();
 const elapsed=at-m.at;
 if(elapsed>0){
  const active=Math.min(elapsed,Math.ceil(m.pressure/bellowsBand.decayPerSecond*1000)+1);
  for(let t=0;t<active;t+=16)bellows.tick(Math.min(16,active-t));
  if(elapsed>active)bellows.tick(elapsed-active);
 }
 if(intent)switch(intent.kind){
  case 'pump-bellows':bellows.pump();break;
  case 'pull-track-switch':track.pull();break;
  case 'turn-dial':if(![0,1,2].includes(intent.index)||![-1,1].includes(intent.direction))return;dial.turn(intent.index,intent.direction*.08);break;
  default:return;
 }
 const {pressure,heldMs,cast}=bellows.state();return {day,at,angles:dial.angles() as Angles,thrown:track.thrown(),pressure,heldMs,cast};
}
