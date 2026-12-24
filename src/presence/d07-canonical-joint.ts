/**
 * D07 canonical lower-ring game joint: source-side server reducer.
 * The reviewed d07-canonical-joint-v2 assets remain candidate-only. A host
 * must first mount the exact V/S replacement and supply its real accepted
 * foot, pressure and swept-body authority; this module grants no mount.
 */
import {d07LeafSteps} from '../shared/world-v4/space/d07-joint-geometry.js';
export const d07CanonicalJoint = Object.freeze({
 domain:'weiyang-hub', east:256, north:296, height:-6,
 openSequence:['df2-joint-left','df2-joint-right'] as const,
 closeSequence:['df2-joint-right','df2-joint-left'] as const,
 southWitnessN:294, northWitnessN:298,
 stepsPerLeaf:d07LeafSteps, stepMs:100, freshnessMs:2000,
});
type Point=Readonly<{east:number;north:number;height:number}>;
export type D07Contact=Readonly<{principal:string;domain:string;revision:number;foot:Point;grounded:boolean;acceptedAt:number}>;
type Contact=D07Contact;
type Pair=Readonly<{left:number;right:number}>;
type Phase='sealed'|'balanced'|'opening'|'open'|'closing';
type State=Readonly<{phase:Phase;left:number;right:number;revision:number;owner?:string;domainRevision?:number;balancedAt?:number;direction?:'northbound'|'southbound';northReached:boolean;southReached:boolean}>;
type PressureReceipt=Readonly<{principal:string;domainRevision:number;balancedAt:number}>;
type CrossingReceipt=Readonly<{principal:string;domainRevision:number;sealedRevision:number}>;
export type D07JointPort=Readonly<{
 /** Exact reviewed V/S replacement, never raw client readiness or a suffix. */
 mounted:()=>boolean;
 /** True only for the current same-domain server-owned, admitted body. */
 current:(contact:Contact)=>boolean;
 /** Original valve/socket reach, aim and support on the actual mounted floor. */
 atValve:(contact:Contact,side:'south'|'north')=>boolean;
 /** Read/operate authoritative game pressure, not a client estimate. */
 balance:(contact:Contact,now:number)=>PressureReceipt|undefined;
 pressureStillValid:(receipt:PressureReceipt,contact:Contact,now:number)=>boolean;
 /** Actual swept occupied-body collision for this exact incremental motion. */
 sweepClear:(before:Pair,after:Pair)=>boolean;
 /** True only for an ordinary server-accepted sweep through the mounted opening. */
 acceptedSweep:(previous:Contact,current:Contact)=>boolean;
}>;
const finite=(p:Point)=>[p.east,p.north,p.height].every(Number.isFinite);
const dist=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const validTime=(now:number)=>Number.isFinite(now)&&now>=0;
const initial=():State=>({phase:'sealed',left:0,right:0,revision:0,northReached:false,southReached:false});

