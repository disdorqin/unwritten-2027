/** No synthetic ride: only authoritative Presence may move the camera or unlock walking after disembark. */
type Action='board'|'exit';type Seat={east:number;north:number;height:number;yaw:number};type Packet=Record<string,unknown>;
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const seq=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
function seat(x:unknown):x is Seat{if(!x||typeof x!=='object')return false;const a=x as Seat;return [a.east,a.north,a.height,a.yaw].every(finite);}
export function originalTourTransport(monotonic:()=>number,valid:(foot:Seat)=>boolean){
 let revision=-1,enabled=false,owner=false,last=-1,pendingAt=0,requestNo=0,pending:Action|undefined,pendingNo=0;
 let at:Seat|undefined,rideId:string|undefined,hint:Action|undefined,until=0,serverMs=-1,hintTime=-1,reconcile=false;
 const offered=()=>enabled&&!pending&&!reconcile&&monotonic()<=until?hint:undefined;
 return {
   join(rev:number,supported:boolean,aboard:boolean){revision=rev;enabled=supported;owner=aboard;at=undefined;rideId=undefined;pending=undefined;last=-1;requestNo=0;hint=undefined;until=0;serverMs=-1;hintTime=-1;reconcile=false;},
   disconnect(){enabled=false;hint=undefined;at=undefined;rideId=undefined;},locked:()=>owner||!!pending||reconcile,offer:offered,needsRecovery:()=>enabled&&reconcile,
   seat:()=>enabled&&owner&&at?{...at,pitch:0,grounded:false}:undefined,
   passengerView:()=>enabled&&owner&&at&&rideId?{rideId,eye:{...at}}:undefined,
   stream:()=>enabled&&owner&&at?{domainId:'town',east:at.east,north:at.north,height:at.height}:undefined,
   stale(){return enabled&&!!pending&&monotonic()-pendingAt>3500;},
   request(action:Action,send:(input:string)=>boolean){
     if(offered()!==action||(action==='exit')!==owner)return false;pendingNo=++requestNo;
     if(!send(JSON.stringify({type:'event',kind:'tour-rail-action',revision,sequence:pendingNo,action})))return false;
     pending=action;pendingAt=monotonic();return true;
   },
   receive(m:Packet){
     if(!enabled||m.revision!==revision)return false;
     if(m.type==='tour-rail-dock'){
       if(!seq(m.serverMs)||m.serverMs<=hintTime||!(m.action===null||m.action==='board'||m.action==='exit'))return false;
       hintTime=m.serverMs;hint=m.action??undefined;until=monotonic()+800;return true;
     }
     if(m.type==='tour-rail-result'){
       if(!pending||m.sequence!==pendingNo||m.action!==pending||typeof m.accepted!=='boolean')return false;
       // An accepted command is not a seat/landing. Remain locked pending the following runtime.
       if(!m.accepted)pending=undefined;return true;
     }
     if(m.type!=='tour-rail-runtime'||!seq(m.sequence)||m.sequence<=last||!seq(m.serverMs)||m.serverMs<serverMs)return false;
     if(m.rideId===null&&m.seat===null){
       // Runtime proves the seat ended, not where walking may resume. Keep
       // input locked until the authenticated join restores the committed foot.
       if(owner||pending==='exit')reconcile=true;
       if(!reconcile)at=undefined;rideId=undefined;owner=false;
     }
     else if(typeof m.rideId==='string'&&/^[0-9a-f]{32}$/.test(m.rideId)&&seat(m.seat)&&valid(m.seat)){at={...m.seat};rideId=m.rideId;owner=true;}
     else return false;
     last=m.sequence;serverMs=m.serverMs;
     // A moving runtime can arrive before the exit result. Do not clear that
     // outstanding exit merely because the current seat is still valid.
     if(pending!=='exit'||m.rideId===null)pending=undefined;return true;
   },
 };
}
