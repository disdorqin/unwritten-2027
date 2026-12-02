import {createMountedPresenceCablePolicy} from './mounted-presence-cable-policy';
import {createGoalBExpeditionService} from './goal-b-expedition-service';
import {createGoalBTransportFactory} from './goal-b-transport-installation';
type Context=Parameters<typeof createMountedPresenceCablePolicy>[0]&{guestDirectory?:string};
type Story=Parameters<typeof createGoalBExpeditionService>[1];
/** Existing mounted production host wrapper. The only added permission port
 * is read-only and fails closed when absent. No alternate world or ledger. */
export async function createGoalBMountedPolicy(context:Context,story?:Story){
 const base=await createMountedPresenceCablePolicy(context);
 if(!context.guestDirectory||!context.undergroundInventory||!base.createSkyWingRuntime)return base;
 const service=createGoalBExpeditionService(base,story);
 const createGoalBTransport=createGoalBTransportFactory({
  guestDirectory:context.guestDirectory,service,createWing:base.createSkyWingRuntime,
  canUseSnowWing:id=>context.undergroundInventory!.loadout(id)?.snowWingClaimed===true,
 });
 return {...service.policy,createGoalBTransport,prepareAcceptedDomains:service.prepareAcceptedDomains};
}
