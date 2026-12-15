import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createMountedPresenceCablePolicy} from './mounted-presence-cable-policy';
import {createGoalBExpeditionService} from './goal-b-expedition-service';
import {createGoalBTransportFactory} from './goal-b-transport-installation';
import {goalBExpeditionManifests} from './goal-b-expedition-manifest';
import {createX01DepartureAuthority,createX01SpaceMissionHost,type X01SpaceMissionHost} from './x01-space-mission-host';
type Context=Parameters<typeof createMountedPresenceCablePolicy>[0]&{guestDirectory?:string};
type Story=Parameters<typeof createGoalBExpeditionService>[1];
type Foot={east:number;north:number;height:number};
const hub='weiyang-hub';
/** Existing mounted production host wrapper. The only added permission port
 * is read-only and fails closed when absent. No alternate world or ledger. */
export async function createGoalBMountedPolicy(context:Context & {useEarnedOrbitalGate?:boolean},story?:Story){
 const base=await createMountedPresenceCablePolicy(context);
 if(!context.guestDirectory||!context.undergroundInventory||!base.createSkyWingRuntime)return base;
 let earned:NonNullable<Story>['orbital']|undefined;
 let x01Read:((principal:string)=>{outcome?:string}|undefined)|undefined;
 /** Six fixed landing rooms. Expedition between them and the hub is the
  * design's 'first legal campaign victory permanently unlocks' rule; it reads
  * the durable accepted mission, never a client flag. */
 const planetDomains=new Set(goalBExpeditionManifests.map(m=>m.domainId));
 const earnedExpedition=(principal:string,from:string,to:string)=>{
  if(!x01Read)return false;
  if(!planetDomains.has(from)&&!planetDomains.has(to))return false;
  try{return x01Read(principal)?.outcome==='victory';}catch{return false;}
 };
 const service=createGoalBExpeditionService(base,story??(context.useEarnedOrbitalGate?{
  orbital:(id,d)=>earned?.(id,d)===true,expedition:earnedExpedition,
 }:undefined));
 const install=createGoalBTransportFactory({
  guestDirectory:context.guestDirectory,service,createWing:base.createSkyWingRuntime,
  canUseSnowWing:id=>context.undergroundInventory!.loadout(id)?.snowWingClaimed===true,
 });
 const createGoalBTransport:typeof install=async ports=>{
  const transport=await install(ports);
  earned=ports.orbitalAllowed;
  return transport;
 };
 /** Production X01 host. Pinned source closure and the durable departure live
  * under the same guest directory as the rest of the accepted state. */
 let x01:X01SpaceMissionHost|undefined;
 try{
  const dir=join(context.guestDirectory,'x01-space-missions');
  mkdirSync(dir,{recursive:true});
  x01=createX01SpaceMissionHost({dir});
  x01Read=principal=>{const s=x01!.read(principal);return s?{outcome:String(s.arena.mission.battle.outcome)}:undefined;};
 }catch{/* a drifted or unreadable pin leaves the launch closed, never open */}
 const spaceMissionDepart=x01?createX01DepartureAuthority({
   host:x01,
   earned:(principal,direction)=>earned?.(principal,direction)===true,
   consoleAnchor:()=>{try{return service.expedition.hubSurvey()?.console;}catch{return undefined;}},
   canStand:(domainId,foot)=>{try{return service.expedition.canStand(domainId,foot);}catch{return false;}},
  }):undefined;
 return {...service.policy,createGoalBTransport,prepareAcceptedDomains:service.prepareAcceptedDomains,
  ...(x01?{mountedSpaceMission:x01.mountedSpaceMission}:{}),
  ...(x01?{spaceMissionConsoleAnchor:()=>{try{return service.expedition.hubSurvey()?.console;}catch{return undefined;}}}:{}),
  ...(spaceMissionDepart?{spaceMissionDepart}:{})};
}
