/** Four independent original-space hatch game actuators, candidate-only.
 * D07 same-guest sealed crossing is necessary but never sufficient for dock
 * entry. The actual admitted dock/foot/occupancy host must approve separately.
 */
import {d09Ships,d09HatchSteps,isD09Verified,d09HatchSweepClear,type D09Ship,type D09Verified} from '../shared/world-v4/space/d09-hatch-geometry.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Contact=Readonly<{principal:string;revision:number;domain:string;foot:{east:number;north:number;height:number};grounded:boolean;acceptedAt:number}>;
type NorthReceipt=Readonly<{principal:string;domainRevision:number;sealedRevision:number}>;
type State=Readonly<{phase:'closed'|'opening'|'open'|'closing';step:number;revision:number;owner?:string;domainRevision?:number;returnOnly?:boolean}>;
type Intent=Readonly<{action:'open'|'close';ship:D09Ship;expectedRevision:number}>;
type Host=Readonly<{
 mounted:(ship:D09Ship)=>boolean;
 context:(principal:string)=>Contact|undefined;
 sealedD07:(principal:string,revision:number)=>NorthReceipt|undefined;
 serviceSealed:(principal:string,revision:number)=>NorthReceipt|undefined;
 dockAllowed:(contact:Contact,ship:D09Ship)=>boolean;
 /** Existing earned orbit + an actual durable inside checkpoint, only to exit. */
 durableReturnAllowed?:(contact:Contact,ship:D09Ship)=>boolean;
 atOriginalHatch:(contact:Contact,ship:D09Ship)=>boolean;
 bodies:()=>readonly D07Body[];now:()=>number;
}>;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function readD09HatchIntent(raw:unknown):Intent|undefined{
 if(!record(raw)||Object.keys(raw).sort().join(',')!=='action,expectedRevision,ship'||(raw.action!=='open'&&raw.action!=='close')||
   !d09Ships.includes(raw.ship as D09Ship)||!Number.isSafeInteger(raw.expectedRevision)||Number(raw.expectedRevision)<0)return;
 return {action:raw.action,ship:raw.ship as D09Ship,expectedRevision:Number(raw.expectedRevision)};
}
export function createD09HatchCandidate(v:D09Verified,host:Host){
 if(!isD09Verified(v))throw Error('D09 exact candidate geometry required');
 const rows=new Map<D09Ship,{state:State;at:number}>(d09Ships.map(id=>[id,{state:{phase:'closed',step:0,revision:0},at:-Infinity}]));
 const commit=(r:{state:State;at:number},s:Partial<State>,time=host.now())=>{r.state=Object.freeze({...r.state,...s,revision:r.state.revision+1});r.at=time;};
 const owns=(s:State,id:string,revision:number)=>s.owner===id&&s.domainRevision===revision;
 function ready(id:string,revision:number,ship:D09Ship){
  const c=host.context(id),now=host.now();
  if(!host.mounted(ship)||!c||c.principal!==id||c.revision!==revision||c.domain!=='weiyang-hub'||!c.grounded||
    ![c.foot.east,c.foot.north,c.foot.height,c.acceptedAt,now].every(Number.isFinite)||now<c.acceptedAt||now-c.acceptedAt>2000||
    !host.dockAllowed(c,ship))return;
  return {c,now};
 }
 function forwardProof(id:string,revision:number){
  const proof=host.sealedD07(id,revision),port=host.serviceSealed(id,revision);
  return !!proof&&!!port&&[proof,port].every(x=>x.principal===id&&x.domainRevision===revision&&Number.isSafeInteger(x.sealedRevision)&&x.sealedRevision>=0);
 }
 function activePermission(s:State,id:string,revision:number){
  return owns(s,id,revision)&&(s.returnOnly===true||forwardProof(id,revision));
 }
 function action(id:string,revision:number,raw:unknown){
  const a=readD09HatchIntent(raw);if(!a)return false;
  const r=rows.get(a.ship)!,p=ready(id,revision,a.ship);
  if(!p||a.expectedRevision!==r.state.revision||!host.atOriginalHatch(p.c,a.ship))return false;
  if(a.action==='open'&&r.state.phase==='closed'){
   const forward=forwardProof(id,revision);
   if(!forward&&host.durableReturnAllowed?.(p.c,a.ship)!==true)return false;
   commit(r,{phase:'opening',owner:id,domainRevision:revision,returnOnly:!forward},p.now);return true;
  }
  if(a.action==='close'&&r.state.phase==='open'&&activePermission(r.state,id,revision)){
   commit(r,{phase:'closing'},p.now);return true;
  }
  return false;
 }
 function tick(ship:D09Ship){
  const r=rows.get(ship);if(!r||!host.mounted(ship))return false;
  const s=r.state,now=host.now();
  if(!Number.isFinite(now)||now-r.at<100||!['opening','closing'].includes(s.phase))return false;
  const p=s.owner!==undefined&&s.domainRevision!==undefined?ready(s.owner,s.domainRevision,ship):undefined;
  if(s.phase==='opening'&&(!p||!activePermission(s,s.owner!,s.domainRevision!)))return false;
  // After disconnection the closing sweep remains bounded and occupancy-safe;
  // it never restores the previous visitor's admission.
  const next=s.step+(s.phase==='opening'?1:-1);
  if(next<0||next>d09HatchSteps||!d09HatchSweepClear(v,ship,s.step,next,host.bodies()))return false;
  const phase=next===0?'closed':next===d09HatchSteps?'open':s.phase;
  commit(r,{step:next,phase,...(phase==='closed'?{owner:undefined,domainRevision:undefined,returnOnly:undefined}:{})},now);
  return true;
 }
 function disconnect(id:string){
  for(const r of rows.values())if(r.state.owner===id)commit(r,{owner:undefined,domainRevision:undefined,returnOnly:undefined,phase:r.state.step?'closing':'closed'});
 }
 /** Motion remains ordinary server-certified support; this is only the
  * same-visitor gate prerequisite, not a teleport or destination receipt. */
 function canTraverse(id:string,revision:number,ship:D09Ship,direction?:'in'|'out'){
  const s=rows.get(ship)?.state;
  return !!s&&s.phase==='open'&&s.step===d09HatchSteps&&activePermission(s,id,revision)&&
   (!s.returnOnly||direction==='out')&&!!ready(id,revision,ship);
 }
 function offer(id:string,revision:number,ship:D09Ship){
  const p=ready(id,revision,ship),s=rows.get(ship)?.state;if(!p||!s||!host.atOriginalHatch(p.c,ship))return;
  if(s.phase==='closed'&&(forwardProof(id,revision)||host.durableReturnAllowed?.(p.c,ship)===true))return 'open' as const;
  if(s.phase==='open'&&activePermission(s,id,revision))return 'close' as const;
 }
 function actuating(id:string,revision:number,ship:D09Ship){const s=rows.get(ship)?.state;return !!s&&owns(s,id,revision)&&(s.phase==='opening'||s.phase==='closing');}
 function snapshot(ship:D09Ship){const s=rows.get(ship)?.state;return s&&{phase:s.phase,step:s.step,revision:s.revision};}
 return {action,tick,disconnect,canTraverse,snapshot,offer,actuating};
}