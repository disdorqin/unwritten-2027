import {undergroundCampPickaxe} from './underground-camp-pickaxe.js';
export const mineSnowSiteIds=Object.freeze(Array.from({length:6},(_,i)=>'mine1/snow/90-A-0'+(i+1)));
export type MiningIntent=Readonly<{action:'mining';operation:'strike'|'pickup';targetId:string}>;
export type ClaimPickaxeIntent=Readonly<{action:'pickaxe';operation:'claim';siteId:typeof undergroundCampPickaxe.siteId}>;
export type GatherSnowIntent=Readonly<{action:'snow-combat';operation:'gather';siteId:string}>;
export type MineGameplayIntent=MiningIntent|ClaimPickaxeIntent|GatherSnowIntent;
export const forgeOperations=['install-core','place','stoke','collect','fuel'] as const;
export type ForgeOperation=typeof forgeOperations[number];
export type ForgeIntent=Readonly<{action:'forge';operation:ForgeOperation;expectedRevision:number;socketId:string}>;
export function parseForgeIntent(value:unknown):ForgeIntent|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==4||v.action!=='forge'||typeof v.operation!=='string'||!forgeOperations.includes(v.operation as ForgeOperation)||
  typeof v.expectedRevision!=='number'||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||
  v.socketId!=='warrior-forge/'+v.operation)return;
 return {action:'forge',operation:v.operation as ForgeOperation,expectedRevision:v.expectedRevision,socketId:v.socketId as string};
}
export type MaterialStockIntent=Readonly<{action:'material-stock';operation:'store'|'donate';requestId:string}>;
export function parseMaterialStockIntent(value:unknown):MaterialStockIntent|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length===3&&v.action==='material-stock'&&(v.operation==='store'||v.operation==='donate')&&typeof v.requestId==='string'&&/^[a-z0-9_-]{1,64}$/i.test(v.requestId))return {action:'material-stock',operation:v.operation,requestId:v.requestId};
}
export type VaultNavigationIntent=Readonly<{action:'vault';operation:'claim-navigation-core'}>;
export function parseVaultNavigationIntent(value:unknown):VaultNavigationIntent|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length===2&&v.action==='vault'&&v.operation==='claim-navigation-core')return {action:'vault',operation:'claim-navigation-core'};
}
export type PrivateMineInventory=Readonly<{held:'pickaxe'|null;pickaxe?:{siteId:typeof undergroundCampPickaxe.siteId;claimed:boolean};snowCombat?:{ammo:number;gatherSiteIds:readonly string[]}}>;
/** One canonical narrow wire grammar. The host derives principal, tool,
 * target sight, reward, stock and every receiving foot itself. */
export function parseMineGameplayIntent(value:unknown):MineGameplayIntent|undefined{
 if(!value||typeof value!=='object')return;
 const v=value as Record<string,unknown>;
 if(v.action==='mining'&&(v.operation==='strike'||v.operation==='pickup')&&typeof v.targetId==='string'&&v.targetId.length>0&&v.targetId.length<=96)
  return {action:'mining',operation:v.operation,targetId:v.targetId};
 if(v.action==='pickaxe'&&v.operation==='claim'&&v.siteId===undergroundCampPickaxe.siteId)
  return {action:'pickaxe',operation:'claim',siteId:undergroundCampPickaxe.siteId};
 if(v.action==='snow-combat'&&v.operation==='gather'&&typeof v.siteId==='string'&&mineSnowSiteIds.includes(v.siteId))
  return {action:'snow-combat',operation:'gather',siteId:v.siteId};
}
