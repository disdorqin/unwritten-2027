import {originalCraterPack} from '../shared/crater-workshop-projection.js';
import type {MachineIntent} from './crater-workshop-machines.js';
import {applyCraterMachine,readCraterMachines,applyCraterStock,readCraterStock,validCraterStock,type CraterStock,type StockIntent} from './crater-workshop-stock.js';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { UndergroundMiningReward, UndergroundMiningState } from './underground-mining.js';
import {mineSnowSiteIds} from '../shared/underground-gameplay-protocol.js';
import type {UndergroundSurvivalSnapshot,UndergroundSurvivalOreChange} from './underground-survival.js';
import {snowResourceLimit} from '../shared/snow-stock.js';

import type {BoosterForgeProfile,BoosterForgeState} from './booster-forge.js';
import {starportAssemblyParts,type StarportAssemblyPart,type StarportAssemblyState} from '../shared/starport-assembly.js';

type EquipmentReceipt = Readonly<{receiptId:string;part:StarportAssemblyPart;accepted:true}>;
type StoredAssembly = Pick<StarportAssemblyState,'revision'|'installed'|'ignited'>;
type Inventory = { pickaxe:boolean; fragments:Record<string,number>; cores:Record<string,number>; snowballs?:number; collectedSnow?:string[]; snowReadyAt?:Record<string,number>;
 boosterReceipt?:string; snowWingReceipt?:string; navigationReceipt?:string; fuelSeconds?:number; assembly?:StoredAssembly; storedIce?:number };
