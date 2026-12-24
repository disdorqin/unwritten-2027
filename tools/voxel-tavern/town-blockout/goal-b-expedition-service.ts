import {createGoalBMountedExpedition} from './goal-b-mounted-expedition';
import {createGoalBMountedOrbitalGate} from './goal-b-mounted-orbital-gate';
import {goalBExpeditionManifests} from './goal-b-expedition-manifest';
import type {MountedCablePolicy,MountedGuestMotion} from '../../../src/presence/mounted-cable-policy';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import type {createMountedPresenceSky} from './mounted-presence-sky';
import type {WeiyangElevatorHost} from './goal-b-weiyang-elevator-authority';
type MountedOutdoor=MountedCablePolicy&Readonly<{sky:ReturnType<typeof createMountedPresenceSky>}>;
type StoryReadPort=Readonly<{
 orbital(id:string,direction:'enter'|'return'):boolean;
 expedition(id:string,source:string,target:string):boolean;
}>;
const hub='weiyang-hub';
const rooms=new Set([hub,...goalBExpeditionManifests.map(m=>m.domainId)]);
/** Compose into the existing mounted policy, never create a second server
 * or router. The caller supplies its own canonical story read port; absence
 * or exceptions lock all new entry/return intents. Accepted movement is
 * geometry-only, including restoration after a server restart. */
export function createGoalBExpeditionService<T extends MountedOutdoor>(base:T,story?:StoryReadPort,d07?:Parameters<typeof createGoalBMountedExpedition>[1]){
 const granted=(f:()=>boolean)=>{try{return f()===true;}catch{return false;}};
 const expedition=createGoalBMountedExpedition((id,s,t)=>granted(()=>story?.expedition(id,s,t)===true),d07);
 const orbital=createGoalBMountedOrbitalGate(base.sky,expedition,(id,d)=>granted(()=>story?.orbital(id,d)===true));
 let disposed=false;
 let elevator:ReturnType<typeof expedition.createElevator>;
 const motion=base.mountedGuestMotion;
 if(!motion)throw Error('Expedition requires the existing mounted walking authority');
 const policies=[...(base.worldTransferPolicies??[]),orbital,expedition.policy];
 const policy:Omit<T,'worldTransferPolicies'|'mountedGuestMotion'|'dispose'>&{worldTransferPolicies:readonly WorldTransferPolicy[];mountedGuestMotion:MountedGuestMotion;dispose:()=>void}={
  ...base,
  worldTransferPolicies:policies,
  mountedGuestMotion:{...motion,supportsStep(d,f,t,elapsed){
   if(disposed)return false;
   if(d===hub&&elevator&&!elevator.snapshot())return false;
   return rooms.has(d)?expedition.supportsStep(d,f,t):motion.supportsStep(d,f,t,elapsed);
  }},
  dispose(){if(disposed)return;disposed=true;try{expedition.dispose();}finally{base.dispose?.();}},
 };
 /** Call before binding/restoring a persisted guest in a previously accepted
  * domain. Preparing geometry alone grants no membership or story access. */
 async function prepareAcceptedDomains(domains:Iterable<string>){
  if(disposed)return false;
  for(const d of new Set(domains))if(rooms.has(d)&&!await expedition.prepare(d))return false;
  return true;
 }
 async function installElevator(host:WeiyangElevatorHost){
  if(disposed||elevator)return undefined;
  if(!await prepareAcceptedDomains([hub])||disposed||elevator)return undefined;
  const authority=expedition.createElevator(host);if(!authority?.snapshot())return undefined;
  elevator=authority;return elevator;
 }
 return Object.freeze({policy,expedition,prepareAcceptedDomains,installElevator});
}
