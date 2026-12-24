/** Standalone host-side D07 adapter for a future exact candidate mount.
 * Default production publisher/router does not install it yet.
 */
import {createD07CanonicalJoint,type D07JointPort} from './d07-canonical-joint.js';
import {createD07SourceHost} from './d07-approach-source-host.js';
import {isVerifiedD07Candidate,type D07VerifiedCandidate} from '../shared/world-v4/space/d07-verified-candidate.js';
import {readD07JointIntent,readD07JointPacket,type D07Action} from '../shared/world-v4/space/d07-joint-wire.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Contact=Parameters<D07JointPort['current']>[0];
type Host=Pick<D07JointPort,'mounted'|'atValve'|'balance'|'pressureStillValid'|'acceptedSweep'>&Readonly<{
 context:(principal:string)=>Contact|undefined;
 bodies:()=>readonly D07Body[];
 now:()=>number;
}>;
const identical=(a:Contact,b:Contact)=>a.principal===b.principal&&
 a.domain===b.domain&&a.revision===b.revision&&a.grounded===b.grounded&&a.acceptedAt===b.acceptedAt&&
 a.foot.east===b.foot.east&&a.foot.north===b.foot.north&&a.foot.height===b.foot.height;
export function createMountedD07Candidate(v:D07VerifiedCandidate,host:Host){
 if(!isVerifiedD07Candidate(v))throw Error('D07 candidate lacks exact V/S proof');
 // Two ports share one committed pair; no route or state from client messages.
 let runtime:ReturnType<typeof createD07CanonicalJoint>;
 const geometry=createD07SourceHost(v,()=>runtime?.snapshot());
 runtime=createD07CanonicalJoint({...host,current:c=>{
   const q=host.context(c.principal);
   return !!q&&identical(q,c);
  },sweepClear:(before,after)=>geometry.sweepClear(before,after,host.bodies())});
 const ready=(id:string,revision:number)=>{
  const c=host.context(id),now=host.now();
  if(!host.mounted()||!c||c.principal!==id||c.domain!=='weiyang-hub'||c.revision!==revision||!c.grounded||
     !Number.isFinite(now)||!Number.isFinite(c.acceptedAt)||now<c.acceptedAt||now-c.acceptedAt>2000||geometry.stand(c.foot)==null)return;
  return {c,now};
 };
 function action(id:string,revision:number,raw:unknown){
  const a=readD07JointIntent(raw),p=ready(id,revision);if(!a||!p||a.expectedRevision!==runtime.snapshot().revision)return false;
  return a.action==='balance'?runtime.balance(p.c,p.now):a.action==='open'?runtime.open(p.c,p.now):runtime.close(p.c,p.now);
 }
 function packet(id:string,revision:number){
  const p=host.context(id),s=runtime.snapshot();
  if(!host.mounted()||!p||p.domain!=='weiyang-hub'||p.revision!==revision)return;
  const r=ready(id,revision),same=s.owner===id&&s.domainRevision===revision;let offer:D07Action|undefined;
  if(r){
   if((s.phase==='sealed'||s.phase==='balanced'&&(same||r.now-(s.balancedAt??r.now)>2000))&&(host.atValve(r.c,'south')||host.atValve(r.c,'north')))offer='balance';
   if(s.phase==='balanced'&&same&&r.now-(s.balancedAt??-Infinity)<=2000&&host.atValve(r.c,s.direction==='southbound'?'north':'south'))offer='open';
   if(s.phase==='open'&&same&&(s.direction==='southbound'?s.southReached:s.northReached)&&host.atValve(r.c,s.direction==='southbound'?'south':'north'))offer='close';
  }
  return readD07JointPacket({domain:'weiyang-hub',domainRevision:revision,revision:s.revision,phase:s.phase,left:s.left,right:s.right,...(offer?{offer}:{}),...(same&&(s.phase==='opening'||s.phase==='closing')?{actuating:true}:{})});
 }
 function tick(){
  const s=runtime.snapshot(),now=host.now(),raw=s.owner&&host.context(s.owner),c=raw&&geometry.stand(raw.foot)!=null?raw:undefined;
  if(s.owner&&!c&&s.phase!=='sealed')runtime.ownerDisconnected(s.owner,now);
  return runtime.tick(c||undefined,now);
 }
 function observeAccepted(previous:Contact,next:Contact){return runtime.observeAcceptedSweep(previous,next,host.now());}
 function disconnect(id:string){return runtime.ownerDisconnected(id,host.now());}
 function sealedNorthReceipt(id:string,revision:number){
  const c=host.context(id),now=host.now();
  // Downstream authorization reads the real accepted same-domain contact,
  // not the canonical joint's local floor region or a recursive dock query.
  return c&&c.principal===id&&c.revision===revision?runtime.sealedNorthReceipt(c,now):undefined;
 }
 return {geometry,action,packet,tick,observeAccepted,disconnect,sealedNorthReceipt};
}