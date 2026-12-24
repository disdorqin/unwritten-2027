/** Future single-near-berth selection. Empty releases by default; no main
 * route wiring and no implicit entitlement from source asset possession. */
import {d09HatchPose,d09Ships,type D09Ship} from './d09-hatch-geometry.js';
import {d07ServiceRouteFloor,d07ServiceRouteBodyBlocked,type D07ServiceVerified} from './d07-service-route-support.js';
type Contact=Readonly<{principal:string;domain:string;revision:number;grounded:boolean;acceptedAt:number;foot:{east:number;north:number;height:number}}>;
type Host=Readonly<{now:()=>number;context:(principal:string)=>Contact|undefined;released?:ReadonlySet<D09Ship>;
  originalDockAllowed:(contact:Contact,ship:D09Ship)=>boolean;serviceStep:(leafId:string)=>number}>;
/** Candidate selection only; load exactly this ship, not all model packages.
 * The actual server-owned accepted foot must be on the original spine by its
 * berth. A client ship name or the position of an unfinished stream cannot
 * choose it. The host is responsible for safe retirement of a prior berth. */
export function selectD09NearShip(service:D07ServiceVerified,host:Host,principal:string):D09Ship|undefined{
 const c=host.context(principal),now=host.now();
 if(!c||c.principal!==principal||c.domain!=='weiyang-hub'||!c.grounded||!Number.isSafeInteger(c.revision)||c.revision<0||
   ![c.acceptedAt,now,c.foot.east,c.foot.north,c.foot.height].every(Number.isFinite)||now<c.acceptedAt||now-c.acceptedAt>2000)return;
 const f=c.foot,h=d07ServiceRouteFloor(service,f.east,f.north,f.height,.025,.28);
 if(typeof h!=='number'||Math.abs(h-f.height)>.025||d07ServiceRouteBodyBlocked(service,host.serviceStep,{...f,height:h,radius:.28,bodyHeight:1.8}))return;
 const near=d09Ships.filter(ship=>host.released?.has(ship)&&
   Math.hypot(f.east-(d09HatchPose(ship,0).leaf.position[0]+.85),f.north-422)<=.45&&host.originalDockAllowed(c,ship));
 return near.length===1?near[0]:undefined;
}
export type D09ShipPacket=Readonly<{domain:'weiyang-hub';domainRevision:number;ship:D09Ship;phase:'closed'|'opening'|'open'|'closing';step:number;revision:number;offer:'open'|'close'|null;actuating:boolean}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nat=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
/** Explicit selection binds the one staged leaf. No generic packet is
 * dispatched by the current expedition-only production candidate. */
export function readD09ShipPacket(v:unknown,selected:D09Ship):D09ShipPacket|undefined{
 if(!object(v)||!d09Ships.includes(selected)||Object.keys(v).sort().join(',')!=='actuating,domain,domainRevision,offer,phase,revision,ship,step'||v.domain!=='weiyang-hub'||v.ship!==selected||
   !nat(v.domainRevision)||!nat(v.revision)||!nat(v.step)||v.step>20||typeof v.actuating!=='boolean')return;
 const {phase,step,offer,actuating}=v;
 if(phase==='closed'?step!==0:phase==='open'?step!==20:phase==='opening'?step===20:phase==='closing'?step===0:true)return;
 if(offer!==null&&(offer==='open'?phase!=='closed':offer==='close'?phase!=='open':true)||actuating&&phase!=='opening'&&phase!=='closing')return;
 return {domain:'weiyang-hub',domainRevision:v.domainRevision,ship:selected,phase,step,revision:v.revision,offer,actuating} as D09ShipPacket;
}
