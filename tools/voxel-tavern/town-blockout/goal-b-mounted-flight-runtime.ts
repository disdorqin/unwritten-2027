import {createAircraftFlight,type AircraftPoint} from '../../../src/shared/aircraft-flight';
import {createFlightThrust} from '../../../src/shared/flight-thrust';
import {createGoalBFlightAuthority,type GoalBFlightState} from '../../../src/shared/goal-b-flight-authority';
import {createGoalBStarportAssembly,type GoalBStarportAssemblyHost} from '../../../src/shared/goal-b-starport-assembly';
import {validGoalBFlightIntent,type GoalBFlightRuntimeSnapshot} from '../../../src/shared/goal-b-flight-wire';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import type {createGoalBMountedAircraftWorld} from './goal-b-mounted-aircraft-world';

export type GoalBFlightContext=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:AircraftPoint;fresh:boolean;connected:boolean}>;
export type GoalBBoundFlight=Readonly<{domainRevision:number;state:GoalBFlightState}>;
type Landing=Readonly<{domainId:'mountain'|'sky';foot:AircraftPoint}>;
export type GoalBMountedFlightHost=Readonly<{
 context(id:string):GoalBFlightContext|undefined;
 /** Must be backed by C's sole durable ledger and exact accepted equipment.
  * No initial item, ignition, fuel or chapter flags are supplied here. */
 assembly:Omit<GoalBStarportAssemblyHost,'pose'>;
 readFlight(id:string):GoalBBoundFlight|undefined;
 fuelSeconds(id:string):number|undefined;
 flightPermitted(id:string):boolean;
 /** Durable equipment ownership, including installed/consumed receipts. */
 loadout(id:string):Readonly<{snowWingClaimed:boolean;boosterOwned:boolean;aircraftAssembled:boolean}>|undefined;
 /** Atomic flight revision + fuel CAS. On mountain landing, also commits
  * the new accepted foot; sky landing keeps the source pose locked until
  * the sole world transfer CAS has completed. No parallel ledger. */
 commitFlight(id:string,expected:GoalBBoundFlight,next:GoalBBoundFlight,landing:Landing|undefined,guard:()=>boolean):boolean|Promise<boolean>;
 /** Gate for the original sky arrival, not the S-1 story gate. */
 canEnterSky(id:string):boolean;
 now():number;
 tickSeconds():number;
}>;
const valid=(c:GoalBFlightContext|undefined,id:string)=>!!c&&c.principalId===id&&c.domainId==='mountain'&&Number.isSafeInteger(c.domainRevision)&&c.domainRevision>=0&&[c.foot.east,c.foot.north,c.foot.height].every(Number.isFinite);
const dist=(a:AircraftPoint,b:AircraftPoint)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
/** Install once in the existing server, with its own authenticated context
 * and durable item/flight transaction. No timers, listeners, transport
 * or authority over domain membership are created by this adapter. */
