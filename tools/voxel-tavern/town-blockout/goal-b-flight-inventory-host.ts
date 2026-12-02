import type {GoalBStarportAssemblyHost} from '../../../src/shared/goal-b-starport-assembly';
import type {GoalBBoundFlight,GoalBMountedFlightHost} from './goal-b-mounted-flight-runtime';
/** Structural contract of GC03's one underground inventory store. No local
 * shadow inventory, synthetic receipts, or grant API. */
export type GoalBEquipmentInventory=Readonly<{
 equipmentReceipt:GoalBStarportAssemblyHost['receipt'];
 readAssembly:GoalBStarportAssemblyHost['read'];
 commitAssembly:GoalBStarportAssemblyHost['commit'];
 loadout:GoalBMountedFlightHost['loadout'];
 fuelSeconds(id:string):number|undefined;
}>;
export type GoalBFlightTransactionPort=Pick<GoalBMountedFlightHost,'context'|'commitFlight'|'flightPermitted'|'canEnterSky'|'now'|'tickSeconds'>&Readonly<{
 readFlight(id:string):GoalBBoundFlight|undefined;
 readIgnition:GoalBStarportAssemblyHost['readIgnition'];
}>;
/** C owns both ports and the atomic flight/fuel/guest transaction. The
 * initial empty flight view is not a grant or a durable write. All actions
 * still pass mounted reach, authorization and the inventory's own CAS. */
export function createGoalBInventoryFlightHost(inventory:GoalBEquipmentInventory,tx:GoalBFlightTransactionPort):GoalBMountedFlightHost{
 return {
  ...tx,
  assembly:{
   read:id=>inventory.readAssembly(id),receipt:(id,part)=>inventory.equipmentReceipt(id,part),
   readIgnition:id=>tx.readIgnition(id),
   commit:(id,rev,next,receipts,guard)=>inventory.commitAssembly(id,rev,next,receipts,guard),
  },
  readFlight(id){
   const c=tx.context(id);if(!c||c.principalId!==id||c.domainId!=='mountain')return;
   const row=tx.readFlight(id);
   if(row?.domainRevision===c.domainRevision)return row;
   if(row&&row.domainRevision>c.domainRevision)return;
   return {domainRevision:c.domainRevision,state:{revision:0,inputSequence:0,flight:null}};
  },
  fuelSeconds:id=>inventory.fuelSeconds(id),
  loadout:id=>inventory.loadout(id),
 };
}
