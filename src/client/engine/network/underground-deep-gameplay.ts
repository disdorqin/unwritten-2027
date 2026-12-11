/** Private projection of original underground-runtime snapshots.
 * The sole motion bridge supplies authenticated domain/revision/version/freshness.
 * These are UI offers, never item grants, collision, or transfer authority. */
import {parseForgeIntent,parseMaterialStockIntent,parseVaultNavigationIntent,type ForgeIntent,type ForgeOperation,type MaterialStockIntent,type VaultNavigationIntent} from '../../../shared/underground-gameplay-protocol';
import {parseGuardianIntent,validGuardianView,type GuardianIntent,type GuardianView} from '../../../shared/vault-guardian-protocol';
import {readCrystalCrossing,readMineGate} from '../../../shared/original-crystal-winch';
export type OriginalForgeHeat=Readonly<{level:number;min:number;max:number}>;
type ForgeView=Readonly<{heat?:OriginalForgeHeat;phase:'materials'|'ready'|'heating'|'outlet';core:'unformed'|'formed'|'installed';revision:number;ownBatch:boolean;boosterOwned:boolean;acceptsHeatingStoke:boolean;stock?:Readonly<{carried:number;stored:number;publicStock:number}>}>;
type VaultView=Readonly<{open:boolean;navigationClaimed:boolean}>;
export type DeepGameplayView=Readonly<{forge?:ForgeView;vault?:VaultView;guardian?:GuardianView;ammo?:number;heldPickaxe:boolean;crystalCrossing?:string;crystalStage?:'closed'|'ajar'|'open'}>;
export type DeepGameplayIntent=ForgeIntent|MaterialStockIntent|VaultNavigationIntent|GuardianIntent|Readonly<{action:'crystal-gate';operation:'open-crystal';expectedRevision:0}>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const flag=(v:unknown):v is boolean=>typeof v==='boolean';
const city='underground/warrior-city',palace='underground/palace',crystal='underground/crystal';
export function readDeepGameplay(raw:unknown,domain:string):DeepGameplayView|undefined{
 if(!obj(raw)||raw.domainId!==domain)return;
 const view:{forge?:ForgeView;vault?:VaultView;guardian?:GuardianView;ammo?:number;heldPickaxe:boolean;crystalCrossing?:string;crystalStage?:'closed'|'ajar'|'open'}={heldPickaxe:raw.held==='pickaxe'};
 if(domain===city&&obj(raw.forge)){
  const f=raw.forge;
  if(['materials','ready','heating','outlet'].includes(String(f.phase))&&['unformed','formed','installed'].includes(String(f.core))&&count(f.revision)&&flag(f.ownBatch)&&flag(f.boosterOwned)&&flag(f.acceptsHeatingStoke)){
   let stock:ForgeView['stock'];
   if(obj(f.stock)&&count(f.stock.carried)&&count(f.stock.stored)&&count(f.stock.publicStock))stock=Object.freeze({carried:f.stock.carried,stored:f.stock.stored,publicStock:f.stock.publicStock});
   let heat:OriginalForgeHeat|undefined;
   if(obj(f.heat)&&typeof f.heat.level==='number'&&typeof f.heat.min==='number'&&typeof f.heat.max==='number'&&[f.heat.level,f.heat.min,f.heat.max].every(Number.isFinite)&&f.heat.level>=0&&f.heat.level<=1&&f.heat.min>=0&&f.heat.max<=1&&f.heat.min<f.heat.max)heat=Object.freeze({level:f.heat.level,min:f.heat.min,max:f.heat.max});
   view.forge=Object.freeze({phase:f.phase as ForgeView['phase'],core:f.core as ForgeView['core'],revision:f.revision,ownBatch:f.ownBatch,boosterOwned:f.boosterOwned,acceptsHeatingStoke:f.acceptsHeatingStoke,...(stock?{stock}:{}),...(heat?{heat}:{})});
  }
 }
 if(domain===palace){
  if(obj(raw.vault)&&flag(raw.vault.open)&&flag(raw.vault.navigationClaimed)&&(!raw.vault.navigationClaimed||raw.vault.open))view.vault=Object.freeze({open:raw.vault.open,navigationClaimed:raw.vault.navigationClaimed});
  if(validGuardianView(raw.guardian))view.guardian=Object.freeze(structuredClone(raw.guardian));
  if(obj(raw.snowCombat)&&count(raw.snowCombat.ammo))view.ammo=raw.snowCombat.ammo;
 }
 if(domain===crystal||domain==='underground/mine'){
  view.crystalStage=readMineGate(raw,domain);view.crystalCrossing=readCrystalCrossing(raw,domain);
 }
 return Object.freeze(view);
}
export function currentForgeOperation(f:ForgeView):ForgeOperation|undefined{
 if(f.core==='unformed')return;
 if(f.core==='formed')return 'install-core';
 if(f.phase==='materials')return f.boosterOwned?'fuel':'place';
 if(!f.ownBatch)return;
 if(f.phase==='ready'||f.phase==='heating'&&f.acceptsHeatingStoke)return 'stoke';
 if(f.phase==='outlet')return 'collect';
}
/** Restrict requests to the currently observed original operation. The server
 * still independently checks exact mounted sight, supported foot and inventory. */
export function deepGameplayIntent(raw:unknown,domain:string,view:DeepGameplayView|undefined):DeepGameplayIntent|undefined{
 if(!view)return;
 if(domain===city){
  const f=view.forge;if(!f)return;
  const stock=parseMaterialStockIntent(raw);
  if(stock&&f.stock&&(stock.operation==='store'?f.stock.carried:f.stock.stored)>0)return stock;
  const intent=parseForgeIntent(raw);if(intent&&intent.expectedRevision===f.revision&&intent.operation===currentForgeOperation(f))return intent;
 }
 if(domain===palace){
  const v=parseVaultNavigationIntent(raw);if(v&&view.vault?.open&&!view.vault.navigationClaimed)return v;
  const g=parseGuardianIntent(raw);
  if(g&&view.guardian?.pose==='fighting'&&(g.action==='guardian'?view.heldPickaxe:(view.ammo??0)>0))return g;
 }
 if(domain===crystal&&view.crystalStage==='closed'&&obj(raw)&&Object.keys(raw).length===3&&raw.action==='crystal-gate'&&raw.operation==='open-crystal'&&raw.expectedRevision===0)return {action:'crystal-gate',operation:'open-crystal',expectedRevision:0};
}
