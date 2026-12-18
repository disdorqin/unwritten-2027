import { createGoalBFlightClient } from '../../../../tools/voxel-tavern/town-blockout/goal-b-flight-client';
import { createGoalBSkyWingClient } from '../../../../tools/voxel-tavern/town-blockout/goal-b-sky-wing-client';
import { createGoalBElevatorClient } from '../../../../tools/voxel-tavern/town-blockout/goal-b-elevator-client';
import type { GoalBFlightIntent } from '../../../../src/shared/goal-b-flight-wire';
import type { SkyWingIntent } from '../../../../src/shared/goal-b-sky-wing-wire';
import type { ElevatorIntent } from '../../../../src/shared/goal-b-elevator-wire';

export type LegacyTransportKind = 'flight' | 'sky-wing' | 'weiyang-elevator';
export type LegacyPilotOwner = Readonly<{kind:'flight'|'sky-wing';domainId:string;revision:number}>;
export type ProtectedArrival = Readonly<{
  sourceDomain:string; sourceRevision:number; targetDomain:string;
  receipt?:Readonly<{kind:'first-shaft'|'return-shaft'|'lift'|'reconnect-fire'|'wake'|'ferry';tripId:number}>;
  foot:Readonly<{east:number;north:number;height:number;yaw:number}>;
}>;
export function sameProtectedArrival(a:ProtectedArrival|undefined,b:ProtectedArrival|undefined):boolean {
  return !!a&&!!b&&a.sourceDomain===b.sourceDomain&&a.sourceRevision===b.sourceRevision&&a.targetDomain===b.targetDomain
    &&a.receipt?.kind===b.receipt?.kind&&a.receipt?.tripId===b.receipt?.tripId
    &&a.foot.east===b.foot.east&&a.foot.north===b.foot.north&&a.foot.height===b.foot.height&&a.foot.yaw===b.foot.yaw;
}
export type LegacyTransportIntent =
  | {kind:'flight'; intent:Exclude<GoalBFlightIntent,{action:'controls'}>}
  | {kind:'sky-wing'; intent:Exclude<SkyWingIntent,{action:'controls'}>}
  | {kind:'weiyang-elevator'; intent:ElevatorIntent};

/** Consume the ORIGINAL three versioned transport clients in the sole PC host.
 * No local physics, guest ledger, destination, inventory, or story grant.
 * A completed protected ride cannot silently fall back to obsolete walk feet:
 * the host must reconcile the original durable checkpoint before publishing. */
