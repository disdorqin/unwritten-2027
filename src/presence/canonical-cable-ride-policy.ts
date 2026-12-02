import type {PresenceCableRideResolver} from './start.js';
import type {CableRideSnapshot,CableRideLanding} from '../shared/cable-ride.js';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,presenceLocalFootToWorld,worldFootToPresenceLocal} from './world-domain-registry.js';

type Foot=Readonly<{east:number;north:number;height:number}>;
type Cabin=0|1;
type Request=Parameters<PresenceCableRideResolver>[0];
type LineService<R>=Readonly<{physical:boolean;board:(foot:Foot,cabin:Cabin)=>R|undefined;exit:(ride:R)=>Foot|undefined;ridePose:(ride:R)=>{feet:Foot;heading?:number}|undefined}>;
/** Consume the existing surveyed front and D2 upper services. The caller
 * constructs them on the SAME authority clock and durable repair epochs.
 * This adapter neither opens a line nor constructs a second timetable. */
export function createCanonicalCableRidePolicy(input:Readonly<{
 front?:LineService<{cabin:Cabin}>;
 upper?:LineService<{cabinIndex:Cabin}>;
 upperOrigin:Readonly<{east:number;north:number}>;
 clock:()=>number;
 /** Real server movement/interaction owner; a normalized packet alone is NOT proof. */
 certifyBoardingFoot:(principal:string,domain:string,revision:number,foot:Foot)=>boolean;
 /** Final mounted floor/collision/stand clearance, not just a v1 bounding box. */
 certifyLanding:(line:1|2,foot:Foot)=>boolean;
}>){
 const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
 const localUpper=(p:Foot)=>({...p,east:p.east-input.upperOrigin.east,north:p.north-input.upperOrigin.north});
 const worldUpper=(p:Foot)=>({...p,east:p.east+input.upperOrigin.east,north:p.north+input.upperOrigin.north});
 const reject=(reason:string)=>({kind:'rejected' as const,reason});
 const expected=(line:1|2)=>line===1?'town':'summit';
 const pose=(ride:CableRideSnapshot):CableRideLanding|undefined=>{
  if(ride.domain!==expected(ride.line))return;
  const p=ride.line===1?input.front?.physical&&input.front.ridePose({cabin:ride.cabin}):input.upper?.physical&&input.upper.ridePose({cabinIndex:ride.cabin});
  if(!p)return;
  const d=domains.get(ride.domain)!;
  const wire=worldFootToPresenceLocal(d,ride.line===1?p.feet:worldUpper(p.feet));
  if(wire)return {...wire,yaw:p.heading??0};
 };
 const resolve:PresenceCableRideResolver=(request:Request)=>{
  const {principalId,line,cabin,action,domainId,domainRevision,ride}=request;
  if(!principalId||!(/^[a-f0-9]{32}$/.test(principalId)))return reject('locked');
  if(domainId!==expected(line))return reject('wrong-domain');
  const d=domains.get(domainId)!;
  if(Math.abs(input.clock()-request.now)>1000)return reject('clock-mismatch');
  const service=line===1?input.front:input.upper;
  if(!service?.physical)return reject('uncertified-line');
  if(action==='board'){
   if(ride)return reject('already-riding');
   const foot=presenceLocalFootToWorld(d,request.acceptedFoot);
   if(!foot||!input.certifyBoardingFoot(principalId,domainId,domainRevision,foot))return reject('uncertified-foot');
   const boarded=line===1?input.front!.board(foot,cabin):input.upper!.board(localUpper(foot),cabin);
   if(!boarded)return reject('station-unavailable');
   const p=line===1?input.front!.ridePose({cabin}):input.upper!.ridePose({cabinIndex:cabin});
   if(!p||!worldFootToPresenceLocal(d,line===1?p.feet:worldUpper(p.feet)))return reject('unsafe-ride-state');
   return {kind:'accepted',rideEpochMs:Math.floor(input.clock())};
  }
  if(!ride||ride.line!==line||ride.cabin!==cabin||ride.domain!==domainId||ride.domainRevision!==domainRevision)return reject('ride-mismatch');
  const p=line===1?input.front!.exit({cabin}):input.upper!.exit({cabinIndex:cabin});
  if(!p)return reject('station-unavailable');
  const world=line===1?p:worldUpper(p);
  if(!input.certifyLanding(line,world))return reject('unsafe-landing');
  const wire=worldFootToPresenceLocal(d,world);
  if(!wire)return reject('unsafe-landing');
  return {kind:'accepted',landing:{...wire,yaw:request.acceptedFoot.yaw}};
 };
 return {resolveCableRideRequest:resolve,resolveCableRidePose:pose};
}
