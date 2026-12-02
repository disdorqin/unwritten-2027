import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { UndergroundMiningReward, UndergroundMiningState } from './underground-mining.js';
import {mineSnowSiteIds} from '../shared/underground-gameplay-protocol.js';
import {snowResourceLimit} from '../shared/snow-stock.js';

import type {BoosterForgeProfile,BoosterForgeState} from './booster-forge.js';
import {starportAssemblyParts,type StarportAssemblyPart,type StarportAssemblyState} from '../shared/starport-assembly.js';

type EquipmentReceipt = Readonly<{receiptId:string;part:StarportAssemblyPart;accepted:true}>;
type StoredAssembly = Pick<StarportAssemblyState,'revision'|'installed'|'ignited'>;
type Inventory = { pickaxe:boolean; fragments:Record<string,number>; cores:Record<string,number>; snowballs?:number; collectedSnow?:string[];
 boosterReceipt?:string; snowWingReceipt?:string; navigationReceipt?:string; fuelSeconds?:number; assembly?:StoredAssembly };
type State = { version:1; mining:UndergroundMiningState; players:Record<string,Inventory>; forge?:BoosterForgeState; vault?:{encounterId:string} };
const iceShard='ice-crystal-shard',stardust='stardust';
const emptyAssembly=():StoredAssembly=>({revision:0,installed:[],ignited:false});
const readProfile=(p:Inventory|undefined):BoosterForgeProfile=>({
 iceCrystalShards:p?.fragments[iceShard]??0,stardustOre:p?.cores[stardust]??0,
 boosterOwned:!!p?.boosterReceipt,fuelSeconds:p?.fuelSeconds??0,
});
const sameProfile=(a:BoosterForgeProfile,b:BoosterForgeProfile)=>a.iceCrystalShards===b.iceCrystalShards&&a.stardustOre===b.stardustOre&&a.boosterOwned===b.boosterOwned&&a.fuelSeconds===b.fuelSeconds;
const count=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const validProfile=(p:BoosterForgeProfile)=>count(p.iceCrystalShards)&&count(p.stardustOre)&&typeof p.boosterOwned==='boolean'&&Number.isFinite(p.fuelSeconds)&&p.fuelSeconds>=0;
const validAssembly=(p:StoredAssembly)=>count(p.revision)&&typeof p.ignited==='boolean'&&Array.isArray(p.installed)&&p.installed.every(x=>starportAssemblyParts.includes(x))&&new Set(p.installed).size===p.installed.length&&(!p.ignited||p.installed.length===3);
const principal=(id:string)=>/^[a-f0-9]{32}$/.test(id);
const mineral=(id:string)=>/^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
const encounterId=(id:unknown):id is string=>typeof id==='string'&&/^[a-z0-9][a-z0-9/_-]{0,95}$/i.test(id);
const navReceipt=(id:string,encounter:string)=>'vault-nav/'+id+'/'+encounter;
const empty=():State=>({version:1,mining:{deposits:[],cores:[],players:[]},players:{}});
/** Used under the anonymous guest ledger's existing single-writer lock. World
 * mining state and player credits share one atomic rename, never two files. */
