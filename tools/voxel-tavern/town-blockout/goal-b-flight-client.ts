import {validGoalBFlightIntent,validGoalBFlightRuntimeSnapshot,type GoalBFlightIntent,type GoalBFlightRuntimeSnapshot} from '../../../src/shared/goal-b-flight-wire';
import type {AircraftInput} from '../../../src/shared/aircraft-flight';
/** Presentation and input only. Never integrates flight or awards receipts. */
export function createGoalBFlightClient(send:(message:string)=>boolean,now=()=>performance.now()){
 let domain='',revision=-1,connected=false,version=0,received=-Infinity,sequence=0,lastSend=-Infinity,pending=-Infinity;
 let state:GoalBFlightRuntimeSnapshot|undefined;
 const active=()=>!!state&&(state.awaitingSky||!!state.flight?.flight&&state.flight.flight.phase!=='landed');
 const fresh=()=>connected&&now()>=received&&now()-received<=2500;
 const locked=()=>active()||now()<pending;
 function join(d:string,r:number){
  if(d!==domain||r!==revision){state=undefined;pending=-Infinity;sequence=0;}
  domain=d;revision=r;connected=true;version=0;received=-Infinity;lastSend=-Infinity;
 }
 function disconnect(){connected=false;received=-Infinity;lastSend=-Infinity;pending=-Infinity;if(!active())state=undefined;}
 function receive(v:unknown){
  if(!connected||!validGoalBFlightRuntimeSnapshot(v)||v.domainId!==domain||v.domainRevision!==revision||v.version<=version)return false;
  state=v;version=v.version;received=now();sequence=Math.max(sequence,v.flight?.inputSequence??0);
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
 return {join,disconnect,receive,request,controls,release:()=>active()&&request({action:'release'}),locked,fresh,
  snapshot:()=>fresh()?state:undefined,view:()=>state};
}
