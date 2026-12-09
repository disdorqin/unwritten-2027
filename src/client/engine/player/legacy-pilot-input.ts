import {createGoalBAircraftInputSampler} from '../../../../tools/voxel-tavern/town-blockout/goal-b-aircraft-input';
import type {LegacyPilotOwner} from '../network/legacy-transport-bridge';
type Controls={pitch:number;turn:number;throttle:'off'|'cruise'|'full'};
const clamp=(v:number)=>Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0;
/** Pure input adapter. Uses original sampler and transport lease; never
 * owns a craft pose or grants boarding. Explicit gesture after each owner
 * or focus transition. The old client still enforces the 5 Hz wire limit. */
export function createLegacyPilotInput(port:{
  owner:()=>LegacyPilotOwner|undefined;
  allowed:()=>boolean;
  send:(input:Controls)=>boolean;
  release:()=>boolean;
}){
  const sampler=createGoalBAircraftInputSampler();
  let identity='',armed=false;
  const disarm=()=>{
    const wasArmed=armed;
    armed=false;sampler.reset();
    if(wasArmed)port.release();
  };
  const sync=()=>{
    const owner=port.allowed()?port.owner():undefined;
    const next=owner?JSON.stringify([owner.kind,owner.domainId,owner.revision]):'';
    if(next!==identity){disarm();identity=next;}
    return owner;
  };
  function arm(){
    if(!sync())return false;
    if(!armed){sampler.reset();armed=true;}
    return true;
  }
  function keyDown(code:string,repeat=false){
    if(!/^(Key[ADWS]|Digit[123])$/.test(code)||!arm())return false;
    return sampler.keyDown(code,repeat);
  }
  function keyUp(code:string){return sampler.keyUp(code);}
  function throttle(mode:Controls['throttle']){
    if(sync()?.kind!=='flight'||!arm())return false;
    const code=mode==='off'?'Digit1':mode==='cruise'?'Digit2':'Digit3';
    sampler.keyDown(code);sampler.keyUp(code);return true;
  }
  function update(touchRight:number,touchForward:number){
    const owner=sync();
    if(!owner||!armed)return false;
    const input=sampler.sample();
    return port.send({pitch:clamp((input.pitch??0)+clamp(touchForward)),
      turn:clamp((input.turn??0)+clamp(touchRight)),
      throttle:owner.kind==='flight'?(input.throttle??'off'):'off'});
  }
  return Object.freeze({sync,arm,keyDown,keyUp,throttle,update,disarm,armed:()=>armed});
}
