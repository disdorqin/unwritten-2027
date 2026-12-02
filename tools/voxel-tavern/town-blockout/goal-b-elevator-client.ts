import {validElevatorPacket,validElevatorIntent,type ElevatorPacket,type ElevatorIntent} from '../../../src/shared/goal-b-elevator-wire';
/** Active authenticated transport, revision and version only. No locally
 * calculated passenger position or timer is permitted to set accepted feet. */
export function createGoalBElevatorClient(send:(wire:string)=>boolean,now=()=>performance.now()){
 let domain='',revision=-1,version=0,received=-Infinity,pending=-Infinity,connected=false;
 let state:ElevatorPacket|undefined;
 const fresh=()=>connected&&now()>=received&&now()-received<=2500;
 function join(d:string,r:number){if(d!==domain||r!==revision)state=undefined;domain=d;revision=r;version=0;received=-Infinity;pending=-Infinity;connected=true;}
 function disconnect(){connected=false;received=-Infinity;pending=-Infinity;if(!state?.passengerFoot)state=undefined;}
 function receive(v:unknown){
  if(!connected||!validElevatorPacket(v)||domain!=='weiyang-hub'||v.domainRevision!==revision||v.version<=version)return false;
  state=v;version=v.version;received=now();
  if(v.passengerFoot||v.exitFoot)pending=-Infinity;
  return true;
 }
 const locked=()=>!!state?.passengerFoot||now()<pending;
 function request(i:ElevatorIntent){
  if(!fresh()||!state?.actionReady||!validElevatorIntent(i))return false;
  if(i.action==='exit'?(!state.passengerFoot||!state.complete):locked()||state.frame.occupied||state.frame.target!==undefined)return false;
  if(!send(JSON.stringify({type:'event',kind:'weiyang-elevator-action',domainRevision:revision,intent:i})))return false;
  if(i.action==='ride')pending=now()+5000;return true;
 }
 return {join,disconnect,invalidate:()=>{received=-Infinity;},receive,request,locked,fresh,snapshot:()=>fresh()?state:undefined,view:()=>state};
}