export function createGoalBMountedFlightRuntime(geometry:ReturnType<typeof createGoalBMountedAircraftWorld>,host:GoalBMountedFlightHost){
 function context(id:string){const c=host.context(id);return valid(c,id)?c:undefined;}
 function current(id:string,c=context(id)):GoalBBoundFlight|undefined{
  const row=c&&host.readFlight(id);
  return c&&row?.domainRevision===c.domainRevision?row:undefined;
 }
 function foot(id:string){const c=context(id);return c?.connected&&c.fresh?c.foot:undefined;}
 function authorized(id:string){const c=context(id);return !!c&&host.flightPermitted(id)&&geometry.certificate.ok;}
 const assembly=createGoalBStarportAssembly(geometry.assembly,{...host.assembly,pose:foot});
 function landingOf(id:string,state:GoalBFlightState):Landing|undefined{
  const p=state.flight;
  if(!p||p.phase!=='landed')return;
  const l=geometry.landing(p.point);
  if(l?.domainId==='sky')return !p.recovery&&p.touchdown==='roof'&&host.canEnterSky(id)?l:undefined;
  return l?.domainId==='mountain'?l:undefined;
 }
 const flight=createGoalBFlightAuthority({
  read:id=>current(id)?.state,
  acceptedFeet:foot,
  loadout:host.loadout,
  canOperate:authorized,
  world:()=>geometry.world,
  power(id){const fuel=host.fuelSeconds(id);return fuel!==undefined&&Number.isFinite(fuel)&&fuel>=0?createFlightThrust(fuel):undefined;},
  runway:()=>geometry.runway,
  engine:(_id,world,power)=>createAircraftFlight(world,power),
  tickSeconds:host.tickSeconds,
  controlNow:host.now,
  controlAllowed:id=>context(id)?.connected===true,
  legalLanding:(id,_p,f)=>!!landingOf(id,{revision:0,inputSequence:0,flight:f}),
  async commit(id,expectedRevision,next,guard){
   const previous=current(id);if(!previous||previous.state.revision!==expectedRevision)return false;
   const landing=landingOf(id,next);
   if(next.flight?.phase==='landed'&&!landing)return false;
   return host.commitFlight(id,previous,{domainRevision:previous.domainRevision,state:next},
     landing?.domainId==='mountain'?landing:undefined,
     ()=>{if(!guard())return false;const live=current(id);return live?.state.revision===expectedRevision&&live.domainRevision===previous.domainRevision;});
  }
 });
 function rowAwaitingSky(row:GoalBBoundFlight|undefined){const p=row?.state.flight;return !!p&&p.phase==='landed'&&!p.recovery&&p.touchdown==='roof'&&geometry.landing(p.point)?.domainId==='sky';}
 function awaitingSky(id:string){return rowAwaitingSky(current(id));}
 function rowBlocks(row:GoalBBoundFlight|undefined){const p=row?.state.flight;return !!p&&(p.phase!=='landed'||rowAwaitingSky(row));}
 function blocksMotion(id:string){return rowBlocks(current(id));}
 async function action(c:GoalBFlightContext,intent:unknown){
  const live=context(c.principalId),id=c.principalId;
  if(!live?.connected||!live.fresh||live.domainRevision!==c.domainRevision||c.domainId!=='mountain'||!validGoalBFlightIntent(intent))return false;
  if(intent.action==='release'){flight.releaseControls(id);return true;}
  if(intent.action==='controls')return blocksMotion(id)&&(await flight.controls(id,intent.controls)).kind==='accepted';
  if(blocksMotion(id))return false;
  if(intent.action==='place')return ['placed','already-installed'].includes((await assembly.place(id,intent.part)).kind);
  if(intent.action==='ignite')return ['ignited','already-ignited'].includes((await assembly.ignite(id)).kind);
  if(intent.action==='launch'){
   const stored=await assembly.snapshot(id);
   if(!stored?.ignited||stored.installed.length!==3||(host.fuelSeconds(id)??0)<=0)return false;
   return (await flight.launch(id)).kind==='launched';
  }
  return false;
 }
 async function snapshot(id:string,version:number):Promise<GoalBFlightRuntimeSnapshot|undefined>{
  const before=context(id);if(!before)return;
  const state=await assembly.snapshot(id);
  // Refresh after the only await, then reuse that accepted row for all
  // presentation predicates. Never cache a ledger row across requests.
  const c=context(id),row=c&&current(id,c);if(!c||!row||c.domainRevision!==before.domainRevision)return;
  const waiting=rowAwaitingSky(row),locked=!!row.state.flight&&(row.state.flight.phase!=='landed'||waiting);
  const eligible=!locked&&c.connected&&c.fresh&&dist(c.foot,geometry.runway.start)<=1&&!!state?.ignited;
  const load=eligible?host.loadout(id):undefined;
  const launchReady=eligible&&!!load?.snowWingClaimed&&!!load.boosterOwned&&!!load.aircraftAssembled&&geometry.certificate.ok&&host.flightPermitted(id)&&(host.fuelSeconds(id)??0)>0;
  return {domainId:'mountain',domainRevision:c.domainRevision,version,assembly:state??null,
   flight:row.state,launchReady,awaitingSky:waiting};
 }
 async function tick(id:string){
  const row=current(id);
  if(!row?.state.flight||row.state.flight.phase==='landed')return false;
  const result=await flight.tick(id);
  return result.kind==='advanced'||result.kind==='landing-rejected-recovering';
 }
 const transfer:WorldTransferPolicy={
  accepts:(s,t)=>s==='mountain'&&t==='sky',
  resolve(r,id){
   const row=current(id),c=context(id);
   if(r.principalId!==id||!c||!row||!c.connected||!host.canEnterSky(id)||r.sourceRevision!==row.domainRevision||
      r.sourceDomain!=='mountain'||r.targetDomain!=='sky'||dist(r.acceptedPose,c.foot)>.035)return {kind:'rejected',reason:'locked'};
   const land=landingOf(id,row.state),p=row.state.flight;
   if(land?.domainId!=='sky'||!p)return {kind:'rejected',reason:'not-landed'};
   // A landing receipt is bound to the current source domain revision.
   // Presence performs the sole membership CAS; a replay in a later
   // revision cannot move another player or reuse a previous flight.
   return {kind:'accepted',targetDomain:'sky',landing:{...land.foot,yaw:p.heading}};
  }
 };
 return Object.freeze({action,snapshot,tick,blocksMotion,awaitingSky,transfer,
  allowsTransfer:(id:string,target:string)=>{const row=current(id);return !rowBlocks(row)||target==='sky'&&rowAwaitingSky(row);},
  disconnect(id:string){flight.forget(id);},
 });
}
