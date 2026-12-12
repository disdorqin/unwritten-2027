import {createMountedPresenceCablePolicy} from './mounted-presence-cable-policy';
import {createGoalBExpeditionService} from './goal-b-expedition-service';
import {createGoalBTransportFactory} from './goal-b-transport-installation';
type Context=Parameters<typeof createMountedPresenceCablePolicy>[0]&{guestDirectory?:string};
type Story=Parameters<typeof createGoalBExpeditionService>[1];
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
 return {...service.policy,createGoalBTransport,prepareAcceptedDomains:service.prepareAcceptedDomains};
}
