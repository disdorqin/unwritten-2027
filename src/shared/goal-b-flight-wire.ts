import type {GoalBFlightControls,GoalBFlightState} from './goal-b-flight-authority.js';
import {isStarportAssemblyPart,type StarportAssemblyPart,type StarportAssemblyState} from './starport-assembly.js';
export type GoalBFlightIntent=
 | {action:'place';part:StarportAssemblyPart}
 | {action:'ignite'}
 | {action:'launch'}
 | {action:'controls';controls:GoalBFlightControls}
 | {action:'release'};
export type GoalBFlightRuntimeSnapshot=Readonly<{
 domainId:'mountain';domainRevision:number;version:number;
 assembly:StarportAssemblyState|null;
 flight:GoalBFlightState|null;
 launchReady:boolean;
 awaitingSky:boolean;
}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string)=>Object.keys(v).sort().join(',')===keys;
const int=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const point=(v:unknown)=>object(v)&&[v.east,v.north,v.height].every(Number.isFinite);
export function validGoalBFlightIntent(v:unknown):v is GoalBFlightIntent{
 if(!object(v))return false;
 switch(v.action){
  case 'place':return exact(v,'action,part')&&isStarportAssemblyPart(v.part);
  case 'ignite':case 'launch':case 'release':return exact(v,'action');
  case 'controls':{
   const c=v.controls;
   return exact(v,'action,controls')&&object(c)&&exact(c,'pitch,sequence,throttle,turn')&&int(c.sequence)&&
    ['off','cruise','full'].includes(String(c.throttle))&&typeof c.turn==='number'&&Number.isFinite(c.turn)&&Math.abs(c.turn)<=1&&
    typeof c.pitch==='number'&&Number.isFinite(c.pitch)&&Math.abs(c.pitch)<=1;
  }
  default:return false;
 }
}
export function validGoalBFlightRuntimeSnapshot(v:unknown):v is GoalBFlightRuntimeSnapshot{
 if(!object(v)||v.domainId!=='mountain'||!int(v.domainRevision)||!int(v.version)||v.version<1||typeof v.launchReady!=='boolean'||typeof v.awaitingSky!=='boolean')return false;
 if(v.assembly!==null){
  const s=v.assembly;
  if(!object(s)||!int(s.revision)||!Array.isArray(s.carried)||!Array.isArray(s.installed)||typeof s.ignited!=='boolean')return false;
  const parts=[...s.carried,...s.installed];
  if(!parts.every(isStarportAssemblyPart)||new Set(parts).size!==parts.length||s.ignited&&s.installed.length!==3)return false;
 }
 if(v.flight!==null){
  const f=v.flight;
  if(!object(f)||!int(f.revision)||!int(f.inputSequence))return false;
  if(f.flight!==null){
   const p=f.flight;
   if(!object(p)||!point(p.point)||!point(p.home)||!['rolling','airborne','sliding','recovering','landed'].includes(String(p.phase))||
      ![p.heading,p.speed,p.bank,p.elapsed,p.fuelSeconds,p.thrust].every(Number.isFinite)||Number(p.speed)<0||Number(p.speed)>40.001||
      Number(p.fuelSeconds)<0||!['off','cruise','full'].includes(String(p.throttle)))return false;
  }
 }
 return !v.awaitingSky||object(v.flight)&&object(v.flight.flight)&&v.flight.flight.phase==='landed'&&v.flight.flight.recovery===null&&v.flight.flight.touchdown==='roof';
}
