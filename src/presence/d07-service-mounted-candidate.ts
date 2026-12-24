/** Compose reviewed service route with the canonical intake, using the same
 * accepted server contact and bounded walking/sweep policy. */
import type {D07Contact} from './d07-canonical-joint.js';
import type {createMountedD07Candidate} from './d07-mounted-candidate.js';
import type {createD07SourceHost} from './d07-approach-source-host.js';
import {createD07ServiceAirlock} from './d07-service-airlock-candidate.js';
import {d07ServiceGates,readD07ServicePacket,type ServiceGate} from '../shared/world-v4/space/d07-service-wire.js';
import {d07ServiceRegion,d07FleetSpineRegion,d07ServiceRouteFloor,d07ServiceRouteBodyBlocked,type D07ServiceVerified} from '../shared/world-v4/space/d07-service-route-support.js';
import type {D07Body} from '../shared/world-v4/space/d07-joint-geometry.js';
type Foot={east:number;north:number;height:number};
type Geometry=Pick<ReturnType<typeof createD07SourceHost>,'stand'|'step'>;
const good=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
export function composeD07ServiceGeometry(v:D07ServiceVerified,approach:Geometry,readStep:(id:string)=>number,fullPortSpine=false):Geometry{
 const stand=(p:Foot)=>{
  if(!good(p))return null;
  if(!d07ServiceRegion(p,fullPortSpine))return approach.stand(p);
  const h=d07ServiceRouteFloor(v,p.east,p.north,p.height,.025,.28);
  if(typeof h!=='number'||d07ServiceRouteBodyBlocked(v,readStep,{...p,height:h,radius:.28,bodyHeight:1.8}))return null;
  return {...p,height:h};
 };
 function step(from:Foot,to:Foot,original:(a:Foot,b:Foot)=>Foot|undefined):Foot|null|undefined{
  if(!good(from)||!good(to))return null;
  if(!d07ServiceRegion(from,fullPortSpine)&&!d07ServiceRegion(to,fullPortSpine))return approach.step(from,to,original);
  const len=Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height);
  if(len>.7+1e-9)return null;
  const start=stand(from);if(start===null)return null;let p=start??from;
  const count=Math.max(1,Math.ceil(len/.15));
  for(let i=1;i<=count;i++){
   const next={east:from.east+(to.east-from.east)*i/count,north:from.north+(to.north-from.north)*i/count,height:p.height};
   const s=stand(next);if(s===null)return null;
   if(s===undefined){const o=original(p,next);if(!o||!good(o))return null;p=o;}else p=s;
  }
  return Math.abs(p.height-to.height)<=.025?p:null;
 }
 return {stand,step};
}
type Host=Readonly<{mounted:()=>boolean;fullPortSpine?:boolean;durableReturnFoot?:(id:string)=>{domain:string;revision:number;foot?:Foot}|undefined;originalReturnAllowed?:(c:D07Contact)=>boolean;context:(id:string)=>D07Contact|undefined;now:()=>number;bodies:()=>readonly D07Body[];yaw:(id:string)=>number|undefined}>;
const equal=(a:D07Contact,b:D07Contact)=>a.principal===b.principal&&a.domain===b.domain&&a.revision===b.revision&&a.grounded===b.grounded&&a.acceptedAt===b.acceptedAt&&a.foot.east===b.foot.east&&a.foot.north===b.foot.north&&a.foot.height===b.foot.height;
export function createMountedD07ServiceCandidate(v:D07ServiceVerified,canonical:ReturnType<typeof createMountedD07Candidate>,host:Host){
 let r:ReturnType<typeof createD07ServiceAirlock>;
 const geometry=composeD07ServiceGeometry(v,canonical.geometry,id=>r?.step(id)??0,host.fullPortSpine===true);
 const atGate=(c:D07Contact,g:ServiceGate,side:'south'|'north')=>{
  const yaw=host.yaw(c.principal);
  return yaw!==undefined&&Math.cos(yaw-(side==='south'?0:Math.PI))>=Math.cos(.45)&&Math.abs(c.foot.height+6)<=.035&&
   Math.hypot(c.foot.east-256,c.foot.north-d07ServiceGates[g][side])<=.27&&geometry.stand(c.foot)!=null;
 };
 let pressure:{principal:string;domainRevision:number;gate:ServiceGate;at:number}|undefined;
 r=createD07ServiceAirlock(v,{...host,current:c=>{const q=host.context(c.principal);return !!q&&equal(c,q);},
  sealedCanonical:(id,rev)=>canonical.sealedNorthReceipt(id,rev),
  returnAllowed:c=>{
   if(geometry.stand(c.foot)==null)return false;
   if(canonical.sealedNorthReceipt(c.principal,c.revision))return true;
   // A restarted naturally admitted visitor may return through the service
   // side from an actual durable north checkpoint, never gain a new forward
   // sealed-port receipt or enter any neighboring branch.
   const cp=host.durableReturnFoot?.(c.principal),p=cp?.foot;
   return host.originalReturnAllowed?.(c)===true&&cp?.domain==='weiyang-hub'&&cp.revision===c.revision&&!!p&&
    [p.east,p.north,p.height].every(Number.isFinite)&&p.north>=320.5&&p.north<=449&&p.height>=-6.22&&p.height<=-5.75&&
    (Math.abs(p.east-256)<=20.0||host.fullPortSpine===true&&d07FleetSpineRegion(p)&&geometry.stand(p)!=null)&&c.foot.north>=320.5;
  },
  atGate,balance(c,gate,at){pressure={principal:c.principal,domainRevision:c.revision,gate,at};return {...pressure};},
  pressureValid:(p,c)=>!!pressure&&p.principal===pressure.principal&&p.domainRevision===pressure.domainRevision&&p.gate===pressure.gate&&p.at===pressure.at&&p.principal===c.principal&&p.domainRevision===c.revision,
  acceptedSweep:(a,b)=>!!geometry.step(a.foot,b.foot,()=>undefined),
 });
 function action(id:string,revision:number,raw:unknown){const c=host.context(id);return !!c&&c.revision===revision&&geometry.stand(c.foot)!=null&&r.action(c,raw);}
 function packet(id:string,revision:number){
  const c=host.context(id);if(!host.mounted()||!c||c.domain!=='weiyang-hub'||c.revision!==revision)return;
  const s=r.snapshot(),offer=r.offer(c);return readD07ServicePacket({domain:'weiyang-hub',domainRevision:revision,revision:s.revision,phase:s.phase,gate:s.gate??null,steps:s.steps,
    offer:offer?{...offer,expectedRevision:s.revision}:null,actuating:r.owner()===id&&(s.phase==='opening'||s.phase==='closing')});
 }
 function tick(){const owner=r.owner(),c=owner?host.context(owner):undefined;if(owner&&!c)r.disconnect(owner);return r.tick(c);}
 return {geometry,sourceStep:(leafId:string)=>r.step(leafId),action,packet,tick,observeAccepted:r.observeAccepted,disconnect:r.disconnect,sealedPortReceipt:r.sealedPortReceipt};
}
