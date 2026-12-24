/** Candidate D09 source geometry composition. It is separate from the
 * game wire/admission until the native streamed berth is verified. */
import type {D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import {d09ExpeditionRegion,d09ExpeditionFloor,d09ExpeditionBodyBlocked} from '../shared/world-v4/space/d09-expedition-support.js';
import {d09HatchPose,type D09Verified} from '../shared/world-v4/space/d09-hatch-geometry.js';
import type {D07ServiceVerified} from '../shared/world-v4/space/d07-service-route-support.js';
import type {createD07SourceHost} from './d07-approach-source-host.js';
import {createD09HatchCandidate} from './d09-hatch-candidate.js';
import type {D07Contact} from './d07-canonical-joint.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Foot={east:number;north:number;height:number};
type Geometry=Pick<ReturnType<typeof createD07SourceHost>,'stand'|'step'>;
type Receipt={principal:string;domainRevision:number;sealedRevision:number};
const good=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
export function composeD09ExpeditionGeometry(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,service:Geometry,readStep:()=>number):Geometry{
 // Keep the current service floor and outer pressure leaf as owner up to E260.3.
 const region=(p:Foot)=>p.east>260.3&&d09ExpeditionRegion(v,p);
 function stand(p:Foot){
  if(!good(p))return null;if(!region(p))return service.stand(p);
  const f=d09ExpeditionFloor(v,s,p.east,p.north,p.height,.22,.28);
  return typeof f==='number'&&!d09ExpeditionBodyBlocked(v,h,readStep(),{...p,height:f,radius:.28,bodyHeight:1.8})?{...p,height:f}:null;
 }
 function step(from:Foot,to:Foot,original:(a:Foot,b:Foot)=>Foot|undefined):Foot|null|undefined{
  if(!good(from)||!good(to))return null;
  if(!region(from)&&!region(to))return service.step(from,to,original);
  const length=Math.hypot(to.east-from.east,to.north-from.north);if(length>.7+1e-9)return null;
  const begin=stand(from);if(!begin||Math.abs(begin.height-from.height)>.025)return null;
  let p=begin,n=Math.max(1,Math.ceil(length/.1));
  for(let i=1;i<=n;i++){const next={east:from.east+(to.east-from.east)*i/n,north:from.north+(to.north-from.north)*i/n,height:p.height};
   const q=stand(next);if(!q||Math.abs(q.height-p.height)>.22)return null;p=q;}
  // Existing mounted policy compares this source-derived final height against
  // the actual transmitted foot; never compare against its planar step input.
  return p;
 }
 return {stand,step};
}
type Host=Readonly<{mounted:()=>boolean;context:(id:string)=>D07Contact|undefined;now:()=>number;bodies:()=>readonly D07Body[];
 sealedCanonical:(id:string,revision:number)=>Receipt|undefined;sealedService:(c:D07Contact)=>Receipt|undefined;
 originalDockAllowed:(c:D07Contact)=>boolean;durableReturnFoot?:(id:string)=>Readonly<{domain:string;revision:number;foot?:Foot}>|undefined;yaw:(id:string)=>number|undefined}>;
export function createMountedD09ExpeditionCandidate(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,service:Geometry,host:Host){
 let r:ReturnType<typeof createD09HatchCandidate>;
 const geometry=composeD09ExpeditionGeometry(v,h,s,service,()=>r?.snapshot('expedition')?.step??0);
 const plane=d09HatchPose('expedition',0).leaf.position[1];
 const atHatch=(c:D07Contact)=>{
  const y=host.yaw(c.principal);if(y===undefined||!geometry.stand(c.foot))return false;
  const near=(p:readonly number[],yaw:number)=>Math.hypot(c.foot.east-p[0]!,c.foot.north-p[1]!)<=.45&&Math.cos(y-yaw)>=Math.cos(.45);
  return near(v.approach,0)||near(v.inside,Math.PI);
 };
 r=createD09HatchCandidate(h,{mounted:ship=>ship==='expedition'&&host.mounted(),
  context:host.context,now:host.now,bodies:host.bodies,sealedD07:host.sealedCanonical,serviceSealed:(id,rev)=>{const c=host.context(id);return c?.revision===rev?host.sealedService(c):undefined;},
  dockAllowed:(c,ship)=>ship==='expedition'&&host.originalDockAllowed(c)&&geometry.stand(c.foot)!=null,
  atOriginalHatch:(c,ship)=>ship==='expedition'&&atHatch(c),
  durableReturnAllowed:(c,ship)=>{
   if(ship!=='expedition'||!host.originalDockAllowed(c)||c.foot.north<plane+.28||
      Math.hypot(c.foot.east-v.inside[0],c.foot.north-v.inside[1])>.45)return false;
   const saved=host.durableReturnFoot?.(c.principal);
   // This is a server-owned, same-principal durable checkpoint. The actual
   // previously accepted foot must have cleared the hatch on its inside.
   return !!saved?.foot&&saved.domain===c.domain&&saved.revision===c.revision&&saved.foot.north>=plane+.28&&
     d09ExpeditionRegion(v,saved.foot)&&!!geometry.stand(saved.foot);
  }});
 // A physically open public leaf does not authorize another visitor.
 // The current mounted motion host must call this before accepting a foot
 // across the exact leaf plane, in addition to ordinary support.
 function permitsStep(id:string,revision:number,from:Foot,to:Foot){
  if(Math.abs(from.east-274)>.8&&Math.abs(to.east-274)>.8)return true;
  const crossed=from.north<=plane&&to.north>plane||from.north>=plane&&to.north<plane;
  return !crossed||r.canTraverse(id,revision,'expedition',to.north>from.north?'in':'out');
 }
 /** Same read-only standing-foot port as fleet, for isolated single
  * expedition candidate. X01 owns the separate actual seat action. */
 function cockpitReady(id:string,revision:number){
  const c=host.context(id),now=host.now(),gate=r.snapshot('expedition'),cp=host.durableReturnFoot?.(id),saved=cp?.foot;
  if(!host.mounted()||!c||c.principal!==id||c.domain!=='weiyang-hub'||c.revision!==revision||!c.grounded||
     !Number.isFinite(c.acceptedAt)||now<c.acceptedAt||now-c.acceptedAt>2000||!host.originalDockAllowed(c)||
     !gate||gate.phase!=='closed'||gate.step!==0||cp?.domain!==c.domain||cp.revision!==revision||!saved||saved.north<plane+.28||
     !d09ExpeditionRegion(v,saved)||!geometry.stand(saved))return;
  for(const proof of [host.sealedCanonical(id,revision),host.sealedService(c)])if(!proof||proof.principal!==id||proof.domainRevision!==revision||
     !Number.isSafeInteger(proof.sealedRevision)||proof.sealedRevision<0)return;
  const seat=v.route.at(-1),f=c.foot,stand=geometry.stand(f);
  if(!seat||Math.abs(seat[0]-274.92)>1e-8||Math.abs(seat[1]-448.53)>1e-8||!stand||
     Math.hypot(f.east-seat[0],f.north-seat[1])>.18||Math.abs(stand.height-f.height)>.025)return;
  return {ship:'expedition' as const,epoch:0,domainRevision:revision,foot:{...f}};
 }
 function packet(id:string,revision:number){
  const c=host.context(id),s=r.snapshot('expedition');if(!host.mounted()||!c||c.revision!==revision||!s)return;
  return {domain:'weiyang-hub' as const,domainRevision:revision,ship:'expedition' as const,...s,offer:r.offer(id,revision,'expedition')??null,actuating:r.actuating(id,revision,'expedition')};
 }
 return {geometry,packet,cockpitReady,action:(id:string,rev:number,intent:unknown)=>r.action(id,rev,intent),tick:()=>r.tick('expedition'),disconnect:r.disconnect,permitsStep,snapshot:()=>r.snapshot('expedition')};
}
