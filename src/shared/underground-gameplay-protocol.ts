import {undergroundCampPickaxe} from './underground-camp-pickaxe.js';
export const mineSnowSiteIds=Object.freeze(Array.from({length:6},(_,i)=>'mine1/snow/90-A-0'+(i+1)));
export type MiningIntent=Readonly<{action:'mining';operation:'strike'|'pickup';targetId:string}>;
export type ClaimPickaxeIntent=Readonly<{action:'pickaxe';operation:'claim';siteId:typeof undergroundCampPickaxe.siteId}>;
export type GatherSnowIntent=Readonly<{action:'snow-combat';operation:'gather';siteId:string}>;
export type MineGameplayIntent=MiningIntent|ClaimPickaxeIntent|GatherSnowIntent;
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