export function createLegacyTransportBridge(send:(wire:string)=>boolean, now:()=>number) {
  const flight=createGoalBFlightClient(send,now);
  const wing=createGoalBSkyWingClient(send,now);
  const elevator=createGoalBElevatorClient(send,now);
  let domain='', revision=-1, connected=false;
  let acceptedOwner:LegacyTransportKind|undefined;
  let exitRecovery=false, awaitingInitial=false;
  let pendingAcquireUntil: number|undefined;
  const owner=():LegacyTransportKind|undefined=>domain==='mountain'&&flight.locked()?'flight':
    domain==='sky'&&wing.locked()?'sky-wing':
    domain==='weiyang-hub'&&elevator.locked()?'weiyang-elevator':undefined;
  function actualOwner():LegacyTransportKind|undefined {
    const f=flight.view(),w=wing.view(),e=elevator.view();
    if(domain==='mountain'&&f&&(f.awaitingSky||f.flight?.flight&&f.flight.flight.phase!=='landed'))return 'flight';
    if(domain==='sky'&&w&&['flying','landed'].includes(w.record.checkpoint?.status??''))return 'sky-wing';
    if(domain==='weiyang-hub'&&e?.passengerFoot)return 'weiyang-elevator';
  }
  function join(d:string,r:number,requireInitial=false){
    if(d!==domain||r!==revision)acceptedOwner=undefined;
    domain=d;revision=r;connected=true;exitRecovery=false;awaitingInitial=requireInitial;
    pendingAcquireUntil=undefined;
    flight.join(d,r);wing.join(d,r);elevator.join(d,r);
    // An accepted owner may survive disconnect until a new valid packet
    // proves completion. A merely pending (not accepted) command is not a ride.
    acceptedOwner=actualOwner();
  }
  function disconnect(){
    connected=false;flight.disconnect();wing.disconnect();elevator.disconnect();
    pendingAcquireUntil=undefined;
  }
  function receive(kind:unknown,state:unknown){
    const handled=kind==='flight-runtime'||kind==='sky-wing-runtime'||kind==='weiyang-elevator-runtime';
    if(!handled)return {handled:false,accepted:false,recover:false};
    if(!connected)return {handled:true,accepted:false,recover:false};
    const accepted=kind==='flight-runtime'&&domain==='mountain'?flight.receive(state):
      kind==='sky-wing-runtime'&&domain==='sky'?wing.receive(state):
      kind==='weiyang-elevator-runtime'&&domain==='weiyang-hub'?elevator.receive(state):false;
    if(!accepted)return {handled:true,accepted:false,recover:false};
    const wasInitial=awaitingInitial;
    awaitingInitial=false;
    const current=actualOwner();
    if(current)pendingAcquireUntil=undefined;
    // Only accepted motion can require a protected checkpoint recovery. A
    // rejected/pending launch timing out is not an accepted landing.
    const recover=!!acceptedOwner&&!current&&!exitRecovery&&!wasInitial;
    // An initial snapshot following a durable self-join may legitimately
    // report an already-completed ride. The join has the committed foot.
    acceptedOwner=current;
    if(recover)exitRecovery=true;
    return {handled:true,accepted:true,recover};
  }
  function request(action:LegacyTransportIntent, allowed:boolean,sourcePoseReady:boolean){
    if(!connected||exitRecovery||awaitingInitial||pendingAcquireUntil!==undefined)return false;
    if(action.kind==='flight'&&domain!=='mountain'||action.kind==='sky-wing'&&domain!=='sky'||
       action.kind==='weiyang-elevator'&&domain!=='weiyang-hub')return false;
    const intent=action.intent;
    // An already accepted owner can release on blur even if visuals are
    // not yet ready. No new launch/control/ride is authorized by this bridge.
    if(intent.action==='release')return actualOwner()===action.kind &&
      (action.kind==='flight'?flight.release():action.kind==='sky-wing'?wing.release():false);
    if(!allowed)return false;
    const owning=owner();
    if(owning&&owning!==action.kind)return false;
    if(!owning&&!sourcePoseReady)return false;
    const sent=action.kind==='flight'?flight.request(action.intent):
      action.kind==='sky-wing'?wing.request(action.intent):elevator.request(action.intent);
    // A successful send is not an accepted boarding. If no active owner
    // appears, resolve the ambiguity with the durable checkpoint after the
    // legacy pending window, never silently release to stale walk feet.
    if(sent&&(intent.action==='launch'||intent.action==='ride'))pendingAcquireUntil=now()+6000;
    return sent;
  }
  function needsRecovery(){
    return connected&&!exitRecovery&&pendingAcquireUntil!==undefined&&now()>=pendingAcquireUntil;
  }
  function controlOwner():LegacyPilotOwner|undefined{
    if(!connected||exitRecovery||awaitingInitial||pendingAcquireUntil!==undefined)return;
    const current=actualOwner(),f=flight.snapshot(),w=wing.snapshot();
    if(current==='flight'&&f?.flight?.flight&&!f.awaitingSky&&f.flight.flight.phase!=='landed')
      return {kind:current,domainId:domain,revision};
    if(current==='sky-wing'&&w?.record.checkpoint?.status==='flying')
      return {kind:current,domainId:domain,revision};
  }
  function control(input:{pitch:number;turn:number;throttle:'off'|'cruise'|'full'},allowed:boolean){
    if(!allowed)return false;
    const current=controlOwner()?.kind;
    if(current==='flight')return flight.controls(input);
    if(current==='sky-wing')return wing.controls(input.pitch,input.turn);
    return false;
  }
  function release(){
    const current=actualOwner();
    if(current==='flight')return flight.release();
    if(current==='sky-wing')return wing.release();
    return false;
  }
  /** Raw committed point for the existing predictive residency budget only.
   * Never used as a walk foot, collision decision or server transfer record. */
  function streamPoint(){
    const current=actualOwner();
    if(!connected||awaitingInitial||exitRecovery)return;
    const f=flight.snapshot()?.flight?.flight,w=wing.snapshot()?.record.checkpoint?.engine.flight,e=elevator.snapshot()?.passengerFoot;
    if(current==='flight'&&f)return {domainId:domain,...f.point};
    if(current==='sky-wing'&&w)return {domainId:domain,east:w.east,north:w.north,height:w.height};
    if(current==='weiyang-elevator'&&e)return {domainId:domain,east:e.east,north:e.north,height:e.height};
  }
  // Presentation ONLY: no mutation of accepted walk foot, simulation or wire.
  function presentation(){
    const current=actualOwner();
    if(current==='flight'){
      const c=flight.camera();if(c)return {...c.point,yaw:c.heading,pitch:0,grounded:false};
    }
    if(current==='sky-wing'){
      const c=wing.camera();if(c)return {east:c.east,north:c.north,height:c.height,yaw:c.heading,pitch:0,grounded:false};
    }
    if(current==='weiyang-elevator'){
      const f=elevator.view()?.passengerFoot;if(f)return {...f,pitch:0,grounded:false};
    }
  }
  // The raw committed terminal point predicts the workset. The actual
  // target landing and membership are still exclusively server decisions.
  function arrival():ProtectedArrival|undefined {
    if(!connected||exitRecovery||awaitingInitial||pendingAcquireUntil!==undefined)return;
    const f=flight.snapshot();
    if(domain==='mountain'&&f?.awaitingSky&&f.flight?.flight){
      const p=f.flight.flight;
      return Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain:'sky',
        foot:Object.freeze({...p.point,yaw:p.heading})});
    }
    const w=wing.snapshot(),p=w?.record.checkpoint;
    if(domain==='sky'&&p?.status==='landed'&&w?.arrivalDomain){
      const a=p.engine.flight;
      return Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain:w.arrivalDomain,
        foot:Object.freeze({east:a.east,north:a.north,height:a.height,yaw:a.heading})});
    }
  }
  return {join,disconnect,receive,request,control,controlOwner,release,needsRecovery,presentation,streamPoint,arrival,elevatorFresh:()=>elevator.snapshot(),
    locked:()=>exitRecovery||awaitingInitial||pendingAcquireUntil!==undefined||!!owner()||!!acceptedOwner,
    initialHandshakeOnly:()=>connected&&awaitingInitial&&!exitRecovery&&pendingAcquireUntil===undefined&&!owner()&&!acceptedOwner,
    snapshot:()=>({domain,revision,owner:owner()??acceptedOwner??null,
      connected,exitRecovery,awaitingInitial,flight:flight.view(),wing:wing.view(),elevator:elevator.view()}),
    arrivalTarget:()=>arrival()?.targetDomain};
}
