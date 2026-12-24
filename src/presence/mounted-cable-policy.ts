import {defaultPresenceWorldDomains,validatePresenceWorldDomains,presenceLocalFootToWorld,worldFootToPresenceLocal} from './world-domain-registry.js';
import {isCableCarView} from '../shared/cable-ride.js';
import type {CableRideSnapshot,CableRideLanding,CableRideLine,MountedRidePose,CableCarView} from '../shared/cable-ride.js';
import type {Za36CableRepairEvent} from '../shared/za36-cable-repair.js';
import type {PresenceCableRideResolver} from './start.js';
import type {MountedUndergroundRuntime} from './underground-interlayer-transport.js';
import {sameUndergroundDeparture,matchesUndergroundDepartureIntent} from '../shared/underground-protected-wire.js';
import type {WorldTransferPolicy} from './world-domain-transfer-router.js';
import type {MountedFlightFactory} from './mounted-flight-port.js';
import type {MountedGoalBTransportFactory} from './mounted-goal-b-transport-port.js';
import type {createUndergroundFirstShaftRuntime} from './underground-first-shaft-runtime.js';

type Foot=Readonly<{east:number;north:number;height:number}>;
type Cabin=0|1;
export type ReadCableDockOffer=(domain:string,revision:number,accepted:CableRideLanding,ride:CableRideSnapshot|undefined)=>import('../shared/cable-ride.js').CableDockOffer|undefined;
// Read-only, world-space V from the original service. The front legacy car
// has no animated door/heading; do not invent those from boarding permission.
type StationScene=import('../shared/cable-ride.js').CableStationScene;
export type ReadCableStationScene=(domainId:string,acceptedWireFoot:Foot)=>StationScene|undefined;
export type MountedLine=Readonly<{
 nearDock?:(p:Foot)=>boolean;
 domain:'town'|'summit'; certified:()=>boolean; epoch:()=>number|undefined;
 board:(world:Foot,cabin:Cabin)=>boolean;
 pose:(cabin:Cabin)=>(Foot&{carView?:CableCarView})|undefined;
 exit:(cabin:Cabin)=>Foot|undefined;
 // Every receiving foot comes from the original installed dock and is
 // checked again against the final owner, not a coordinate whitelist.
 supported:(world:Foot)=>boolean;
}>;
export type MountedRepairRequest=Readonly<{principalId:string;domainId:string;domainRevision:number;acceptedFoot:CableRideLanding;line:CableRideLine;event:Za36CableRepairEvent;now:number}>;
export type MountedGuestMotion=Readonly<{
 /** A new anonymous visitor starts at the actual authored plaza spawn. */
 initialFoot:CableRideLanding;
 /** Server-owned geometry sweep in canonical world coordinates. */
 supportsStep:(domainId:string,from:CableRideLanding,to:CableRideLanding,elapsedSeconds?:number)=>boolean;
 /** Optional actual body sweep for bounded ordinary jumps over certified ground. */
 supportsAirStep?:(domainId:string,from:CableRideLanding,to:CableRideLanding,ground:CableRideLanding)=>boolean;
}>;
export type MountedCablePolicy=Readonly<{
 readCableDockOffer?:ReadCableDockOffer;
 readCableStationScene?:ReadCableStationScene;
 resolveCableRideRequest:PresenceCableRideResolver;
 resolveCableRidePose:(ride:CableRideSnapshot)=>MountedRidePose|undefined;
 authorizeMountedCableRepair?:(r:MountedRepairRequest)=>boolean;
 /** Actual front cable service certification, never a client-supplied wake. */
 frontReleaseReady?:boolean;
 mountedGuestMotion?:MountedGuestMotion;
 originalTourRail?:import('./policy/original-tour-mount.js').OriginalTourMount;
 craterWorkshop?:Readonly<{sites:Parameters<typeof import('../shared/crater-workshop-aim.js').createWorkshopAim>[0];supports:(foot:Foot)=>boolean}>;
 createFlightRuntime?:MountedFlightFactory;
 createGoalBTransport?:MountedGoalBTransportFactory;
 /** Original dream owner must be active; never grant from a client flag. */
 skyDreamVisit?: (id:string,owner:object,foot:NonNullable<import('./anonymous-guest-ledger.js').GuestCheckpoint['foot']>)=>0|1|2|4;
 /** Geometry only. Each visitor's dream lifecycle remains in the guest ledger. */
 skyDreamGeometry?: Readonly<{
   activate:()=>boolean;
   local:(foot:Foot)=>Readonly<{x:number;y:number;z:number}>|undefined;
 }>;
 /** No owner means no accepted space mission. Only an actual durable runtime may supply this. */
 mountedSpaceMission?:import('./mounted-space-mission.js').MountedSpaceMissionRuntime;
 /** Production X01 departure authority; absent means the launch action is not offered. */
 spaceMissionDepart?:(principal:string,context:import('../shared/world-v4/space/x01-seat-wire.js').X01SeatContext)=>boolean;
 spaceMissionSeat?:(principal:string,context:import('../shared/world-v4/space/x01-seat-wire.js').X01SeatContext)=>boolean;
 spaceMissionSeatStatus?:(principal:string,context:import('../shared/world-v4/space/x01-seat-wire.js').X01SeatContext)=>import('../shared/world-v4/space/x01-seat-wire.js').X01SeatStatus;
 spaceMissionSeatDisconnect?:(principal:string)=>void;
 /** Read-only approach used to offer X01 on the same keyboard/touch interaction path. */
 spaceMissionConsoleAnchor?:()=>Foot|undefined;
 prepareAcceptedDomains?:(domains:Iterable<string>)=>Promise<boolean>;
 supportsIceRite?:(rite:import('../shared/ice-palace-rites.js').IcePalaceRite,foot:CableRideLanding)=>boolean;
 undergroundRuntime?:MountedUndergroundRuntime;
 /** C-J03's server-mounted host.firstShaft geometry port; absent means the first well stays closed. */
 firstShaftPolicy?:ReturnType<typeof createUndergroundFirstShaftRuntime>;
 returnShaftPolicy?:ReturnType<typeof import('./underground-return-transport.js').createReturnShaftTransport>;
 /** Optional original underground gameplay policies installed on this same Presence authority. */
 undergroundGameplayRuntime?:MountedUndergroundRuntime;
 undergroundForgeRuntime?:MountedUndergroundRuntime;
 undergroundVaultRuntime?:MountedUndergroundRuntime;
 undergroundCombatRuntime?:MountedUndergroundRuntime;
 undergroundMineCombatRuntime?:MountedUndergroundRuntime;
 undergroundCrystalRuntime?:MountedUndergroundRuntime;
 undergroundPumpRuntime?:MountedUndergroundRuntime;
 zodiacGeometry?:import('./mounted-zodiac-runtime.js').MountedZodiacGeometry;
 supportsSummitWingClaim?:(foot:CableRideLanding)=>boolean;
 worldTransferPolicies?:readonly WorldTransferPolicy[];
 dispose?:()=>void;
}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const distance=(a:Foot,b:Foot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
export function createMountedCablePolicy(lines:Readonly<Partial<Record<CableRideLine,MountedLine>>>):MountedCablePolicy{
 function resolveCableRidePose(ride:CableRideSnapshot){
  const line=lines[ride.line],domain=domains.get(ride.domain);
  if(!line||!domain||!line.certified()||line.domain!==ride.domain||line.epoch()!==ride.rideEpochMs)return;
  const world=line.pose(ride.cabin),local=world&&worldFootToPresenceLocal(domain,world);
  return local?{...local,yaw:0,...(world?.carView?{carView:world.carView}:{})}:undefined;
 }
 const resolveCableRideRequest:PresenceCableRideResolver=(r)=>{
  const line=lines[r.line],domain=domains.get(r.domainId);
  const reject=(reason:string)=>({kind:'rejected' as const,reason});
  if(!r.principalId||!(/^[a-f0-9]{32}$/.test(r.principalId))||!line||!domain||line.domain!==r.domainId||!line.certified())return reject('uncertified-line');
  const epoch=line.epoch(),world=presenceLocalFootToWorld(domain,r.acceptedFoot);
  if(!world||epoch===undefined||!Number.isSafeInteger(epoch)||epoch>r.now)return reject('unavailable');
  if(r.action==='board'){
   if(r.ride||!line.supported(world)||!line.board(world,r.cabin))return reject('not-at-open-dock');
   const car=line.pose(r.cabin);
   if(!car||!worldFootToPresenceLocal(domain,car))return reject('unsafe-cabin');
   return {kind:'accepted',rideEpochMs:epoch};
  }
  if(!r.ride||r.ride.line!==r.line||r.ride.cabin!==r.cabin||r.ride.domain!==r.domainId||r.ride.domainRevision!==r.domainRevision||r.ride.rideEpochMs!==epoch)return reject('ride-mismatch');
  const cabin=line.pose(r.cabin);
  // This is a check against the server-derived passenger position; a
  // moving cabin cannot be dismounted even at a forged client coordinate.
  if(!cabin||distance(world,cabin)>1.5)return reject('not-at-cabin');
  const landing=line.exit(r.cabin);
  const local=landing&&line.supported(landing)&&worldFootToPresenceLocal(domain,landing);
  return local?{kind:'accepted',landing:{...local,yaw:r.acceptedFoot.yaw}}:reject('not-at-clear-dock');
 };

 // Projections never change ride state or send player coordinates to the server.
 const readCableDockOffer:ReadCableDockOffer=(domainId,revision,accepted,ride)=>{
  const domain=domains.get(domainId),world=domain&&presenceLocalFootToWorld(domain,accepted);
  const n=domainId==='town'?1:domainId==='summit'?2:undefined,line=n&&lines[n];
  if(!world||!line||!n||!line.nearDock?.(world)||!line.certified())return;
  const epoch=line.epoch();if(epoch===undefined)return;
  if(ride){
   if(ride.domain!==domainId||ride.domainRevision!==revision||ride.line!==n||ride.rideEpochMs!==epoch)return;
   const car=line.pose(ride.cabin),exit=car&&distance(world,car)<=1.5&&line.exit(ride.cabin);
   if(exit&&line.supported(exit))return {action:'exit',line:n,cabin:ride.cabin,domain:domainId,revision,anchor:{...exit,yaw:0}};
  }else if(line.supported(world)){
   for(const cabin of [0,1] as const)if(line.board(world,cabin)&&line.pose(cabin))
    return {action:'board',line:n,cabin,domain:domainId,revision,anchor:{...world,yaw:0}};
  }
 };
 // Observers (including empty-station observers) never call board/exit, read
 // player records or create rides. Outside the canonical dock AOI no car is queried.
 const readCableStationScene:ReadCableStationScene=(domainId,acceptedWireFoot)=>{
  const domain=domains.get(domainId),world=domain&&presenceLocalFootToWorld(domain,acceptedWireFoot);
  const n=domainId==='town'?1:domainId==='summit'?2:undefined,line=n&&lines[n];
  if(!world||!domain||!line||!n||line.domain!==domainId||!line.nearDock?.(world)||!line.certified())return;
  const epoch=line.epoch();if(epoch===undefined||!Number.isSafeInteger(epoch)||epoch<0)return;
  const cabins:StationScene['cabins'][number][]=[];
  for(const cabin of [0,1] as const){
   const p=line.pose(cabin);
   if(!p||!worldFootToPresenceLocal(domain,p)||(n===2&&!isCableCarView(p.carView)))return;
   cabins.push({cabin,east:p.east,north:p.north,height:p.height,...(p.carView?{carView:{...p.carView}}:{})});
  }
  return {line:n,epoch,cabins};
 };
 return {resolveCableRideRequest,resolveCableRidePose,readCableDockOffer,readCableStationScene};
}

/** Compose policies inside the existing Presence authority; no parallel router or server. */
export function composeMountedUndergroundRuntimes(...items:readonly (MountedUndergroundRuntime|undefined)[]):MountedUndergroundRuntime|undefined{
 const runtimes=items.filter((x):x is MountedUndergroundRuntime=>!!x);if(!runtimes.length)return;
 return {
  async action(c,i,s,prepared){
   if(prepared){
    // A prepared trip must dispatch directly to its single current owner.
    // The generic sequential await chain can otherwise yield to another
    // request between checking the offer and allocating the durable trip.
    if(!i||typeof i!=='object'||!matchesUndergroundDepartureIntent(prepared,i as Record<string,unknown>)||runtimes.some(r=>r.blocksMotion(c)))return false;
    const owners=runtimes.flatMap(r=>(r.protectedDepartures?.(c)??[]).filter(a=>sameUndergroundDeparture(prepared,{...a,sourceFoot:c.foot},.025)).map(()=>r));
    if(owners.length!==1)return false;
    return owners[0]!.action(c,i,s,prepared);
   }
   for(const r of runtimes)if(await r.action(c,i,s))return true;return false;
  },
  tick:()=>{for(const r of runtimes)r.tick?.();},
  observe:(c,connected)=>{for(const r of runtimes)r.observe?.(c,connected);},
  disconnect:p=>{for(const r of runtimes)r.disconnect?.(p);},
  recoveryLanding(c,t){for(const r of runtimes){const p=r.recoveryLanding?.(c,t);if(p)return p;}},
  transportLanding(c,t){for(const r of runtimes){const p=r.transportLanding?.(c,t);if(p)return p;}},
  protectedDepartures(c){
   if(runtimes.some(r=>r.blocksMotion(c)))return [];
   return runtimes.flatMap(r=>r.protectedDepartures?.(c)??[]);
  },
  protectedArrival(c){
   const owners=runtimes.filter(r=>r.blocksMotion(c));
   if(owners.length!==1)return;
   const a=owners[0]!.protectedArrival?.(c);
   if(a&&runtimes.every(r=>r.allowsTransfer(c,a.targetDomain)))return a;
  },
  snapshot:c=>Object.assign({},...runtimes.map(r=>r.snapshot(c))),
  blocksMotion:c=>runtimes.some(r=>r.blocksMotion(c)),
  allowsTransfer:(c,t)=>runtimes.every(r=>r.allowsTransfer(c,t)),
  blocksStep:(p,d,a,b)=>runtimes.some(r=>r.blocksStep?.(p,d,a,b)===true),
 };
}
