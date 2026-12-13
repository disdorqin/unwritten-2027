import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createMountedPresenceCablePolicy} from './mounted-presence-cable-policy';
import {createGoalBExpeditionService} from './goal-b-expedition-service';
import {createGoalBTransportFactory} from './goal-b-transport-installation';
import {createX01SpaceMissionHost,type X01SpaceMissionHost} from './x01-space-mission-host';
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
 const service=createGoalBExpeditionService(base,story??(context.useEarnedOrbitalGate?{
  orbital:(id,d)=>earned?.(id,d)===true,expedition:()=>false,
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
 }catch{/* a drifted or unreadable pin leaves the launch closed, never open */}
 const spaceMissionDepart=x01?((principal:string,context:{domainId:string;domainRevision:number;foot:Foot}):boolean=>{
   // Real server state only: the earned orbital read that already gates the
   // starport, the mounted weiyang console, and the guest's certified foot.
   if(context.domainId!==hub)return false;
   if(earned?.(principal,'enter')!==true)return false;
   let survey:ReturnType<typeof service.expedition.hubSurvey>;
   try{survey=service.expedition.hubSurvey();}catch{return false;}
   if(!survey)return false;
   const console_=survey.console;
   if(![console_?.east,console_?.north,console_?.height].every(Number.isFinite))return false;
   if(Math.hypot(context.foot.east-console_!.east,context.foot.north-console_!.north,context.foot.height-console_!.height)>3)return false;
   try{if(!service.expedition.canStand(hub,context.foot))return false;}catch{return false;}
   // One durability domain per pilot; the seed is stable so a restart resumes
   // the same campaign instead of minting a second one.
   const record=x01!.authorizeDeparture(principal,{domainId:hub,domainRevision:context.domainRevision,
    shipId:'x01-expedition-01',missionId:'x01-defense-'+principal.slice(0,8),seed:'uw-x01-campaign-'+principal.slice(0,8)},Date.now());
   if(!record)return false;
   return x01!.admit(principal,()=>x01!.hasDeparture(principal));
  }):undefined;
 return {...service.policy,createGoalBTransport,prepareAcceptedDomains:service.prepareAcceptedDomains,
  ...(x01?{mountedSpaceMission:x01.mountedSpaceMission}:{}),
  ...(spaceMissionDepart?{spaceMissionDepart}:{})};
}
