import {validGoalBFlightIntent,validGoalBFlightRuntimeSnapshot,type GoalBFlightIntent,type GoalBFlightRuntimeSnapshot} from '../../../src/shared/goal-b-flight-wire';
import type {AircraftInput} from '../../../src/shared/aircraft-flight';
/** Presentation and input only. Never integrates flight or awards receipts. */
export function createGoalBFlightClient(send:(message:string)=>boolean,now=()=>performance.now()){
 let domain='',revision=-1,connected=false,version=0,received=-Infinity,sequence=0,lastSend=-Infinity,pending=-Infinity;
 let state:GoalBFlightRuntimeSnapshot|undefined;
 let prior:NonNullable<NonNullable<GoalBFlightRuntimeSnapshot['flight']>['flight']>|undefined,blendMs=0;
 const active=()=>!!state&&(state.awaitingSky||!!state.flight?.flight&&state.flight.flight.phase!=='landed');
 const fresh=()=>connected&&now()>=received&&now()-received<=2500;
 const locked=()=>active()||now()<pending;
 function join(d:string,r:number){
  if(d!==domain||r!==revision){state=undefined;pending=-Infinity;sequence=0;}
  domain=d;revision=r;connected=true;version=0;received=-Infinity;lastSend=-Infinity;prior=undefined;blendMs=0;
 }
 function disconnect(){connected=false;received=-Infinity;lastSend=-Infinity;pending=-Infinity;prior=undefined;blendMs=0;if(!active())state=undefined;}
 function receive(v:unknown){
  if(!connected||!validGoalBFlightRuntimeSnapshot(v)||v.domainId!==domain||v.domainRevision!==revision||v.version<=version)return false;
  const old=state?.flight?.flight,next=v.flight?.flight,t=now();
  // Interpolate ONLY between two committed snapshots, never extrapolate or
  // use this camera position as a collision/transfer/Presence foot.
  prior=old&&next&&old.phase===next.phase&&next.phase!=='recovering'&&next.phase!=='landed'&&
    Math.hypot(old.point.east-next.point.east,old.point.north-next.point.north,old.point.height-next.point.height)<=40?old:undefined;
  blendMs=prior&&Number.isFinite(received)?Math.max(80,Math.min(600,t-received)):0;
  state=v;version=v.version;received=t;sequence=Math.max(sequence,v.flight?.inputSequence??0);
  if(active())pending=-Infinity;
  return true;
 }
 function request(intent:GoalBFlightIntent){
  if(!fresh()||!validGoalBFlightIntent(intent)||domain!=='mountain')return false;
  if(intent.action==='launch'&&(!state?.launchReady||locked()))return false;
  if((intent.action==='place'||intent.action==='ignite')&&locked())return false;
  if(!send(JSON.stringify({type:'event',kind:'flight-action',domainRevision:revision,intent})))return false;
  if(intent.action==='launch')pending=now()+6000;
  return true;
 }
 function controls(input:AircraftInput){
  if(!fresh()||!active()||state?.awaitingSky||now()-lastSend<200)return false;
  if(!request({action:'controls',controls:{sequence:sequence+1,throttle:input.throttle??'off',turn:input.turn??0,pitch:input.pitch??0}}))return false;
  sequence++;lastSend=now();return true;
 }
 function camera(){
  const air=state?.flight?.flight;if(!air)return;
  if(!prior||blendMs<=0||!fresh())return {point:air.point,heading:air.heading};
  const t=Math.min(1,Math.max(0,(now()-received)/blendMs)),a=prior.point,b=air.point;
  const delta=Math.atan2(Math.sin(air.heading-prior.heading),Math.cos(air.heading-prior.heading));
  return {point:{east:a.east+(b.east-a.east)*t,north:a.north+(b.north-a.north)*t,height:a.height+(b.height-a.height)*t},heading:prior.heading+delta*t};
 }
 return {join,disconnect,invalidate:()=>{received=-Infinity;prior=undefined;blendMs=0;},receive,request,controls,camera,release:()=>active()&&request({action:'release'}),locked,fresh,
  snapshot:()=>fresh()?state:undefined,view:()=>state};
}