export function createD07CanonicalJoint(port:D07JointPort){
 let s=initial(),pressure:PressureReceipt|undefined,receipt:CrossingReceipt|undefined;
 let motionAt=-Infinity,originSeen=false,passed=false;
 const same=(c:Contact)=>s.owner===c.principal&&s.domainRevision===c.revision;
 const current=(c:Contact,now:number)=>port.mounted()&&validTime(now)&&
  c.domain===d07CanonicalJoint.domain&&c.grounded&&finite(c.foot)&&Number.isSafeInteger(c.revision)&&c.revision>=0&&
  Number.isFinite(c.acceptedAt)&&now>=c.acceptedAt&&now-c.acceptedAt<=d07CanonicalJoint.freshnessMs&&port.current(c);
 const commit=(next:Partial<State>)=>{s=Object.freeze({...s,...next,revision:s.revision+1});};
 const pair=():Pair=>({left:s.left,right:s.right});
 function balance(c:Contact,now:number){
  if(!current(c,now)||!['sealed','balanced'].includes(s.phase)||s.left!==0||s.right!==0)return false;
  const direction=port.atValve(c,'south')?'northbound':port.atValve(c,'north')?'southbound':undefined;if(!direction)return false;
  if(s.phase==='balanced'&&!same(c)&&now-(s.balancedAt??now)<=d07CanonicalJoint.freshnessMs)return false;
  const r=port.balance(c,now);
  if(!r||r.principal!==c.principal||r.domainRevision!==c.revision||!validTime(r.balancedAt)||
     r.balancedAt>now||now-r.balancedAt>d07CanonicalJoint.freshnessMs||!port.pressureStillValid(r,c,now))return false;
  pressure=Object.freeze({...r});receipt=undefined;originSeen=false;passed=false;
  commit({phase:'balanced',owner:c.principal,domainRevision:c.revision,balancedAt:r.balancedAt,direction,northReached:false,southReached:false});
  return true;
 }
 function open(c:Contact,now:number){
  if(!current(c,now)||!same(c)||s.phase!=='balanced'||!port.atValve(c,s.direction==='southbound'?'north':'south')||!pressure||
     now-pressure.balancedAt>d07CanonicalJoint.freshnessMs||!port.pressureStillValid(pressure,c,now))return false;
  motionAt=now;commit({phase:'opening'});return true;
 }
 function close(c:Contact,now:number){
  if(!current(c,now)||!same(c)||s.phase!=='open'||!(s.direction==='southbound'?s.southReached:s.northReached)||!port.atValve(c,s.direction==='southbound'?'south':'north'))return false;
  motionAt=now;commit({phase:'closing'});return true;
 }
 /** One original logical leaf increment, never catch up by a wider sweep. */
 function tick(c:Contact|undefined,now:number){
  if(!port.mounted()||!validTime(now)||!['opening','closing'].includes(s.phase)||now-motionAt<d07CanonicalJoint.stepMs)return false;
  const orphan=s.phase==='closing'&&s.owner===undefined;
  if(!orphan&&(!c||!current(c,now)||!same(c)))return false;
  const before=pair(),n=d07CanonicalJoint.stepsPerLeaf;
  const opening=s.phase==='opening';
  // pressure is renewed by the real host, not an extended stale balance click.
  if(opening&&(!c||!pressure||!port.pressureStillValid(pressure,c,now)))return false;
  const after=opening?(before.left<n?{left:before.left+1,right:before.right}:{left:before.left,right:before.right+1}):
    (before.right>0?{left:before.left,right:before.right-1}:{left:before.left-1,right:before.right});
  if(after.left<0||after.right<0||after.left>n||after.right>n||!port.sweepClear(before,after))return false;
  motionAt=now;
  const done=opening?after.left===n&&after.right===n:after.left===0&&after.right===0;
  if(!done){commit(after);return true;}
  if(opening){commit({...after,phase:'open'});return true;}
  const owner=s.owner,domainRevision=s.domainRevision;
  pressure=undefined;commit({...after,phase:'sealed',balancedAt:undefined});
  if(owner!==undefined&&domainRevision!==undefined&&s.direction==='northbound'&&s.northReached&&passed)receipt=Object.freeze({principal:owner,domainRevision,sealedRevision:s.revision});
  return true;
 }
 function observeAcceptedSweep(previous:Contact,next:Contact,now:number){
  if(s.phase!=='open'||!current(next,now)||!same(previous)||!same(next)||
     previous.domain!==d07CanonicalJoint.domain||!previous.grounded||!finite(previous.foot)||
     !Number.isFinite(previous.acceptedAt)||previous.acceptedAt>next.acceptedAt||!port.acceptedSweep(previous,next)||
     dist(previous.foot,next.foot)>.7)return false;
  // The exact original route witnesses at N294/298 bracket the actual
  // canonical N296 joint. No teleport, unsupported foot or copied ledger.
  const southbound=s.direction==='southbound';
  if(southbound?previous.foot.north>d07CanonicalJoint.north:previous.foot.north<d07CanonicalJoint.north)originSeen=true;
  if(originSeen&&(southbound?
     previous.foot.north>=d07CanonicalJoint.north&&next.foot.north<d07CanonicalJoint.north:
     previous.foot.north<=d07CanonicalJoint.north&&next.foot.north>d07CanonicalJoint.north))passed=true;
  if(passed&&(southbound?next.foot.north<=d07CanonicalJoint.southWitnessN&&!s.southReached:next.foot.north>=d07CanonicalJoint.northWitnessN&&!s.northReached)){
   commit(southbound?{southReached:true}:{northReached:true});return true;
  }
  return false;
 }
 /** Actual host disconnection cancels authority; close only by occupied-body sweep. */
 function ownerDisconnected(principal:string,now:number){
  if(s.owner!==principal||!validTime(now))return false;
  pressure=undefined;receipt=undefined;originSeen=false;passed=false;
  motionAt=now;commit({phase:s.left||s.right?'closing':'sealed',owner:undefined,domainRevision:undefined,balancedAt:undefined,direction:undefined,northReached:false,southReached:false});return true;
 }
 /** A downstream dock still needs its own real admission; never transfer here. */
 function sealedNorthReceipt(c:Contact,now:number):CrossingReceipt|undefined{
  if(!current(c,now)||!same(c)||s.phase!=='sealed'||s.left!==0||s.right!==0||!receipt||
     receipt.principal!==c.principal||receipt.domainRevision!==c.revision||receipt.sealedRevision!==s.revision)return;
  return {...receipt};
 }
 return {snapshot:()=>({...s}),balance,open,close,tick,observeAcceptedSweep,ownerDisconnected,sealedNorthReceipt};
}