// Single actual crystal column; 2 game days of open-window regeneration.
type IceState={open:boolean;lastAt:number;growMs:number;transition?:{toOpen:boolean;endsAt:number};publicStock:number;receipts:Record<string,string>};
const regrowMs=2*600_000;
type PumpLedger=Readonly<{snapshot:import('./underground-pump-house.js').PumpHouseSnapshot;night:number}>;
type State = { craterStock?:CraterStock; pump?:PumpLedger; undergroundStamina?:Record<string,{value:number;at:number}>; ferry?:import('./mounted-pump-ferry-runtime.js').FerryRow; version:1; mining:UndergroundMiningState; players:Record<string,Inventory>; forge?:BoosterForgeState; vault?:{encounterId:string}; ice?:IceState; survival?:UndergroundSurvivalSnapshot; guardianStage?:1|2|3; crystalGateOpen?:true };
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
  return !!s&&validCraterStock(s.craterStock)&&s.version===1&&!!s.mining&&Array.isArray(s.mining.deposits)&&Array.isArray(s.mining.cores)&&Array.isArray(s.mining.players)&&
   (s.crystalGateOpen===undefined||s.crystalGateOpen===true)&&
   (!s.vault||encounterId(s.vault.encounterId))&&(s.guardianStage===undefined||[1,2,3].includes(s.guardianStage))&&
   (!s.survival||Array.isArray(s.survival.players)&&Array.isArray(s.survival.drops)&&s.survival.players.every(p=>principal(p.id)&&Number.isFinite(p.health)&&p.health>=0&&p.health<=100&&count(p.lastSequence)&&count(p.spawnSequence)))&&
   (!s.ice||typeof s.ice.open==='boolean'&&Number.isFinite(s.ice.lastAt)&&s.ice.lastAt>=0&&Number.isFinite(s.ice.growMs)&&s.ice.growMs>=0&&s.ice.growMs<=regrowMs&&count(s.ice.publicStock)&&!!s.ice.receipts&&Object.values(s.ice.receipts).every(x=>typeof x==='string')&&(!s.ice.transition||typeof s.ice.transition.toOpen==='boolean'&&Number.isFinite(s.ice.transition.endsAt)&&s.ice.transition.endsAt>=s.ice.lastAt))&&
   (!s.forge||s.forge.version===2&&count(s.forge.revision)&&typeof s.forge.coreInstalled==='boolean'&&Array.isArray(s.forge.receipts))&&
   !!s.players&&typeof s.players==='object'&&Object.entries(s.players).every(([id,p])=>principal(id)&&typeof p.pickaxe==='boolean'&&
    (p.boosterReceipt===undefined||typeof p.boosterReceipt==='string'&&p.boosterReceipt.startsWith('f2/'+id+'/')&&s.forge?.receipts.some(r=>r.playerId===id&&r.action==='collect'&&p.boosterReceipt==='f2/'+id+'/'+r.revision))&&
    (p.snowWingReceipt===undefined||p.snowWingReceipt==='summit-wing/'+id)&&
    (p.navigationReceipt===undefined||!!s.vault&&p.navigationReceipt===navReceipt(id,s.vault.encounterId))&&
    (p.fuelSeconds===undefined||Number.isFinite(p.fuelSeconds)&&p.fuelSeconds>=0)&&
    (p.assembly===undefined||validAssembly(p.assembly)&&(!p.assembly.installed.includes('booster')||!!p.boosterReceipt)&&(!p.assembly.installed.includes('snow-wing')||!!p.snowWingReceipt)&&(!p.assembly.installed.includes('navigation-core')||!!p.navigationReceipt))&&
    (p.storedIce===undefined||count(p.storedIce))&&
    (p.snowballs===undefined||Number.isInteger(p.snowballs)&&p.snowballs>=0&&p.snowballs<=snowResourceLimit)&&
    (p.snowReadyAt===undefined||Object.entries(p.snowReadyAt).every(([id,at])=>mineSnowSiteIds.includes(id)&&count(at)))&&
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
 // A transition interrupted by restart returns to the previous stable
 // window, as specified in the approved ice-palace policy.
 if(state.ice?.transition){const n=structuredClone(state);delete n.ice!.transition;save(n);}
 function iceAt(now:number):IceState{
  if(!Number.isFinite(now)||now<0)throw RangeError('Invalid ice clock');
  const v=structuredClone(state.ice??{open:true,lastAt:now,growMs:regrowMs,publicStock:0,receipts:{}});
  if(now<v.lastAt)return v;
  if(v.transition){
   const until=v.transition.endsAt;
   if(now>=until){v.open=v.transition.toOpen;v.lastAt=until;delete v.transition;}
   else{v.lastAt=now;return v;}
  }
  if(v.open)v.growMs=Math.min(regrowMs,v.growMs+now-v.lastAt);
  v.lastAt=now;return v;
 }
 function iceProfile(id:string):BoosterForgeProfile{
  const b=state.players[id];
  return {...readProfile(b),iceCrystalShards:(b?.storedIce??0)+(state.ice?.publicStock??0)};
 }
 function iceReceiptKey(id:string,request:string){return id+'/'+request;}
 return {
  craterMachines(day:number,at:number){return readCraterMachines(state,day,at);},
  transactCraterMachine(id:string,revision:number,day:number,at:number,intent:MachineIntent,guard:()=>boolean){
   if(!guard())return false;const next=structuredClone(state);if(!applyCraterMachine(next,id,revision,day,at,intent))return false;save(next);return true;
  },
  craterStock(id:string){return readCraterStock(state,id);},
  craterPack(id:string){if(!principal(id))return;const stock=readCraterStock(state,id);return stock&&originalCraterPack(state.players[id],stock.held);},
  transactCraterStock(id:string,revision:number,intent:StockIntent,guard:()=>boolean){
   if(!guard())return false;const next=structuredClone(state);if(!applyCraterStock(next,id,revision,intent))return false;save(next);return true;
  },
  iceWindow(now:number){const v=iceAt(now);return {conditions:{frozen:v.open&&!v.transition,showUnderIceGlow:v.open&&!v.transition},leverAvailable:!v.transition};},
  operateIceWindow(id:string,request:string,now:number,night:boolean){
   if(!principal(id)||!/^[a-z0-9_-]{1,64}$/i.test(request))return false;
   const ice=iceAt(now),key=iceReceiptKey(id,request);
   if(ice.receipts[key])return ice.receipts[key]==='lever';
   if(ice.transition||now<ice.lastAt)return false;
   ice.transition={toOpen:!ice.open,endsAt:now+(night?45_000:90_000)};ice.receipts[key]='lever';
   save({...state,ice});return true;
  },
  tickIceWindow(now:number){if(state.ice?.transition&&now>=state.ice.transition.endsAt)save({...state,ice:iceAt(now)});},
  canHarvestIce(id:string,now:number){return principal(id)&&iceAt(now).growMs===regrowMs;},
  harvestIce(id:string,request:string,now:number,guard:()=>boolean){
   if(!principal(id)||!/^[a-z0-9_-]{1,64}$/i.test(request)||!guard())return false;
   const ice=iceAt(now),key=iceReceiptKey(id,request);
   if(ice.receipts[key])return ice.receipts[key]==='harvest';
   if(ice.growMs!==regrowMs||now<ice.lastAt)return false;
   const next=structuredClone(state),b=bag(next,id);b.fragments[iceShard]=(b.fragments[iceShard]??0)+2;
   ice.growMs=0;ice.receipts[key]='harvest';next.ice=ice;save(next);return true;
  },
  iceStock(id:string){if(principal(id))return {carried:state.players[id]?.fragments[iceShard]??0,stored:state.players[id]?.storedIce??0,publicStock:state.ice?.publicStock??0};},
  moveIceStock(id:string,request:string,operation:'store'|'donate',now:number,guard:()=>boolean){
   if(!principal(id)||!/^[a-z0-9_-]{1,64}$/i.test(request)||!guard())return false;
   const ice=iceAt(now),key=iceReceiptKey(id,request);
   if(ice.receipts[key])return ice.receipts[key]===operation;
   const next=structuredClone(state),b=bag(next,id);
   if(operation==='store'){const amount=b.fragments[iceShard]??0;if(!amount)return false;b.storedIce=(b.storedIce??0)+amount;b.fragments[iceShard]=0;}
   else if(operation==='donate'){const amount=b.storedIce??0;if(!amount)return false;ice.publicStock+=amount;b.storedIce=0;}
   else return false;
   ice.receipts[key]=operation;next.ice=ice;save(next);return true;
  },
  materialForgeProfile(id:string){if(principal(id))return iceProfile(id);},
  pumpSnapshot:()=>structuredClone(state.pump),
  undergroundStamina(id:string,now:number){
   const s=state.undergroundStamina?.[id];return principal(id)&&Number.isFinite(now)?s?Math.min(100,s.value+Math.max(0,now-s.at-5000)*.004):100:0;
  },
  commitPump(snapshot:PumpLedger['snapshot'],night:number,debit?:import('./underground-pump-house.js').PumpHouseStaminaDebit){
   if(snapshot.revision!==(state.pump?.snapshot.revision??0)+1||!Number.isSafeInteger(night))throw Error('Pump revision mismatch');
   const next=structuredClone(state);
   if(debit){
    const id=debit.playerId,s=state.undergroundStamina?.[id],at=snapshot.lastAtMs;
    const value=s?Math.min(100,s.value+Math.max(0,at-s.at-5000)*.004):100;
    if(!principal(id)||!Number.isFinite(debit.stamina)||debit.stamina<0||debit.stamina>value)throw Error('Insufficient underground stamina');
    (next.undergroundStamina??={})[id]={value:value-debit.stamina,at};
   }
   next.pump={snapshot,night};save(next);
  },
  ferrySnapshot:()=>structuredClone(state.ferry),
  commitFerry(row:import('./mounted-pump-ferry-runtime.js').FerryRow){
   if(row.revision!==(state.ferry?.revision??0)+1)throw Error('Ferry revision mismatch');
   save({...state,ferry:structuredClone(row)});
  },
  survivalSnapshot:()=>structuredClone(state.survival),
  carriedOre(id:string){
   if(!principal(id))return [];
   const b=state.players[id];
   return (['fragments','cores'] as const).flatMap(kind=>Object.entries(b?.[kind]??{}).filter(([,count])=>count>0).map(([mineral,count])=>({id:kind+'/'+mineral,count})));
  },
  commitSurvival(snapshot:UndergroundSurvivalSnapshot,change?:UndergroundSurvivalOreChange):undefined{
   const next=structuredClone(state);next.survival=structuredClone(snapshot);
   if(change){
    if(!principal(change.playerId))throw Error('Invalid survival owner');
    const b=bag(next,change.playerId),stacks=change.kind==='finish-trip'?change.remove:change.credit;
    for(const stack of stacks){
     const [kind,id,...rest]=stack.id.split('/');
     if(rest.length||kind!=='fragments'&&kind!=='cores'||!id||!mineral(id)||!count(stack.count)||stack.count===0)throw Error('Invalid survival ore');
     const prior=b[kind][id]??0,amount=prior+(change.kind==='finish-trip'?-stack.count:stack.count);
     if(!count(amount))throw Error('Insufficient survival ore');
     b[kind][id]=amount;
    }
   }
   save(next);return undefined;
  },
  mining:()=>structuredClone(state.mining),
  forgeSnapshot:()=>structuredClone(state.forge),
  forgeProfile(id:string){if(principal(id))return readProfile(state.players[id]);},
  /** F2 is the only equipment producer here. Materials, station revision,
   * accepted collect receipt and actual booster ownership share the mining
   * store's atomic rename. Star dust fragments are never fuel-grade cores. */
  commitForge(forge:BoosterForgeState,change:Readonly<{playerId:string;prior:BoosterForgeProfile;next:BoosterForgeProfile}>|undefined,priorRevision:number,materialLedger=false){
   if((state.forge?.revision??0)!==priorRevision||forge.version!==2||forge.revision!==priorRevision+1)return false;
   const next=structuredClone(state);next.forge=structuredClone(forge);
   if(change){
    const {playerId:id,prior,next:profile}=change;
    if(!principal(id)||!validProfile(profile)||!sameProfile(materialLedger?iceProfile(id):readProfile(state.players[id]),prior)||prior.boosterOwned&&!profile.boosterOwned)return false;
    const b=bag(next,id);
    if(profile.boosterOwned&&!prior.boosterOwned){
     const receipt=forge.receipts.find(r=>r.playerId===id&&r.action==='collect'&&r.revision===forge.revision);
     if(!receipt)return false;
     b.boosterReceipt='f2/'+id+'/'+receipt.revision;
    }
    if(materialLedger){
     const delta=prior.iceCrystalShards-profile.iceCrystalShards;
     if(delta>0){const publicDebit=Math.min(delta,next.ice?.publicStock??0);
      if(next.ice)next.ice.publicStock-=publicDebit;
      const personal=delta-publicDebit;if(personal>(b.storedIce??0))return false;
      b.storedIce=(b.storedIce??0)-personal;
     }else if(delta<0){
      // Refund the reservation to its original donors before personal stock.
      // The receipt holds the exact public share of the active reservation.
      const reserved=state.ice?.receipts['forge-reservation/'+id],publicPart=reserved?Number(reserved):0;
      const publicRefund=Math.min(-delta,publicPart);
      if(next.ice)next.ice.publicStock+=publicRefund;
      b.storedIce=(b.storedIce??0)-delta-publicRefund;
     }
     if(next.ice&&delta>0&&forge.owner===id&&state.forge?.owner!==id)next.ice.receipts['forge-reservation/'+id]=String(Math.min(delta,state.ice?.publicStock??0));
     if(next.ice&&forge.owner!==id)delete next.ice.receipts['forge-reservation/'+id];
    }else b.fragments[iceShard]=profile.iceCrystalShards;
    b.cores[stardust]=profile.stardustOre;b.fuelSeconds=profile.fuelSeconds;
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
  crystalGateOpened:()=>state.crystalGateOpen===true,
  commitCrystalGateOpen(){if(!state.crystalGateOpen)save({...state,crystalGateOpen:true});},
  guardianStage:()=>state.guardianStage??1,
  commitGuardianStage(stage:1|2|3){
   if(state.vault||stage!==(state.guardianStage??1)+1)throw Error('Invalid guardian stage transition');
   save({...state,guardianStage:stage});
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
  snowballCollected(id:string,siteId:string,now:number){
   const p=state.players[id];return p?.collectedSnow?.includes(siteId)===true&&now<(p.snowReadyAt?.[siteId]??0);
  },
  spendSnowball(id:string,guard:()=>boolean){
   if(!principal(id)||!(state.players[id]?.snowballs??0)||!guard())return false;
   const next=structuredClone(state);bag(next,id).snowballs!--;save(next);return true;
  },
  async collectSnowballOnce(id:string,siteId:string,now=Date.now()){
   if(!principal(id)||!mineSnowSiteIds.includes(siteId))return 'rejected' as const;
   const old=state.players[id];
   if(!count(now))return 'rejected' as const;
   if(old?.collectedSnow?.includes(siteId)&&now<(old.snowReadyAt?.[siteId]??0))return 'already-collected' as const;
   if((old?.snowballs??0)>=snowResourceLimit)return 'rejected' as const;
   const next=structuredClone(state),b=bag(next,id);
   b.snowballs=(b.snowballs??0)+1;b.collectedSnow=[...new Set([...(b.collectedSnow??[]),siteId])];
   b.snowReadyAt={...b.snowReadyAt,[siteId]:now+10_000};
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
