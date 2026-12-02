import {createBoosterForge,type BoosterForgeHeatingPolicy,type BoosterForgeProfile} from './booster-forge.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import type {createZodiacStarStoneAuthority} from './zodiac-star-stone-authority.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import {forgeOperations,parseForgeIntent,parseMaterialStockIntent,type ForgeOperation} from '../shared/underground-gameplay-protocol.js';

export type MountedForgePolicy=Readonly<{
 recipe:Readonly<Pick<BoosterForgeProfile,'iceCrystalShards'|'stardustOre'>>;
 heating:BoosterForgeHeatingPolicy;
 /** Must be the existing single mounted zodiac authority, never personal charm data. */
 ring:Pick<ReturnType<typeof createZodiacStarStoneAuthority>,'snapshot'>;
 /** Actual production uses the approved deposit/public-stock ledger. */
 materialLedger?:boolean;
}>;
export function createMountedForgeRuntime(o:Readonly<{
 inventory:ReturnType<typeof createUndergroundInventoryStore>;
 policy:MountedForgePolicy;now:()=>number;
 supportsInteraction:(c:UndergroundContext,action:ForgeOperation,socketId:string)=>boolean;
}>):MountedUndergroundRuntime{
 const forgeId='warrior-forge';
 const socketIds=Object.fromEntries(forgeOperations.map(action=>[action,forgeId+'/'+action])) as Record<ForgeOperation,string>;
 const forge=createBoosterForge({forgeId,socketIds,recipe:o.policy.recipe,heating:o.policy.heating,
  now:o.now,readInstalledStones:()=>o.policy.ring.snapshot().stones.filter(s=>s.phase==='ring').map(s=>s.id),
  readProfile:o.policy.materialLedger?o.inventory.materialForgeProfile:o.inventory.forgeProfile,save:(s,c,r)=>o.inventory.commitForge(s,c,r,o.policy.materialLedger===true),initial:o.inventory.forgeSnapshot()});
 const valid=(c:UndergroundContext)=>c.domainId==='underground/warrior-city'&&/^[a-f0-9]{32}$/.test(c.principalId);
 return {
  tick(){forge.advance();},
  action(c,value){
   const stock=parseMaterialStockIntent(value);
   if(stock)return !!o.policy.materialLedger&&valid(c)&&o.inventory.moveIceStock(c.principalId,stock.requestId,stock.operation,o.now(),()=>o.supportsInteraction(c,'place','warrior-forge/place'));
   const i=parseForgeIntent(value);
   if(!valid(c)||!i||!o.supportsInteraction(c,i.operation,i.socketId))return false;
   // Revision is station-wide and persisted. Retries cannot spend twice,
   // including a reconnect whose WS sequence restarted.
   const result=forge.submit({forgeId,socketId:i.socketId,action:i.operation,playerId:c.principalId,
    requestId:'mounted/'+i.expectedRevision+'/'+i.operation,expectedRevision:i.expectedRevision});
   return result.kind==='accepted'||result.kind==='replayed';
  },
  snapshot(c){
   if(!valid(c))return {};
   const {phase,revision,core,acceptsHeatingStoke,temperature,owner}=forge.readForge();
   const p=o.inventory.forgeProfile(c.principalId);
   return {forge:{phase,revision,core,acceptsHeatingStoke:owner===c.principalId&&acceptsHeatingStoke,
    ownBatch:owner===c.principalId,boosterOwned:p?.boosterOwned===true,...(o.policy.materialLedger?{stock:o.inventory.iceStock(c.principalId)}:{}),...(temperature?{heat:temperature}:{})}};
  },
  blocksMotion:()=>false,allowsTransfer:()=>true,
 };
}
