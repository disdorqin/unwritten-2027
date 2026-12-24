/** Server-owned admission boundary for ONE exact C aperture source. Nothing
 * here publishes a V/S owner or registers the proposed independent chart.
 * Owner receipts come from the trusted mounted-host transaction, never wire
 * messages, metadata flags, or the candidate source's own claims. */
import {isScopedApertureSource,type ScopedApertureSource,type CScopedFoot} from '../server/c-scoped-aperture-readiness.js';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from './world-domain-registry.js';
export type CScopedContact=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:CScopedFoot;fresh:boolean;connected:boolean;grounded?:boolean;acceptedAt?:number}>;
type CScopedCheckpoint=Readonly<{domain:string;revision:number;foot?:CScopedFoot;ride?:unknown;tourRail?:unknown}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const distance=(a:CScopedFoot,b:CScopedFoot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const finite=(p:CScopedFoot|undefined):p is CScopedFoot=>!!p&&[p.east,p.north,p.height].every(Number.isFinite);
const nearOld=(p:CScopedFoot,s:ScopedApertureSource)=>Math.hypot(p.east-s.oldSafeFoot.east,p.north-s.oldSafeFoot.north)<=.35&&Math.abs(p.height-s.oldSafeFoot.height)<=.035;
const idOk=(id:string)=>/^[a-f0-9]{32}$/.test(id);
export type CScopedMountedOwner=Readonly<{
 group:string;domainId:string;ownerChunk:string;envelopeSha256:string;registrySha256:string;
 sourceSupportSha256:string;oldVisualSha256:string;newVisualSha256:string;oldOwnerHash:string;newOwnerHash:string;sourceRevisionSha256:string;
 generation:number;phase:'on'|'drain'|'off';nativeOriginalVisualSha256:string;nativeOpenVisualSha256:string;
 originalOldVRetired:boolean;originalOldSRetired:boolean;exactSourceSelectorsApplied:boolean;
 candidateVReady:boolean;candidateSReady:boolean;nativeOpenVisualReady:boolean;noDuplicateCompanionV:boolean;scopedCompanionSReady:boolean;
 neighborFrontiersSealed:boolean;routeOnlyFence:boolean;
}>;
export type CScopedEntryReceipt=Readonly<{
 schemaVersion:1;group:string;principalId:string;domainId:string;domainRevision:number;generation:number;
 envelopeSha256:string;registrySha256:string;sourceRevisionSha256:string;newOwnerHash:string;
 enteredAt:number;
}>;
type OwnerReady={ready:true;owner:CScopedMountedOwner}|{ready:false;reason:string};
export function scopedApertureOwnerReadiness(s:ScopedApertureSource,o:CScopedMountedOwner|undefined):OwnerReady{
 if(!isScopedApertureSource(s))return {ready:false,reason:'unverified-source'};
 // An independent chart is only a proposal; current domain movement may
 // not cross an unencodable route, even if a V/S transaction exists.
 if(!s.currentWire.routeFits)return {ready:false,reason:'current-wire-unencodable'};
 if(!s.nativeOwnerPins)return {ready:false,reason:'native-open-visual-source-missing'};
 if(!o||o.phase==='off')return {ready:false,reason:'owner-not-mounted'};
 if(!['on','drain'].includes(o.phase)||!Number.isSafeInteger(o.generation)||o.generation<1||o.nativeOriginalVisualSha256!==s.nativeOwnerPins.original.sha256||o.nativeOpenVisualSha256!==s.nativeOwnerPins.open.sha256||
    !(['group','domainId','ownerChunk','envelopeSha256','registrySha256','sourceSupportSha256','oldVisualSha256','newVisualSha256','oldOwnerHash','newOwnerHash','sourceRevisionSha256'] as const).every(k=>o[k]===s[k]))
  return {ready:false,reason:'owner-identity-mismatch'};
 if(![o.originalOldVRetired,o.originalOldSRetired,o.exactSourceSelectorsApplied,o.candidateVReady,o.candidateSReady,o.nativeOpenVisualReady,o.noDuplicateCompanionV,o.scopedCompanionSReady,o.neighborFrontiersSealed].every(x=>x===true))
  return {ready:false,reason:'atomic-owner-replacement-incomplete'};
 // The enclosing room exceeds the existing domain even where the reviewed
 // centerline fits. A trusted route-only collision fence is mandatory.
 if(o.routeOnlyFence!==true)return {ready:false,reason:'reviewed-route-fence-missing'};
 return {ready:true,owner:o};
}
export type CScopedApertureHost=Readonly<{
 // Every port is a server-owned read/CAS over authenticated guest contact,
 // original arrival authority, exact mounted geometry and durable ledger.
 readOwner():CScopedMountedOwner|undefined;
 contact(principalId:string):CScopedContact|undefined;
 checkpoint(principalId:string):CScopedCheckpoint|undefined;
 originalContactAllowed(c:CScopedContact):boolean;
 originalEntrySupports(c:CScopedContact):boolean;
 mountedStepSupports(c:CScopedContact,from:CScopedFoot,to:CScopedFoot,owner:CScopedMountedOwner):boolean;
 readEntry(principalId:string):CScopedEntryReceipt|undefined;
 commitEntry(c:CScopedContact,receipt:CScopedEntryReceipt):boolean;
 clearEntry(c:CScopedContact,receipt:CScopedEntryReceipt):boolean;
 durableEntries():readonly CScopedEntryReceipt[];
}>;
const receiptMatches=(s:ScopedApertureSource,r:CScopedEntryReceipt|undefined,c:CScopedContact,o:CScopedMountedOwner)=>!!r&&r.schemaVersion===1&&r.group===s.group&&r.principalId===c.principalId&&r.domainId===s.domainId&&r.domainRevision===c.domainRevision&&r.generation===o.generation&&r.envelopeSha256===s.envelopeSha256&&r.registrySha256===s.registrySha256&&r.sourceRevisionSha256===s.sourceRevisionSha256&&r.newOwnerHash===s.newOwnerHash&&Number.isFinite(r.enteredAt);
function reviewedProgress(source:ScopedApertureSource,p:CScopedFoot){
 const route=source.worldRoute;
 // Published paths are physical out-and-back. Keep the forward polyline
 // through its farthest point; drain moves inward along that same route.
 let turn=1;for(let i=2;i<route.length;i++)if(distance(route[i]!,source.oldSafeFoot)>distance(route[turn]!,source.oldSafeFoot))turn=i;
 let best=Infinity,progress=0,base=0;
 for(let i=1;i<=turn;i++){
  const a=route[i-1]!,b=route[i]!,dx=b.east-a.east,dn=b.north-a.north,dy=b.height-a.height,l=Math.hypot(dx,dn,dy);
  if(!l)continue;const t=Math.max(0,Math.min(1,((p.east-a.east)*dx+(p.north-a.north)*dn+(p.height-a.height)*dy)/(l*l)));
  const h=a.height+dy*t,d=Math.hypot(p.east-a.east-dx*t,p.north-a.north-dn*t);
  if(d<best&&Math.abs(p.height-h)<=.05){best=d;progress=base+t*l;}
  base+=l;
 }
 return best<=.45?progress:undefined;
}
/** Scope is a temporary physical route, not a portal or inventory grant.
 * No live caller may use a source-only review as mount readiness. Retirement
 * must wait for durable entry receipts, including disconnected visitors. */
export function createScopedApertureAdmission(source:ScopedApertureSource,host:CScopedApertureHost){
 if(!isScopedApertureSource(source))throw Error('verified C source required');
 function current(id:string,now:number){
  if(!idOk(id)||!Number.isFinite(now))return;
  const c=host.contact(id);
  if(!c||c.principalId!==id||c.domainId!==source.domainId||!Number.isSafeInteger(c.domainRevision)||c.domainRevision<0||
     c.connected!==true||c.fresh!==true||c.grounded!==true||!finite(c.foot)||!Number.isFinite(c.acceptedAt)||now<c.acceptedAt!||now-c.acceptedAt!>2000)return;
  return c;
 }
 function durable(c:CScopedContact){
  const cp=host.checkpoint(c.principalId);
  return !!cp&&cp.domain===c.domainId&&cp.revision===c.domainRevision&&finite(cp.foot)&&distance(c.foot,cp.foot)<=.035&&!cp.ride&&!cp.tourRail;
 }
 const validReceipt=(receipt:CScopedEntryReceipt|undefined,c:CScopedContact,o:CScopedMountedOwner,now:number)=>receiptMatches(source,receipt,c,o)&&receipt!.enteredAt>=0&&receipt!.enteredAt<=now;
 function admit(id:string,now:number){
  try{
   const c=current(id,now),r=scopedApertureOwnerReadiness(source,host.readOwner());
   if(!c||!r.ready||r.owner.phase!=='on'||!nearOld(c.foot,source)||!durable(c)||!host.originalContactAllowed(c)||!host.originalEntrySupports(c))return false;
   const prior=host.readEntry(id);if(prior)return validReceipt(prior,c,r.owner,now);
   const receipt=Object.freeze({schemaVersion:1 as const,group:source.group,principalId:id,domainId:c.domainId,domainRevision:c.domainRevision,generation:r.owner.generation,envelopeSha256:source.envelopeSha256,registrySha256:source.registrySha256,sourceRevisionSha256:source.sourceRevisionSha256,newOwnerHash:source.newOwnerHash,enteredAt:now});
   // Gate opens only after a read-after-write CAS (not a transient browser
   // readiness or fabricated same-guest receipt).
   if(!host.commitEntry(c,receipt))return false;const recorded=host.readEntry(id);return validReceipt(recorded,c,r.owner,now)&&recorded!.enteredAt===now;
  }catch{return false;}
 }
 function permitsStep(id:string,from:CScopedFoot,to:CScopedFoot,now:number){
  try{
   const c=current(id,now),r=scopedApertureOwnerReadiness(source,host.readOwner());
   if(!c||!r.ready||!finite(from)||!finite(to)||distance(c.foot,from)>.035||distance(from,to)>.7+1e-9||
      !validReceipt(host.readEntry(id),c,r.owner,now)||!host.originalContactAllowed(c))return false;
   const wire=domains.get(source.domainId);if(!wire||!worldFootToPresenceLocal(wire,from)||!worldFootToPresenceLocal(wire,to))return false;
   const a=reviewedProgress(source,from),b=reviewedProgress(source,to);
   // A drain may only retreat along the already certified route. Do not
   // admit newly connected visitors, teleport them, or enlarge the old wire.
   if(a===undefined||b===undefined||r.owner.phase==='drain'&&b>a+.04)return false;
   return host.mountedStepSupports(c,from,to,r.owner)===true;
  }catch{return false;}
 }
 function releaseAtSource(id:string,now:number){
  try{
   const c=current(id,now),r=scopedApertureOwnerReadiness(source,host.readOwner()),receipt=host.readEntry(id);
   if(!c||!r.ready||!validReceipt(receipt,c,r.owner,now)||!nearOld(c.foot,source)||!durable(c)||!host.originalEntrySupports(c))return false;
   return host.clearEntry(c,receipt!)&&host.readEntry(id)===undefined;
  }catch{return false;}
 }
 function canRetire(){
  try{const r=scopedApertureOwnerReadiness(source,host.readOwner());return r.ready&&r.owner.phase==='drain'&&host.durableEntries().every(x=>x.group!==source.group);}
  catch{return false;}
 }
 return Object.freeze({admit,permitsStep,releaseAtSource,canRetire});
}
