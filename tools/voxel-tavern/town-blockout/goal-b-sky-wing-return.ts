import {createSnowWingFlight,snowWingSpec,type SnowWingInput,type SnowWingCheckpoint} from '../../../src/shared/snow-wing';
import type {AircraftPoint,AircraftWorld} from '../../../src/shared/aircraft-flight';
import type {createMountedPresenceSky} from './mounted-presence-sky';
import type {SkyWingReturnCheckpoint,SkyWingDomain} from '../../../src/shared/goal-b-sky-wing-wire';
export type {SkyWingReturnCheckpoint} from '../../../src/shared/goal-b-sky-wing-wire';
type Landing=Readonly<{domainId:SkyWingDomain;foot:AircraftPoint}>;
export type SkyWingWorld=Readonly<{
 sky:ReturnType<typeof createMountedPresenceSky>;
 air:AircraftWorld;
 /** Real ground and actual mounted walking support, not an arbitrary
  * coordinate chosen by the pilot. */
 landing(p:AircraftPoint):Landing|undefined;
}>;
/** Original F1 unpowered snow-wing integrator, bounded by actual mounted
 * obstacles, real source/landing support and the existing world envelope.
 * No thrust, inventory grant, server clock or domain commit lives here. */
export function createGoalBSkyWingReturn(world:SkyWingWorld){
 const departure=world.sky.wingDeparture();
 const engine=createSnowWingFlight((east,north,previousHeight)=>world.air.surfaceAt(east,north,0,previousHeight)?.height);
 let status:'idle'|'flying'|'landed'|'rejected'='idle',arrival:Landing|undefined,reason:string|undefined;
 function launch(claimed:boolean,foot:AircraftPoint){
  if(status==='flying'||!departure||!claimed||Math.hypot(foot.east-departure.east,foot.north-departure.north,foot.height-departure.height)>.35||
   !world.sky.supportsStep(foot,foot))return false;
  // The certified opening has a void beyond its lip. The bounded descent
  // remains in actual sky/ground airspace and must land on real support.
  const outside={...departure,north:departure.north-3};
  const lower={...outside,height:outside.height-snowWingSpec.minimumDrop};
  const floor=world.air.surfaceAt(outside.east,outside.north,Math.PI,departure.height);
  if(!world.air.contains(lower)||floor&&floor.height>lower.height||world.air.sweep(departure,outside,1.9)||world.air.sweep(outside,lower,1.9))return false;
  const certifiedDrop=floor?departure.height-floor.height:outside.height-lower.height;
  if(!engine.launch({...departure,claimed:true,pathClear:true,drop:certifiedDrop,speed:7.9}))return false;
  status='flying';arrival=undefined;reason=undefined;return true;
 }
 function tick(seconds:number,input:SnowWingInput={}){
  if(status!=='flying')return snapshot();
  if(!Number.isFinite(seconds)||seconds<=0||seconds>.1||[input.pitch,input.turn].some(x=>x!==undefined&&(!Number.isFinite(x)||Math.abs(x)>1)))return snapshot();
  for(let remaining=seconds;remaining>1e-8&&status==='flying';){
   const dt=Math.min(1/60,remaining),before=engine.snapshot()!;
   const next=engine.advance(dt,{pitch:input.pitch,turn:input.turn})!;remaining-=dt;
   if(!world.air.contains(next)||world.air.sweep(before,next,1.9)){
    status='rejected';reason='obstructed-or-outside-airspace';break;
   }
   if(next.phase==='landed'){
    arrival=world.landing(next);
    status=arrival?'landed':'rejected';if(!arrival)reason='unsupported-touchdown';
   }
  }
  return snapshot();
 }
 function snapshot(){return {status,flight:engine.snapshot(),arrival,reason,departure};}
 function checkpoint():SkyWingReturnCheckpoint|undefined{
  const saved=engine.checkpoint();return status==='idle'||!saved?undefined:{status,engine:saved,...(reason?{reason}:{})};
 }
 function restore(saved:SkyWingReturnCheckpoint){
  if(!departure||!saved?.engine?.flight||!['flying','landed','rejected'].includes(saved.status))return false;
  const point=saved.engine.flight;
  if(saved.status!=='rejected'&&!world.air.contains(point))return false;
  if(saved.status==='flying'&&point.phase==='landed'||saved.status==='landed'&&point.phase!=='landed')return false;
  const landing=saved.status==='landed'?world.landing(point):undefined;
  if(saved.status==='landed'&&!landing)return false;
  if(!engine.restore(saved.engine))return false;
  status=saved.status;arrival=landing;reason=saved.status==='rejected'?(saved.reason??'rejected'):undefined;return true;
 }
 return {launch,tick,snapshot,departure,checkpoint,restore};
}
