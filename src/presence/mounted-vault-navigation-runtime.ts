import {createUndergroundVaultGuardian} from './underground-vault-guardian.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import {parseVaultNavigationIntent} from '../shared/underground-gameplay-protocol.js';

type Inventory=ReturnType<typeof createUndergroundInventoryStore>;
/** Supply the real U-5 encounter options to the ORIGINAL guardian. Only
 * its yielded-doorway confirmation invokes the durable world-open edge.
 * No network action sets vaultOpened. The combat host must verify hits,
 * attack geometry, player survival and the actual doorway being clear. */
export function createInventoryBoundVaultGuardian(inventory:Inventory,
 options:Omit<Parameters<typeof createUndergroundVaultGuardian>[0],'openVault'>){
 return createUndergroundVaultGuardian({...options,openVault:inventory.commitVaultOpened});
}
/** Navigation pickup is a separate real interaction inside the opened
 * palace chamber; even a valid guardian completion does not grant an item. */
export function createMountedVaultNavigationRuntime(options:Readonly<{
 inventory:Inventory;supportsInteraction:(c:UndergroundContext)=>boolean;
}>):MountedUndergroundRuntime{
 const valid=(c:UndergroundContext)=>c.domainId==='underground/palace'&&/^[a-f0-9]{32}$/.test(c.principalId);
 return {
  action(c,value){return valid(c)&&!!parseVaultNavigationIntent(value)&&
   options.inventory.claimNavigationCore(c.principalId,()=>options.supportsInteraction(c));},
  snapshot(c){return valid(c)?{vault:{open:options.inventory.vaultOpened(),navigationClaimed:options.inventory.navigationCoreClaimed(c.principalId)}}:{};},
  blocksMotion:()=>false,allowsTransfer:()=>true,
 };
}
