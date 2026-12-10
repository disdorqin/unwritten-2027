import {originalRailPassenger} from './original-tour-rail-passenger.js';
import {validOriginalTourTicket,type OriginalTourTicket} from '../../shared/world-v4/original-tour-ticket.js';
type Pose={east:number;north:number;height:number;yaw:number};
type CP=Readonly<{domain:string;revision:number;foot?:Pose;ride?:unknown;tourRail?:OriginalTourTicket}>;
type Foot=Readonly<{domainId:string;revision:number;foot:Pose;fresh:boolean;connected:boolean;grounded:boolean;busy:boolean}>;
type Clock=Parameters<typeof originalRailPassenger>[0];
type Ports<C extends CP>={
 checkpoint:()=>C|undefined; accepted:()=>Foot|undefined; wallMs:()=>number; newId:()=>string;
 certify:(e:number,n:number,h:number)=>boolean;
 // commitWalk and commitTicket MUST also update the active peer's checkpoint on success.
 commitWalk:(from:C,to:C)=>boolean;commitTicket:(from:C,to:C,live:()=>boolean)=>boolean;
};
export function originalTourHostSession<C extends CP>(clock:Clock,ports:Ports<C>){
 let lease:string|undefined;
 const ticket=(c:C|undefined)=>c?.domain==='town'&&validOriginalTourTicket(c.tourRail)&&
   c.revision===c.tourRail.revision&&!c.ride?c.tourRail:undefined;
 const validFoot=(p:Foot|undefined,c:C|undefined)=>!!p&&!!c&&p.connected&&p.fresh&&p.grounded&&!p.busy&&p.domainId==='town'&&c.domain==='town'&&p.revision===c.revision;
 const owns=()=>{const t=ticket(ports.checkpoint());return !!t&&lease===t.id;};
 const samePose=(a:Pose|undefined,b:Pose)=>!!a&&a.east===b.east&&a.north===b.north&&a.height===b.height&&a.yaw===b.yaw;
 const a=originalRailPassenger(clock,{
   foot(){const p=ports.accepted(),c=ports.checkpoint();return validFoot(p,c)&&p?{domainId:p.domainId,grounded:p.grounded,busy:!!(c?.ride||c?.tourRail),east:p.foot.east,north:p.foot.north,ground:p.foot.height}:undefined;},
   canStand:(e,n,h)=>ports.certify(e,n,h),owns,
   enter(){const p=ports.accepted();let c=ports.checkpoint();const stop=clock.currentStop;
     if(!stop||!p||!c||!validFoot(p,c)||c.ride||c.tourRail||!ports.certify(p.foot.east,p.foot.north,p.foot.height))return false;
     if(!samePose(c.foot,p.foot)){const next={...c,foot:{...p.foot}};if(!ports.commitWalk(c,next))return false;c=ports.checkpoint();if(!c||!samePose(c.foot,p.foot))return false;}
     const t={id:ports.newId(),stop:stop.id,revision:c.revision,boardedAt:ports.wallMs()};
     if(!validOriginalTourTicket(t)||!ports.commitTicket(c,{...c,tourRail:t},()=>{
       const live=ports.accepted();return validFoot(live,c)&&samePose(live?.foot,p.foot)&&clock.currentStop?.id===stop.id&&
       clock.canBoard(p.foot.east,p.foot.north,p.foot.height)?.id===stop.id&&ports.certify(p.foot.east,p.foot.north,p.foot.height);
     }))return false;lease=t.id;return true;
   },
   leave(g){const c=ports.checkpoint(),stop=clock.currentStop,p=ports.accepted();
     if(!owns()||!c?.foot||!stop||!p?.connected||p.domainId!=='town'||p.revision!==c.revision||p.busy)return false;
     const {tourRail:_,...base}=c,next={...base,foot:{east:g.east,north:g.north,height:g.ground,yaw:c.foot.yaw}} as C;
     if(!ports.commitTicket(c,next,()=>owns()&&clock.currentStop?.id===stop.id&&ports.certify(g.east,g.north,g.ground)))return false;
     lease=undefined;return true;
   },
 });
 return {
   // Call only after the authenticated ledger has rebound this principal and this peer.
   resume(){const c=ports.checkpoint(),p=ports.accepted(),t=ticket(c);if(!t||!p?.connected||p.domainId!=='town'||p.revision!==c!.revision||p.busy)return false;lease=t.id;return a.resume();},
   board:a.board,seat:a.seat,exit:a.exit,owns,
 };
}