export function createUndergroundInventoryStore(dir:string){
 const file=join(dir,'underground-inventory-v1.json');
 let state:State=existsSync(file)?JSON.parse(readFileSync(file,'utf8')) as State:empty();
 function valid(s:State){
  return !!s&&s.version===1&&!!s.mining&&Array.isArray(s.mining.deposits)&&Array.isArray(s.mining.cores)&&Array.isArray(s.mining.players)&&
   (!s.vault||encounterId(s.vault.encounterId))&&
   (!s.forge||s.forge.version===2&&count(s.forge.revision)&&typeof s.forge.coreInstalled==='boolean'&&Array.isArray(s.forge.receipts))&&
   !!s.players&&typeof s.players==='object'&&Object.entries(s.players).every(([id,p])=>principal(id)&&typeof p.pickaxe==='boolean'&&
    (p.boosterReceipt===undefined||typeof p.boosterReceipt==='string'&&p.boosterReceipt.startsWith('f2/'+id+'/')&&s.forge?.receipts.some(r=>r.playerId===id&&r.action==='collect'&&p.boosterReceipt==='f2/'+id+'/'+r.revision))&&
    (p.snowWingReceipt===undefined||p.snowWingReceipt==='summit-wing/'+id)&&
    (p.navigationReceipt===undefined||!!s.vault&&p.navigationReceipt===navReceipt(id,s.vault.encounterId))&&
    (p.fuelSeconds===undefined||Number.isFinite(p.fuelSeconds)&&p.fuelSeconds>=0)&&
    (p.assembly===undefined||validAssembly(p.assembly)&&(!p.assembly.installed.includes('booster')||!!p.boosterReceipt)&&(!p.assembly.installed.includes('snow-wing')||!!p.snowWingReceipt)&&(!p.assembly.installed.includes('navigation-core')||!!p.navigationReceipt))&&
    (p.snowballs===undefined||Number.isInteger(p.snowballs)&&p.snowballs>=0&&p.snowballs<=snowResourceLimit)&&
    (p.collectedSnow===undefined||Array.isArray(p.collectedSnow)&&p.collectedSnow.every(k=>mineSnowSiteIds.includes(k))&&new Set(p.collectedSnow).size===p.collectedSnow.length)&&
    [p.fragments,p.cores].every(b=>!!b&&typeof b==='object'&&Object.entries(b).every(([k,v])=>mineral(k)&&Number.isSafeInteger(v)&&v>=0)));
 }
 if(!valid(state))throw Error('Invalid underground inventory state');
 function save(next:State){
  if(!valid(next))throw Error('Invalid underground inventory transaction');
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{writeFileSync(tmp,JSON.stringify(next),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);state=next;}
  catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}
 }
 function bag(s:State,id:string){return s.players[id]??(s.players[id]={pickaxe:false,fragments:{},cores:{}});}
 return {
  mining:()=>structuredClone(state.mining),
  forgeSnapshot:()=>structuredClone(state.forge),
  forgeProfile(id:string){if(principal(id))return readProfile(state.players[id]);},
  /** F2 is the only equipment producer here. Materials, station revision,
   * accepted collect receipt and actual booster ownership share the mining
   * store's atomic rename. Star dust fragments are never fuel-grade cores. */
  commitForge(forge:BoosterForgeState,change:Readonly<{playerId:string;prior:BoosterForgeProfile;next:BoosterForgeProfile}>|undefined,priorRevision:number){
   if((state.forge?.revision??0)!==priorRevision||forge.version!==2||forge.revision!==priorRevision+1)return false;
   const next=structuredClone(state);next.forge=structuredClone(forge);
   if(change){
    const {playerId:id,prior,next:profile}=change;
    if(!principal(id)||!validProfile(profile)||!sameProfile(readProfile(state.players[id]),prior)||prior.boosterOwned&&!profile.boosterOwned)return false;
    const b=bag(next,id);
    if(profile.boosterOwned&&!prior.boosterOwned){
     const receipt=forge.receipts.find(r=>r.playerId===id&&r.action==='collect'&&r.revision===forge.revision);
     if(!receipt)return false;
     b.boosterReceipt='f2/'+id+'/'+receipt.revision;
    }
    b.fragments[iceShard]=profile.iceCrystalShards;b.cores[stardust]=profile.stardustOre;b.fuelSeconds=profile.fuelSeconds;
   }
   save(next);return true;
  },
  /** Only the authenticated summit rack handler calls this after the
   * original persistent passport has confirmed registration. */
  claimSummitWing(id:string,guard:()=>boolean){
   if(!principal(id)||!guard())return false;
   if(state.players[id]?.snowWingReceipt)return true;
   const next=structuredClone(state);bag(next,id).snowWingReceipt='summit-wing/'+id;save(next);return true;
  },
  snowWingClaimed:(id:string)=>principal(id)&&!!state.players[id]?.snowWingReceipt,
  /** World gate opens exactly once, exclusively from the original
   * guardian's accepted confirmYielded callback (not a network action). */
  commitVaultOpened(id:string){
   if(!encounterId(id))return 'rejected' as const;
   if(state.vault)return 'already-open' as const;
   const next=structuredClone(state);next.vault={encounterId:id};save(next);return 'opened' as const;
  },
  vaultOpened:()=>!!state.vault,
  /** Caller must validate the actual vault pickup foot and current
   * authorization. The durable gate proof and one-time receipt share
   * this same inventory transaction. */
  claimNavigationCore(id:string,guard:()=>boolean){
   if(!principal(id)||!state.vault||!guard())return false;
   if(state.players[id]?.navigationReceipt)return true;
   const next=structuredClone(state);bag(next,id).navigationReceipt=navReceipt(id,state.vault.encounterId);save(next);return true;
  },
  navigationCoreClaimed:(id:string)=>principal(id)&&!!state.players[id]?.navigationReceipt,
  loadout(id:string){
   if(!principal(id))return;
   const b=state.players[id];
   return {snowWingClaimed:!!b?.snowWingReceipt,boosterOwned:!!b?.boosterReceipt,aircraftAssembled:b?.assembly?.installed.length===3};
  },
  /** Installed equipment remains owned but its receipt cannot be reused. */
  equipmentReceipt(id:string,part:StarportAssemblyPart):EquipmentReceipt|undefined{
   if(!principal(id))return;
   const b=state.players[id],receipt=part==='booster'?b?.boosterReceipt:part==='snow-wing'?b?.snowWingReceipt:part==='navigation-core'?b?.navigationReceipt:undefined;
   if(receipt&&!b?.assembly?.installed.includes(part))return {receiptId:receipt,part,accepted:true};
  },
  readAssembly(id:string){if(principal(id))return structuredClone(state.players[id]?.assembly??emptyAssembly());},
  fuelSeconds(id:string){if(principal(id))return state.players[id]?.fuelSeconds??0;},
  commitAssembly(id:string,expectedRevision:number,assembly:StarportAssemblyState,receiptIds:readonly string[],guard:()=>boolean){
   if(!principal(id)||!validAssembly(assembly)||assembly.revision!==expectedRevision+1)return false;
   const prior=state.players[id]?.assembly??emptyAssembly(),b=state.players[id];
   if(prior.revision!==expectedRevision||prior.ignited||prior.installed.some(p=>!assembly.installed.includes(p)))return false;
   const added=assembly.installed.filter(p=>!prior.installed.includes(p));
   // Placement consumes exactly one accepted receipt. The original D
   // ignition guard rechecks key, window and the physical ignition foot.
   if(assembly.ignited){
    if(added.length!==0||prior.installed.length!==3||receiptIds.length!==0)return false;
   }else{
    const receipt=added[0]==='booster'?b?.boosterReceipt:added[0]==='snow-wing'?b?.snowWingReceipt:added[0]==='navigation-core'?b?.navigationReceipt:undefined;
    if(added.length!==1||!receipt||receiptIds.length!==1||receiptIds[0]!==receipt)return false;
   }
   if(!guard()||(state.players[id]?.assembly?.revision??0)!==expectedRevision)return false;
   const next=structuredClone(state);bag(next,id).assembly={revision:assembly.revision,installed:[...assembly.installed],ignited:assembly.ignited};save(next);return true;
  },
  inventory(id:string){if(!principal(id))return;return structuredClone(state.players[id]??{pickaxe:false,fragments:{},cores:{}});},
  async collectSnowballOnce(id:string,siteId:string){
   if(!principal(id)||!mineSnowSiteIds.includes(siteId))return 'rejected' as const;
   const old=state.players[id];
   if(old?.collectedSnow?.includes(siteId))return 'already-collected' as const;
   if((old?.snowballs??0)>=snowResourceLimit)return 'rejected' as const;
   const next=structuredClone(state),b=bag(next,id);
   b.snowballs=(b.snowballs??0)+1;b.collectedSnow=[...(b.collectedSnow??[]),siteId];
   save(next);return 'granted' as const;
  },
  async grantPickaxeOnce(id:string){
   if(!principal(id))return 'rejected' as const;
   if(state.players[id]?.pickaxe)return 'already-granted' as const;
   const next=structuredClone(state);bag(next,id).pickaxe=true;save(next);return 'granted' as const;
  },
  commitMiningAndInventory(id:string,mining:UndergroundMiningState,reward?:UndergroundMiningReward){
   if(!principal(id)||reward&&(!mineral(reward.mineral)||!Number.isSafeInteger(reward.amount)||reward.amount<1||
    !['fragment','core'].includes(reward.kind)))return false;
   const next=structuredClone(state);next.mining=structuredClone(mining);
   if(reward){const b=bag(next,id),items=reward.kind==='fragment'?b.fragments:b.cores;
    const count=(items[reward.mineral]??0)+reward.amount;if(!Number.isSafeInteger(count))return false;items[reward.mineral]=count;}
   save(next);return true;
  },
 };
}
