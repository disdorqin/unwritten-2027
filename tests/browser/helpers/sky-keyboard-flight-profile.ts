import type {GoalBFlightSnapshot} from '../../../src/shared/goal-b-flight-authority';
type Axis=-1|0|1;
const clamp=(v:number)=>Math.max(-1,Math.min(1,v)),angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
/** The already certified original mounted flight route, adapted to keyboard
 * ternary controls only. Error diffusion approximates its analog steering
 * at the existing 5Hz limit; it never sends or owns a position. */
export function createSkyKeyboardFlightProfile(){
 let stage:'climb'|'southwest'|'west'|'approach'='climb',turnCarry=0,pitchCarry=0,priorElapsed=-1,cadence=.2;
 function next(p:GoalBFlightSnapshot){
  if(priorElapsed>=0&&p.elapsed>priorElapsed)cadence=.85*cadence+.15*(p.elapsed-priorElapsed);priorElapsed=p.elapsed;
  const coarse=cadence>.38;
  const at=p.point,last=stage;let throttle:'full'|'off'='full',pitch=1,turn=0;
  if(p.phase==='airborne'){
   if(stage==='climb'&&at.height>=810)stage='southwest';
   if(stage==='southwest'&&Math.hypot(at.east-170,at.north+175)<25)stage='west';
   if(stage==='west'&&Math.hypot(at.east+14,at.north+175)<30)stage='approach';
   if(stage==='climb')turn=1;
   else if(stage==='southwest'||stage==='west'){
    const t=stage==='southwest'?{east:170,north:-175}:{east:-14,north:-175};
    turn=clamp(2*angle(Math.atan2(t.east-at.east,t.north-at.north)-p.heading));
    throttle=at.height>(coarse?772:773.8)?'off':'full';pitch=.4;
   }else{turn=clamp(2.5*angle(Math.atan2(clamp((-14-at.east)/25)*.7,1)-p.heading));pitch=0;throttle='off';}
  }
  if(last!==stage){turnCarry=0;pitchCarry=0;}
  turnCarry+=turn;pitchCarry+=pitch;
  const q=(v:number):Axis=>v>=.5?1:v<=-.5?-1:0;
  const kt=q(turnCarry),kp=q(pitchCarry);turnCarry-=kt;pitchCarry-=kp;
  return {stage,throttle,turn:kt,pitch:kp};
 }
 return {next};
}
