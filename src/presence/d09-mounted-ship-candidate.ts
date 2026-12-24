/** Reusable source-only selected berth adapter. No default main-route wiring,
 * no implicit release. Reuses the four-ship authoritative hatch core. */
import type {D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import {d09ExpeditionRegion,d09ExpeditionFloor,d09ExpeditionBodyBlocked} from '../shared/world-v4/space/d09-expedition-support.js';
import {d09HatchPose,type D09Ship,type D09Verified} from '../shared/world-v4/space/d09-hatch-geometry.js';
import type {D07ServiceVerified} from '../shared/world-v4/space/d07-service-route-support.js';
import type {createD07SourceHost} from './d07-approach-source-host.js';
import {createD09HatchCandidate} from './d09-hatch-candidate.js';
import type {D07Contact} from './d07-canonical-joint.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Foot={east:number;north:number;height:number};
type Geometry=Pick<ReturnType<typeof createD07SourceHost>,'stand'|'step'>;
type Receipt={principal:string;domainRevision:number;sealedRevision:number};
const good=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
export function composeD09ShipGeometry(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,service:Geometry,readStep:()=>number,branchOnly=false):Geometry{
 // Keep the current service floor and outer pressure leaf as owner up to E260.3.
 const region=(p:Foot)=>(branchOnly?p.north>422.5&&Math.abs(p.east-v.centerE)<=1.5:v.centerE>256?p.east>260.3:p.east<251.7)&&d09ExpeditionRegion(v,p);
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
type Host=Readonly<{mounted:(ship:D09Ship)=>boolean;branchOnly?:boolean;released?:ReadonlySet<D09Ship>;context:(id:string)=>D07Contact|undefined;now:()=>number;bodies:()=>readonly D07Body[];
 sealedCanonical:(id:string,revision:number)=>Receipt|undefined;sealedService:(c:D07Contact)=>Receipt|undefined;
 originalDockAllowed:(c:D07Contact,ship:D09Ship)=>boolean;durableReturnFoot?:(id:string)=>Readonly<{domain:string;revision:number;foot?:Foot}>|undefined;yaw:(id:string)=>number|undefined}>;
export function createMountedD09ShipCandidate(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,service:Geometry,host:Host){
 const selected=v.ship;
 const released=()=>host.released?.has(selected)===true&&host.mounted(selected);
 let r:ReturnType<typeof createD09HatchCandidate>;
 const staged=composeD09ShipGeometry(v,h,s,service,()=>r?.snapshot(selected)?.step??0,host.branchOnly===true);
 const geometry:Geometry={stand:p=>released()?staged.stand(p):service.stand(p),step:(a,b,o)=>released()?staged.step(a,b,o):service.step(a,b,o)};
 const plane=d09HatchPose(selected,0).leaf.position[1];
 const atHatch=(c:D07Contact)=>{
  const y=host.yaw(c.principal);if(y===undefined||!geometry.stand(c.foot))return false;
  const near=(p:readonly number[],yaw:number)=>Math.hypot(c.foot.east-p[0]!,c.foot.north-p[1]!)<=.45&&Math.cos(y-yaw)>=Math.cos(.45);
  return near(v.approach,0)||near(v.inside,Math.PI);
 };
 r=createD09HatchCandidate(h,{mounted:ship=>ship===selected&&released(),
  context:host.context,now:host.now,bodies:host.bodies,sealedD07:host.sealedCanonical,serviceSealed:(id,rev)=>{const c=host.context(id);return c?.revision===rev?host.sealedService(c):undefined;},
  dockAllowed:(c,ship)=>ship===selected&&host.originalDockAllowed(c,selected)&&geometry.stand(c.foot)!=null,
  atOriginalHatch:(c,ship)=>ship===selected&&atHatch(c),
  durableReturnAllowed:(c,ship)=>{
   if(ship!==selected||!host.originalDockAllowed(c,selected)||c.foot.north<plane+.28||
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
  if(Math.abs(from.east-v.centerE)>.8&&Math.abs(to.east-v.centerE)>.8)return true;
  const crossed=from.north<=plane&&to.north>plane||from.north>=plane&&to.north<plane;
  return !crossed||r.canTraverse(id,revision,selected,to.north>from.north?'in':'out');
 }
 function packet(id:string,revision:number){
  const c=host.context(id),s=r.snapshot(selected);if(!released()||!c||c.revision!==revision||!s)return;
  return {domain:'weiyang-hub' as const,domainRevision:revision,ship:selected,...s,offer:r.offer(id,revision,selected)??null,actuating:r.actuating(id,revision,selected)};
 }
 function canRetire(){
  // Unless the future port has a separately owned spine, retain V/S
  // while ANY visitor still stands in this source-owned branch.
  return r.snapshot(selected)?.phase==='closed'&&host.bodies().every(b=>
    !(d09ExpeditionRegion(v,b)&&(host.branchOnly===true?b.north+b.radius>422.5&&Math.abs(b.east-v.centerE)<=1.5+b.radius:v.centerE>256?b.east+b.radius>260.3:b.east-b.radius<251.7)));
 }
 return {selected,geometry,packet,action:(id:string,rev:number,intent:unknown)=>r.action(id,rev,intent),tick:()=>r.tick(selected),disconnect:r.disconnect,permitsStep,snapshot:()=>r.snapshot(selected),canRetire};
}
