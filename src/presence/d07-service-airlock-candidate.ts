/** Candidate-only pressure vestibule and west service gate state.
 * Never grant D09 from an open leaf, pressure click or client pose.
 */
import type {D07Contact} from './d07-canonical-joint.js';
import {d07ServiceLeafSteps,d07ServiceLeafSweepClear,type readVerifiedD07ServiceRoute} from '../shared/world-v4/space/d07-service-route-support.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Verified=Awaited<ReturnType<typeof readVerifiedD07ServiceRoute>>;
const gates={
 west:{leaves:['west-leaf--6--1','west-leaf--6-1'] as const,plane:319.54,south:319,north:320.8},
 inner:{leaves:['outfit-airlock-left','outfit-airlock-right'] as const,plane:409.24,south:408.7,north:414.29},
 outer:{leaves:['dock-outer-airlock-left','dock-outer-airlock-right'] as const,plane:419.34,south:414.29,north:422},
} as const;
export type ServiceGate=keyof typeof gates;
type Direction='northbound'|'southbound';
type Receipt=Readonly<{principal:string;domainRevision:number;sealedRevision:number}>;
type Pressure=Readonly<{principal:string;domainRevision:number;gate:ServiceGate;at:number}>;
type Host=Readonly<{
 mounted:()=>boolean;current:(c:D07Contact)=>boolean;now:()=>number;bodies:()=>readonly D07Body[];
 sealedCanonical:(principal:string,revision:number)=>Receipt|undefined;
 returnAllowed:(c:D07Contact)=>boolean;atGate:(c:D07Contact,gate:ServiceGate,side:'south'|'north')=>boolean;
 balance:(c:D07Contact,gate:ServiceGate,now:number)=>Pressure|undefined;
 pressureValid:(p:Pressure,c:D07Contact,now:number)=>boolean;
 acceptedSweep:(a:D07Contact,b:D07Contact)=>boolean;
}>;
type Intent=Readonly<{action:'balance'|'open'|'close';gate:ServiceGate;expectedRevision:number}>;
type Phase='sealed'|'balanced'|'opening'|'open'|'closing';
const gateIds=Object.keys(gates) as ServiceGate[];
const order:Readonly<Record<Direction,readonly ServiceGate[]>>={northbound:['west','inner','outer'],southbound:['outer','inner','west']};
const validGate=(v:unknown):v is ServiceGate=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(gates,v);
export function readD07ServiceIntent(v:unknown):Intent|undefined{
 if(!v||typeof v!=='object'||Object.keys(v).sort().join(',')!=='action,expectedRevision,gate')return;
 const a=v as Record<string,unknown>;
 if(!validGate(a.gate)||(a.action!=='balance'&&a.action!=='open'&&a.action!=='close')||!Number.isSafeInteger(a.expectedRevision)||Number(a.expectedRevision)<0)return;
 return {gate:a.gate,action:a.action,expectedRevision:Number(a.expectedRevision)};
}
export function createD07ServiceAirlock(v:Verified,host:Host){
 const steps=new Map(gateIds.flatMap(g=>gates[g].leaves.map(x=>[x,0] as const))) as Map<string,number>;
 let revision=0,phase:Phase='sealed',owner:string|undefined,domainRevision:number|undefined,direction:Direction|undefined,index=0;
 let gate:ServiceGate|undefined,pressure:Pressure|undefined,at=-Infinity,passed=false,arrived=false,receipt:Receipt|undefined;
 const step=(id:string)=>steps.get(id)??0;
 const same=(c:D07Contact)=>c.principal===owner&&c.revision===domainRevision;
 const live=(c:D07Contact)=>{const n=host.now();return host.mounted()&&c.domain==='weiyang-hub'&&c.grounded&&
  [c.foot.east,c.foot.north,c.foot.height,c.acceptedAt,n].every(Number.isFinite)&&n>=c.acceptedAt&&n-c.acceptedAt<=2000&&host.current(c);};
 const bothClosed=(g:ServiceGate)=>gates[g].leaves.every(x=>!step(x));
 const allSealed=()=>gateIds.every(bothClosed);
 const bump=()=>{revision++;};
 function action(c:D07Contact,raw:unknown){
  const a=readD07ServiceIntent(raw),now=host.now();if(!a||!live(c)||a.expectedRevision!==revision)return false;
  if(owner!==undefined&&!same(c))return false;
  if(a.action==='balance'){
   if((phase!=='sealed'&&phase!=='balanced')||!allSealed())return false;
   let d=direction,nextIndex=index;
   if(!d){
    if(a.gate==='west'&&host.sealedCanonical(c.principal,c.revision)&&host.atGate(c,'west','south'))d='northbound';
    else if(host.returnAllowed(c)&&host.atGate(c,a.gate,'north')){d='southbound';nextIndex=order.southbound.indexOf(a.gate);}
    else return false;
   }
   if(a.gate!==order[d][nextIndex]||!host.atGate(c,a.gate,d==='northbound'?'south':'north'))return false;
   const p=host.balance(c,a.gate,now);if(!p||p.principal!==c.principal||p.domainRevision!==c.revision||p.gate!==a.gate||
      !Number.isFinite(p.at)||now<p.at||now-p.at>2000||!host.pressureValid(p,c,now))return false;
   owner=c.principal;domainRevision=c.revision;direction=d;index=nextIndex;gate=a.gate;pressure=p;phase='balanced';passed=arrived=false;receipt=undefined;bump();return true;
  }
  if(!direction||a.gate!==gate||!same(c))return false;
  if(a.action==='open'){
   if(phase!=='balanced'||!pressure||now-pressure.at>2000||!host.pressureValid(pressure,c,now)||!allSealed()||
     !host.atGate(c,a.gate,direction==='northbound'?'south':'north'))return false;
   phase='opening';at=now;bump();return true;
  }
  if(phase!=='open'||!arrived||!host.atGate(c,a.gate,direction==='northbound'?'north':'south'))return false;
  phase='closing';at=now;bump();return true;
 }
 function tick(c:D07Contact|undefined){
  const now=host.now();if(!gate||!host.mounted()||!Number.isFinite(now)||now-at<100||!['opening','closing'].includes(phase))return false;
  const orphan=phase==='closing'&&owner===undefined;
  if(!orphan&&(!c||!live(c)||!same(c)))return false;
  if(gateIds.some(x=>x!==gate&&!bothClosed(x)))return false;
  if(phase==='opening'&&(!c||!pressure||!host.pressureValid(pressure,c,now)))return false;
  const [a,b]=gates[gate].leaves,opening=phase==='opening';
  const leaf=opening?(step(a)<d07ServiceLeafSteps?a:b):(step(b)>0?b:a);
  const next=step(leaf)+(opening?1:-1);
  if(next<0||next>d07ServiceLeafSteps||!d07ServiceLeafSweepClear(v,leaf,step(leaf),next,host.bodies()))return false;
  steps.set(leaf,next);at=now;bump();
  if(opening&&step(a)===d07ServiceLeafSteps&&step(b)===d07ServiceLeafSteps)phase='open';
  if(!opening&&bothClosed(gate)){
   phase='sealed';pressure=undefined;gate=undefined;
   if(!orphan&&arrived&&passed){index++;
    if(direction&&index===order[direction].length){
     if(direction==='northbound'&&owner!==undefined&&domainRevision!==undefined&&allSealed())receipt={principal:owner,domainRevision,sealedRevision:revision};
     owner=undefined;domainRevision=undefined;direction=undefined;index=0;
    }
   }else{owner=undefined;domainRevision=undefined;direction=undefined;index=0;receipt=undefined;}
  }
  return true;
 }
 function observeAccepted(a:D07Contact,b:D07Contact){
  if(phase!=='open'||!gate||!direction||!live(b)||!same(a)||!same(b)||!a.grounded||a.domain!==b.domain||a.acceptedAt>b.acceptedAt||
    Math.hypot(a.foot.east-b.foot.east,a.foot.north-b.foot.north,a.foot.height-b.foot.height)>.7||!host.acceptedSweep(a,b))return false;
  const g=gates[gate],north=direction==='northbound';
  if(north?a.foot.north<=g.plane&&b.foot.north>g.plane:a.foot.north>=g.plane&&b.foot.north<g.plane)passed=true;
  if(passed&&!arrived&&(north?b.foot.north>=g.north:b.foot.north<=g.south)){arrived=true;bump();return true;}
  return false;
 }
 function disconnect(id:string){
  if(receipt?.principal===id)receipt=undefined;
  if(owner!==id)return;
  owner=undefined;domainRevision=undefined;pressure=undefined;passed=arrived=false;index=0;direction=undefined;at=host.now();
  if(gate&&!bothClosed(gate))phase='closing';else{phase='sealed';gate=undefined;}bump();
 }
 function sealedPortReceipt(c:D07Contact){return live(c)&&allSealed()&&receipt?.principal===c.principal&&receipt.domainRevision===c.revision&&receipt.sealedRevision===revision&&
  !!host.sealedCanonical(c.principal,c.revision)?{...receipt}:undefined;}
 return {step,action,tick,observeAccepted,disconnect,sealedPortReceipt,snapshot:()=>({revision,phase,gate,direction,index,steps:Object.fromEntries(steps)})};
}