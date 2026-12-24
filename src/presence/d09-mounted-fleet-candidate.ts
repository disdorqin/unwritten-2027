import {readD19LandingReadyIntent} from '../shared/world-v4/space/d19-landing-wire.js';
import {createD19ThresholdStage} from './d19-threshold-stage.js';
import {readD19ThresholdReadyIntent} from '../shared/world-v4/space/d19-threshold-wire.js';
import type {D19ThresholdVerified} from '../shared/world-v4/space/d19-threshold-source.js';
/** Server-only single near berth coordinator. Fleet is opt-in at the isolated
 * host; no source load, branch support, or hatch grant exists by default.
 * The public spine is independently owned by the already reviewed D07 V/S. */
import {createMountedD09ShipCandidate} from './d09-mounted-ship-candidate.js';
import type {createD07SourceHost} from './d07-approach-source-host.js';
import type {D07Contact} from './d07-canonical-joint.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
import {d09HatchPose,d09Ships,type D09Ship,type D09Verified} from '../shared/world-v4/space/d09-hatch-geometry.js';
import {d09ExpeditionRegion,type D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import type {D07ServiceVerified} from '../shared/world-v4/space/d07-service-route-support.js';
import {selectD09NearShip} from '../shared/world-v4/space/d09-ship-selection.js';
import {createD09DynamicBerth,type D09DynamicResourcePort,type D09DynamicBody} from './d09-dynamic-berth.js';
import {readD09FleetIntent,readD09FleetPacket,type D09FleetPacket} from '../shared/world-v4/space/d09-fleet-wire.js';
type Foot={east:number;north:number;height:number};
type Geometry=Pick<ReturnType<typeof createD07SourceHost>,'stand'|'step'>;
type Receipt={principal:string;domainRevision:number;sealedRevision:number};
type Checkpoint=Readonly<{domain:string;revision:number;foot?:Foot}>;
type Host=Readonly<{
 mounted:()=>boolean;released:ReadonlySet<D09Ship>;now:()=>number;context:(id:string)=>D07Contact|undefined;
 /** Last accepted server record even after it ages. Never used for actions,
  * movement or selecting a new ship. No client-supplied presentation foot. */
 acceptedAnchor?:(id:string)=>D07Contact|undefined;
 /** Actual dynamic D19 provider; absent remains closed. */
 dynamicBerth?:D09DynamicResourcePort;prepareD19Selection?:(source:D09ExpeditionVerified)=>Promise<D09ExpeditionVerified>;retireD19Selection?:(source:D09ExpeditionVerified)=>void;retireD19StationaryDeck?:(readBodies:()=>readonly D09DynamicBody[]|undefined)=>boolean;dynamicBodies?:()=>readonly D09DynamicBody[]|undefined;
 /** Prior durable moving/finished berth, including after process restart. */
 expeditionOccupied?:()=>boolean;
 bodies:()=>readonly D07Body[];yaw:(id:string)=>number|undefined;
 sealedCanonical:(id:string,revision:number)=>Receipt|undefined;sealedService:(c:D07Contact)=>Receipt|undefined;
 originalDockAllowed:(c:D07Contact,ship:D09Ship)=>boolean;durableReturnFoot:(id:string)=>Checkpoint|undefined;
 /** Authoritative authenticated unchanged durable recovery; never synthesizes fresh. */
 durableRecovery?:(id:string)=>Checkpoint|undefined;
 serviceStep:(id:string)=>number;
 loadShip:(ship:D09Ship)=>Promise<D09ExpeditionVerified>;publishSource?:(value:D09ExpeditionVerified|undefined)=>void;
 thresholdSource?:D19ThresholdVerified;
}>;
type Near=ReturnType<typeof createMountedD09ShipCandidate>;
type Lease={ship:D09Ship;owner:string;revision:number;epoch:number;recover:boolean;anchor:Foot;anchorAt:number;holdUntil:number;state:'pending'|'ready';source?:D09ExpeditionVerified;runtime?:Near;threshold?:ReturnType<typeof createD19ThresholdStage>;thresholdReadyAt?:number;landingReadyAt?:number};
const resourceHoldMs=60_000;
const valid=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
const center=(ship:D09Ship)=>d09HatchPose(ship,0).leaf.position[0]+.85;
const branch=(p:Foot)=>valid(p)&&p.height>=-6.22&&p.height<=-5.75&&p.north>422.5&&p.north<=449&&p.east>=200.5&&p.east<=311.5;
const nearBranch=(p:Foot,ship:D09Ship)=>branch(p)&&Math.abs(p.east-center(ship))<=1.5;
const inside=(p:Foot,ship:D09Ship)=>nearBranch(p,ship)&&p.north>=d09HatchPose(ship,0).leaf.position[1]+.28;
const sameProof=(r:Receipt|undefined,c:D07Contact)=>!!r&&r.principal===c.principal&&r.domainRevision===c.revision&&Number.isSafeInteger(r.sealedRevision)&&r.sealedRevision>=0;
export function createMountedD09FleetCandidate(h:D09Verified,s:D07ServiceVerified,service:Geometry,host:Host){
 let epoch=0,current:Lease|undefined,loading:Promise<void>|undefined,failedUntil=0,expeditionDeparted=false;
 const dynamic=createD09DynamicBerth({provider:host.dynamicBerth,bodies:host.dynamicBodies,
  selection:(id,revision,selectedEpoch,lease)=>{const c=cockpitReady(id,revision),l=current,actual=x01DepartureLease(id,revision,selectedEpoch);return c?.epoch===selectedEpoch&&l?.source&&!expeditionDeparted&&actual&&JSON.stringify(actual)===JSON.stringify(lease)?{principal:id,revision,epoch:selectedEpoch,source:l.source}:undefined;},
  lockedSelection:r=>{const l=current,g=l?.runtime?.snapshot();return host.mounted()&&l?.ship==='expedition'&&l.owner===r.principal&&l.revision===r.domainRevision&&l.epoch===r.epoch&&l.state==='ready'&&g?.phase==='closed'&&g.step===0;},
  start:r=>{if(current?.epoch===r.epoch){current.threshold?.retire();current.thresholdReadyAt=undefined;}},
  finish:r=>{if(current?.epoch===r.epoch){expeditionDeparted=true;current=undefined;epoch++;host.publishSource?.(undefined);}}});
 const fresh=(id:string)=>{
  const c=host.context(id),now=host.now();
  return host.mounted()&&c&&c.principal===id&&c.domain==='weiyang-hub'&&c.grounded&&valid(c.foot)&&Number.isSafeInteger(c.revision)&&c.revision>=0&&
   Number.isFinite(c.acceptedAt)&&Number.isFinite(now)&&now>=c.acceptedAt&&now-c.acceptedAt<=2000?c:undefined;
 };
 const forward=(c:D07Contact,ship:D09Ship)=>host.released.has(ship)&&host.originalDockAllowed(c,ship)&&
  sameProof(host.sealedCanonical(c.principal,c.revision),c)&&sameProof(host.sealedService(c),c);
 const durableInside=(c:D07Contact,ship:D09Ship)=>{
  const cp=host.durableReturnFoot(c.principal),f=cp?.foot;
  return host.released.has(ship)&&host.originalDockAllowed(c,ship)&&cp?.domain===c.domain&&cp.revision===c.revision&&!!f&&inside(f,ship)&&inside(c.foot,ship);
 };
 const selected=(id:string)=>{
  const c=fresh(id);
  if(c){
   // A restart can load only a genuinely durable inside checkpoint;
   // absent the two volatile receipts it is return-only, never a forward grant.
   const recovery=d09Ships.filter(ship=>durableInside(c,ship));
   if(recovery.length===1)return {revision:c.revision,foot:c.foot,acceptedAt:c.acceptedAt,ship:recovery[0]!,recover:true};
   const ship=selectD09NearShip(s,{...host,originalDockAllowed:forward},id);
   return ship?{revision:c.revision,foot:c.foot,acceptedAt:c.acceptedAt,ship,recover:false}:undefined;
  }
  // Actual rejoin has no fresh pose until its original restored S is
  // mounted. Use ONLY an explicitly authenticated unchanged durable
  // checkpoint from the server, and only on the inside of one berth.
  const cp=host.mounted()&&host.durableRecovery?.(id),f=cp&&cp.foot;
  if(!cp||cp.domain!=='weiyang-hub'||!Number.isSafeInteger(cp.revision)||cp.revision<0||!f||!valid(f))return;
  const recovery=d09Ships.filter(ship=>host.released.has(ship)&&inside(f,ship));
  if(recovery.length===1)return {revision:cp.revision,foot:f,acceptedAt:-Infinity,ship:recovery[0]!,recover:true};
 };
 function resourceHold(l:Lease){
  const now=host.now(),c=host.acceptedAnchor?.(l.owner);
  // Fixed deadline from the original FRESH choice, no extension by idle
  // heartbeats. Connected, grounded actual accepted position and revision
  // must still be exact; any movement/disconnect ends this exception.
  return !l.recover&&host.mounted()&&host.released.has(l.ship)&&Number.isFinite(now)&&now<=l.holdUntil&&
   !!c&&c.principal===l.owner&&c.revision===l.revision&&c.domain==='weiyang-hub'&&c.grounded&&valid(c.foot)&&
   Number.isFinite(c.acceptedAt)&&c.acceptedAt>=l.anchorAt&&c.acceptedAt<=now&&
   c.foot.east===l.anchor.east&&c.foot.north===l.anchor.north&&c.foot.height===l.anchor.height;
 }
 function begin(id:string){
  if(current||loading||host.now()<failedUntil)return;
  const picked=selected(id);if(!picked)return;
  if(picked.ship==='expedition'){try{if(expeditionDeparted||host.expeditionOccupied?.())return;}catch{return;}}
  const {revision,ship,recover,foot,acceptedAt}=picked;
  const lease:Lease={ship,owner:id,revision,epoch:++epoch,recover,anchor:{...foot},anchorAt:acceptedAt,holdUntil:host.now()+resourceHoldMs,state:'pending'};
  current=lease;
  // Kick one read. Never await unbounded source parsing inside the global
  // presence tick and never retain a second source while this lease exists.
  loading=Promise.resolve().then(()=>host.loadShip(ship)).then(async source=>{
   if(current!==lease)return;
   const again=selected(id);
   if(source.ship!==ship||(!(again&&again.revision===lease.revision&&again.ship===ship&&again.recover===recover)&&!resourceHold(lease)))throw Error('D09 selection changed during pin');
   // Only the server-selected original expedition may mount D19. Both
   // resource leases are created before publishing the near selection.
   if(ship==='expedition'&&host.thresholdSource)lease.threshold=createD19ThresholdStage(source,host.thresholdSource,lease.epoch);
   let selectedSource=lease.threshold?.selected??source;
   if(ship==='expedition'&&lease.threshold&&host.prepareD19Selection){
    if(!host.dynamicBerth||!host.retireD19Selection)throw Error('D19 dynamic source owner absent');
    selectedSource=await host.prepareD19Selection(selectedSource);lease.source=selectedSource;
    const pinned=selected(id);
    if(current!==lease||!selectedSource.berth||(!(pinned&&pinned.revision===revision&&pinned.ship===ship&&pinned.recover===recover)&&!resourceHold(lease)))throw Error('D19 exact selection changed during dynamic V/S pin');
   }
   const runtime=createMountedD09ShipCandidate(selectedSource,h,s,service,{...host,branchOnly:true,
    mounted:q=>current===lease&&lease.state==='ready'&&q===ship&&host.mounted(),
    originalDockAllowed:(c,q)=>q===ship&&c.principal===lease.owner&&c.revision===lease.revision&&host.originalDockAllowed(c,q)});
   // Set readiness before querying the ready-gated runtime; revoke on any
   // mismatch. A durable recovery must stand on the actual newly pinned S.
   lease.source=selectedSource;lease.runtime=runtime;lease.state='ready';
   if(recover){const cp=host.durableReturnFoot(id);if(!cp?.foot||!runtime.geometry.stand(cp.foot)||(!again||!runtime.geometry.stand(again.foot)))throw Error('D09 recovered foot lacks real selected S');}
   host.publishSource?.(selectedSource);
  }).catch(()=>{
   if(lease.source?.berth)host.retireD19Selection?.(lease.source);
   lease.threshold?.retire();
   if(current===lease){current=undefined;epoch++;failedUntil=host.now()+2000;host.publishSource?.(undefined);}
  }).finally(()=>{loading=undefined;});
 }
 const stand=(p:Foot)=>branch(p)?dynamic.rejoinReservation()?null:current?.state==='ready'&&nearBranch(p,current.ship)?current.runtime!.geometry.stand(p)??null:null:service.stand(p);
 function step(a:Foot,b:Foot,o:(a:Foot,b:Foot)=>Foot|undefined):Foot|null|undefined{
  if(!valid(a)||!valid(b)||dynamic.rejoinReservation()&&(branch(a)||branch(b)))return null;
  if(!branch(a)&&!branch(b))return service.step(a,b,o);
  if(!current?.runtime||current.state!=='ready'||branch(a)&&!nearBranch(a,current.ship)||branch(b)&&!nearBranch(b,current.ship))return null;
  return current.runtime.geometry.step(a,b,o);
 }
 function eligibleLease(id:string,revision:number){
  const l=current,c=fresh(id);
  return l?.state==='ready'&&l.owner===id&&l.revision===revision&&c?.revision===revision&&host.released.has(l.ship)&&host.originalDockAllowed(c,l.ship)?{l,c}:undefined;
 }
 function permitsStep(id:string,revision:number,a:Foot,b:Foot){
  if(!dynamic.permitsStep(id,a,b))return false;
  if(!branch(a)&&!branch(b))return true;
  const p=eligibleLease(id,revision);
  if(!p){
   // The only stale contact allowed to establish fresh authority is an
   // unchanged stationary reaffirmation of the already authenticated
   // durable inside foot, now on verified S. No velocity or new position.
   const l=current;
   if(!l||l.state!=='ready'||l.owner!==id||l.revision!==revision||
      Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)>=1e-9||!l.runtime!.geometry.stand(a))return false;
   const cp=host.durableRecovery?.(id),f=cp?.foot;
   if(l.recover&&cp?.domain==='weiyang-hub'&&cp.revision===revision&&!!f&&inside(f,l.ship)&&
      Math.hypot(a.east-f.east,a.north-f.north,a.height-f.height)<=.015)return true;
   // An already accepted same-lease branch visitor can also reaffirm the
   // IDENTICAL quantized foot after a long frame. It is not permitted to
   // move, cross the hatch, initiate a selection or actuate while stale.
   const anchor=host.acceptedAnchor?.(id);
   return !!anchor&&anchor.principal===id&&anchor.domain==='weiyang-hub'&&anchor.revision===revision&&anchor.grounded&&
    Number.isFinite(anchor.acceptedAt)&&anchor.acceptedAt<=host.now()&&nearBranch(anchor.foot,l.ship)&&
    a.east===anchor.foot.east&&a.north===anchor.foot.north&&a.height===anchor.foot.height;
  }
  if(branch(a)&&!nearBranch(a,p.l.ship)||branch(b)&&!nearBranch(b,p.l.ship))return false;
  // A recovered visitor may walk back inside its selected ship to its
  // original hatch, but cannot originate a new branch entry from the spine.
  if(!branch(a)&&branch(b)&&!forward(p.c,p.l.ship))return false;
  return p.l.runtime!.permitsStep(id,revision,a,b);
 }
 /** Original D19 cockpit approach is a standing foot, not a seated
  * state. Only the actual selected forward visitor and closed hatch may
  * offer X01's separate authoritative seat action. Read-only, no CAS. */
 function cockpitReady(id:string,revision:number){
  const p=eligibleLease(id,revision);
  if(!p||p.l.ship!=='expedition'||p.l.recover||!forward(p.c,'expedition'))return;
  const cp=host.durableReturnFoot(id),saved=cp?.foot,gate=p.l.runtime!.snapshot(),f=p.c.foot;
  if(cp?.domain!==p.c.domain||cp.revision!==revision||!saved||!inside(saved,'expedition')||
     !gate||gate.phase!=='closed'||gate.step!==0||!p.l.runtime!.geometry.stand(saved))return;
  const seat=p.l.source?.route.at(-1);if(!seat||Math.abs(seat[0]-274.92)>1e-8||Math.abs(seat[1]-448.53)>1e-8)return;
  const stand=p.l.runtime!.geometry.stand(f);if(!stand||Math.hypot(f.east-seat[0],f.north-seat[1])>.18||Math.abs(stand.height-f.height)>.025)return;
  return {ship:'expedition' as const,epoch:p.l.epoch,domainRevision:revision,foot:{...f}};
 }
 function action(id:string,revision:number,raw:unknown){
  if(dynamic.locked())return false;
  const q=readD09FleetIntent(raw),p=eligibleLease(id,revision);
  if(!q||!p||q.ship!==p.l.ship||q.epoch!==p.l.epoch)return false;
  return p.l.runtime!.action(id,revision,{ship:q.ship,action:q.action,expectedRevision:q.expectedRevision});
 }
 /** Presentation readiness only; IDs are issued by this server stage, and
  * the active same-principal near lease and real accepted foot are rechecked.
  * A report alone may never create a resource, seat or departure right. */
 function acknowledgeD19Threshold(id:string,revision:number,raw:unknown){
  const a=readD19ThresholdReadyIntent(raw),p=eligibleLease(id,revision);
  if(!a||!p||p.l.ship!=='expedition'||!p.l.threshold?.matches(a))return false;
  p.l.thresholdReadyAt=host.now();return true;
 }
 function acknowledgeD19Landing(id:string,revision:number,raw:unknown){
  const a=readD19LandingReadyIntent(raw),p=eligibleLease(id,revision);
  if(!a||!p||p.l.ship!=='expedition'||!p.l.threshold?.matches(a)||!p.l.source||!('berth' in p.l.source)||!p.l.source.berth)return false;
  p.l.landingReadyAt=host.now();return true;
 }
 function dynamicPresentationReady(lease:Readonly<{generation:number;visualLease:string;supportLease:string}>){
  const l=current,ack=l?.landingReadyAt,at=host.now(),binding=l?.threshold?.binding;
  return !!l&&l.state==='ready'&&l.ship==='expedition'&&l.epoch===lease.generation&&!!l.source&&'berth' in l.source&&!!l.source.berth&&!!l.threshold?.active()&&binding?.visualLease===lease.visualLease&&binding?.supportLease===lease.supportLease&&ack!==undefined&&at>=ack&&at-ack<=3000;
 }
 function x01DepartureLease(id:string,revision:number,epoch:number){
  const p=eligibleLease(id,revision);
  if(!p||p.l.ship!=='expedition'||p.l.epoch!==epoch||p.l.recover||!inside(p.c.foot,p.l.ship)||!forward(p.c,p.l.ship)||!p.l.runtime?.geometry.stand(p.c.foot))return;
  const now=host.now(),ack=p.l.thresholdReadyAt;
  if(ack===undefined||!Number.isFinite(ack)||now<ack||now-ack>3000)return;
  return p.l.threshold?.lease();
 }
 function packet(id:string,revision:number):D09FleetPacket|undefined{
  const l=current;
  if(!l)return readD09FleetPacket({domain:'weiyang-hub',domainRevision:revision,epoch,ship:null,pending:false,ready:false,gate:null});
  if(l.state==='pending')return readD09FleetPacket({domain:'weiyang-hub',domainRevision:revision,epoch:l.epoch,ship:l.ship,pending:true,ready:false,gate:null});
  const state=l.runtime!.snapshot();if(!state)return;
  const personal=!dynamic.locked()&&id===l.owner&&revision===l.revision?l.runtime!.packet(id,revision):undefined;
  const gate=personal??{domain:'weiyang-hub',domainRevision:revision,ship:l.ship,...state,offer:null,actuating:false};
  const reserved=dynamic.rejoinReservation(),binding=l.threshold&&(l.threshold.active()||reserved?.epoch===l.epoch)?l.threshold.binding:undefined;
  return readD09FleetPacket({domain:'weiyang-hub',domainRevision:revision,epoch:l.epoch,ship:l.ship,pending:false,ready:true,gate,...(binding?{threshold:binding,...(l.source?.berth?{landing:true}:{})}:{})});
 }
 function tick(ids:readonly string[]){
  if(host.retireD19StationaryDeck){try{host.retireD19StationaryDeck(()=>host.dynamicBodies?.());}catch{/* incomplete occupancy retains actual static deck */}}
  const l=current;
  if(dynamic.locked())return;
  if(l?.state==='ready'){
   l.runtime!.tick();
   const cp=host.durableReturnFoot(l.owner),c=fresh(l.owner);
   const durable=cp?.domain==='weiyang-hub'&&cp.revision===l.revision&&!!cp.foot&&nearBranch(cp.foot,l.ship);
   const still=c?.revision===l.revision&&(nearBranch(c.foot,l.ship)||Math.hypot(c.foot.east-center(l.ship),c.foot.north-422)<=.65);
   // Never unload S beneath a connected accepted body or a persisted owner
   // still inside/approaching the original branch after disconnection.
   if(!durable&&!still&&!resourceHold(l)&&l.runtime!.canRetire()){if(l.source?.berth)host.retireD19Selection?.(l.source);l.threshold?.retire();current=undefined;epoch++;host.publishSource?.(undefined);}
  }
  if(!current&&!loading)for(const id of ids){begin(id);if(current)break;}
 }
 function disconnect(id:string){if(current?.owner===id){current.holdUntil=-Infinity;current.thresholdReadyAt=undefined;current.landingReadyAt=undefined;}current?.runtime?.disconnect(id);}
 return {geometry:{stand,step},packet,action,permitsStep,cockpitReady,x01DynamicBerth:dynamic,tick,disconnect,acknowledgeD19Threshold,acknowledgeD19Landing,dynamicPresentationReady,x01DepartureLease,settled:()=>loading??Promise.resolve(),selectedSource:()=>current?.state==='ready'?current.source:undefined};
}
