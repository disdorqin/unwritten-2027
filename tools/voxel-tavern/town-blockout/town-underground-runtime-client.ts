import type { AcceptedWorldDomainFoot } from './world-domain-foot-client';
import type { UndergroundMiningTargetView, UndergroundMiningCore } from '../../../src/shared/underground-mining';
import { mineBestiary,type createMineBestiaryEncounter } from '../../../src/shared/mine-bestiary';
import type { PumpHouseSnapshot } from '../../../src/presence/underground-pump-house';
import type { R30OreBridge } from './town-c-r30-ore-art';
import type { R30EncounterBridge } from './town-c-r30-encounter-art';
import type { R30PumpHouseBridge } from './town-c-r30-pump-port';
import { pumpHouseActionFootAt } from './underground-pump-house-scene';
import { c2PumpHouseFixtureSceneSite } from './town-c2-r30-pump-house-adapter';
import { secondMineToWorld, secondMineWorldFrame, secondMineDomainId } from '../../../src/shared/underground-second-mine-presence-domain';
import { sampleR30InterlayerRide,type R30InterlayerRide } from './town-c-r30-interlayer-lift';
import {validTownC2R30FerryReceipt,type TownC2R30FerryReceipt} from './town-c2-r30-ferry';
import type {R30CrystalBridge,CrystalRoom} from './town-c-r30-crystal-host';
import type {CrystalCavernFrame} from './underground-crystal-cavern';
import type {UndergroundMineGateStage} from '../../../src/presence/underground-mine-gate';
import {undergroundCampPickaxe,type UndergroundCampPickaxeResult} from '../../../src/shared/underground-camp-pickaxe';
import {validGuardianView,parseGuardianIntent,type GuardianView,type GuardianIntent} from '../../../src/shared/vault-guardian-protocol';
import {snowResourceLimit} from '../../../src/shared/snow-stock';
import {mineSnowSiteIds,parseMineGameplayIntent,parseForgeIntent,parseVaultNavigationIntent,type VaultNavigationIntent,type ForgeOperation,type MineGameplayIntent,type PrivateMineInventory} from '../../../src/shared/underground-gameplay-protocol';
export type FormalCrystalSnapshot=Readonly<{frame:CrystalCavernFrame;room:CrystalRoom;stage:UndergroundMineGateStage;revision:number;lightBudget:number}>;
type Actor=ReturnType<ReturnType<typeof createMineBestiaryEncounter>['snapshot']>[number];
type Point=Readonly<{east:number;north:number;height:number}>;
type PumpRole=Parameters<R30PumpHouseBridge['supportsActionFoot']>[0];
export type FormalForgeSnapshot=Readonly<{phase:'materials'|'ready'|'heating'|'outlet';revision:number;core?:'unformed'|'formed'|'installed';ownBatch?:boolean;boosterOwned?:boolean;stock?:Readonly<{carried:number;stored:number;publicStock:number}>;acceptsHeatingStoke?:boolean;heat?:Readonly<{level:number;min:number;max:number}>}>;
export type FormalForgeAction=ForgeOperation;
export type FormalFirstShaftRide=Readonly<{id:number;riderId:string;departedAt:number;travelMs:number;fromDomain:'west';toDomain:'underground/mine'}>;
export type FormalFirstShaftSnapshot=Readonly<{coverOpen:boolean;firstFallPending:boolean;canFirstFall?:boolean;revision:number;receipt?:FormalFirstShaftRide}>;
type Snapshot=Readonly<{
 domainId:string;domainRevision:number;version:number;playerId:string;
 held:'pickaxe'|'other'|null;
 /** Server advertises the exact shared, geometry-restricted automatic posture sweep. */
 automaticCollapsePosture?:true;
 firstShaft?:FormalFirstShaftSnapshot;
 returnShaft?:import('../../../src/presence/underground-return-transport').ReturnSnapshot;
 pickaxe?:Readonly<{siteId:typeof undergroundCampPickaxe.siteId;claimed:boolean}>;
 /** View of the existing profile snow stock, not another local inventory. */
 snowCombat?:Readonly<{ammo:number;gatherSiteIds:readonly string[]}>;
 mining?:Readonly<{targets:readonly UndergroundMiningTargetView[];cores:readonly UndergroundMiningCore[]}>;
 encounters?:Readonly<{rooms:Readonly<Record<string,string>>;actors:readonly Actor[]}>;
 pump?:Readonly<{snapshot:PumpHouseSnapshot;passageOpen:boolean;ferryRunning:boolean;lightBudget:number}>;
 lift?:Readonly<{receipt?:R30InterlayerRide;lowerOpeningCertified:boolean}>;
 forge?:FormalForgeSnapshot;
 vault?:Readonly<{open:boolean;navigationClaimed:boolean}>;
 guardian?:GuardianView;
 survival?:Readonly<{health:number;maxHealth:number;down?:Readonly<{sequence:number;deadline:number;point:Point&{layer:string}}>;spawn?:Readonly<{ticket:number;kind:'wake'|'reconnect-fire';point:Point&{layer:string}}>}>;
 ferry?:TownC2R30FerryReceipt;
 ferryExitReady?:boolean;
 ferryDepartedAt?:number;
 undergroundStamina?:number;
 crystal?:FormalCrystalSnapshot;
}>;
export type UndergroundRuntimeIntent=
 | import('../../../src/shared/underground-gameplay-protocol').MaterialStockIntent
 | MineGameplayIntent
 | VaultNavigationIntent
 | GuardianIntent
 | {action:'pump';role:PumpRole;expectedRevision:number;hold:boolean}
 | {action:'lift';operation:'depart'|'arrive';targetDomain:string;tripId?:number}
 | {action:'forge';operation:FormalForgeAction;expectedRevision:number;socketId:string}
 | {action:'combat';operation:'strike';targetId:string}
 | {action:'ferry';operation:'board'|'pole'|'travel'|'disembark';expectedRevision:number}
 | {action:'crystal-gate';operation:'open-mine'|'open-crystal';expectedRevision:number}

 | {action:'snow-combat';operation:'throw';direction:Point}
 | {action:'return-shaft';operation:'depart';expectedRevision:number}
 | {action:'first-shaft';operation:'crank'|'release'|'depart';expectedRevision:number};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const int=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const nonempty=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v;
const point=(v:unknown):v is Point=>object(v)&&[v.east,v.north,v.height].every(Number.isFinite);
const at=(v:unknown)=>point(v)&&nonempty((v as Point&{layer?:unknown}).layer);
const near=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.001;
const phases=['rest','peek','chase','orbit','windup','recover','retreat','rebuild','defeated'];
const pumpSite={...secondMineToWorld(c2PumpHouseFixtureSceneSite),domainId:secondMineDomainId,yaw:secondMineWorldFrame.yaw+c2PumpHouseFixtureSceneSite.yaw};
function target(v:unknown){
 return object(v)&&nonempty(v.id)&&at(v.at)&&['ore','gate-rubble','gate-ice','gate-wood','thin-wall'].includes(String(v.kind))&&
  ['rock','crystal','rubble','ice','wood'].includes(String(v.surface))&&int(v.strikes)&&v.strikes>0&&int(v.hits)&&v.hits<=v.strikes&&typeof v.open==='boolean'&&
  (v.mineral===undefined||nonempty(v.mineral))&&(v.regrowAt===undefined||Number.isFinite(v.regrowAt));
}
function core(v:unknown){return object(v)&&nonempty(v.id)&&at(v.at)&&nonempty(v.mineral)&&int(v.amount)&&v.amount>0;}
function actor(v:unknown){return object(v)&&nonempty(v.id)&&nonempty(v.room)&&typeof v.species==='string'&&Object.hasOwn(mineBestiary,v.species)&&
 phases.includes(String(v.phase))&&int(v.remainingHits)&&object(v.at)&&Number.isFinite(v.at.east)&&Number.isFinite(v.at.north);}
function pump(v:unknown){if(!object(v)||!object(v.snapshot))return false;const s=v.snapshot;
 return typeof v.passageOpen==='boolean'&&typeof v.ferryRunning==='boolean'&&int(v.lightBudget)&&v.lightBudget<=4&&int(s.revision)&&
 Number.isFinite(s.lastAtMs)&&Number(s.lastAtMs)>=0&&Number.isFinite(s.water)&&Number(s.water)>=0&&Number(s.water)<=1&&Number.isFinite(s.pumpedMs)&&Number(s.pumpedMs)>=0&&
 ['running','jammed','cover-open','blockage-cleared'].includes(String(s.stage))&&int(s.repairHits)&&int(s.repairedJams)&&Array.isArray(s.journalReaders)&&s.journalReaders.length<=128&&s.journalReaders.every(nonempty)&&
 (s.operator===undefined||nonempty(s.operator))&&(s.lastPumpAtMs===undefined||Number.isFinite(s.lastPumpAtMs));}
function validSnapshot(v:unknown):v is Snapshot{
 if(!object(v)||!nonempty(v.domainId)||!(v.domainId.startsWith('underground/')||v.domainId==='west')||!nonempty(v.playerId)||!int(v.domainRevision)||!int(v.version)||v.version===0||
 !['pickaxe','other',null].includes(v.held as never))return false;
 if(v.domainId==='west'&&(v.held!==null||!v.firstShaft||['automaticCollapsePosture','pickaxe','snowCombat','mining','encounters','pump','lift','forge','ferry','crystal','vault','guardian'].some(k=>v[k]!==undefined)))return false;
 if(v.firstShaft!==undefined){
  const f=v.firstShaft;
  if(v.domainId!=='west'||!object(f)||typeof f.coverOpen!=='boolean'||typeof f.firstFallPending!=='boolean'||f.canFirstFall!==undefined&&typeof f.canFirstFall!=='boolean'||!int(f.revision))return false;
  const r=f.receipt;
  if(r!==undefined&&(!f.coverOpen||!(f.canFirstFall??f.firstFallPending)||!object(r)||!int(r.id)||r.id===0||r.riderId!==v.playerId||r.fromDomain!=='west'||r.toDomain!=='underground/mine'||!Number.isFinite(r.departedAt)||r.travelMs!==25000))return false;
 }
 if(v.returnShaft!==undefined){
  const s=v.returnShaft,d=(x:unknown)=>x==='west'||x==='underground/mine';
  if(!d(v.domainId)||!object(s)||!int(s.revision)||!d(s.dock)||typeof s.eligible!=='boolean'||typeof s.boardReady!=='boolean'||typeof s.callReady!=='boolean'||typeof s.ownRide!=='boolean')return false;
  const r=s.ride;if(r!==undefined&&(!object(r)||!int(r.id)||r.id===0||!d(r.fromDomain)||!d(r.toDomain)||r.fromDomain===r.toDomain||r.fromDomain!==s.dock||!int(r.departedAt)||r.travelMs!==25000))return false;
  if(s.ownRide&&(!r||r.fromDomain!==v.domainId))return false;
 }
 if(v.automaticCollapsePosture!==undefined&&v.automaticCollapsePosture!==true)return false;
 if(v.snowCombat!==undefined){
  const s=v.snowCombat;
  if(!['underground/mine','underground/crystal','underground/palace'].includes(String(v.domainId))||!object(s)||!int(s.ammo)||s.ammo>snowResourceLimit||!Array.isArray(s.gatherSiteIds)||s.gatherSiteIds.length>6||
   !s.gatherSiteIds.every(id=>mineSnowSiteIds.includes(id))||new Set(s.gatherSiteIds).size!==s.gatherSiteIds.length||
   v.domainId!=='underground/mine'&&s.gatherSiteIds.length>0)return false;
 }
 if(v.pickaxe!==undefined&&(!object(v.pickaxe)||v.domainId!=='underground/mine'||v.pickaxe.siteId!==undergroundCampPickaxe.siteId||typeof v.pickaxe.claimed!=='boolean'))return false;
 if(v.mining!==undefined&&(!object(v.mining)||!Array.isArray(v.mining.targets)||!Array.isArray(v.mining.cores)||v.mining.targets.length>512||v.mining.cores.length>512||
 !v.mining.targets.every(target)||!v.mining.cores.every(core)))return false;
 if(v.encounters!==undefined&&(!object(v.encounters)||!object(v.encounters.rooms)||!Object.values(v.encounters.rooms).every(nonempty)||
 !Array.isArray(v.encounters.actors)||v.encounters.actors.length>128||!v.encounters.actors.every(actor)))return false;
 if(v.pump!==undefined&&!pump(v.pump))return false;
 if(v.crystal!==undefined){
  const c=v.crystal;
  if(!['underground/mine','underground/crystal'].includes(String(v.domainId))||!object(c)||!object(c.frame)||c.frame.domainId!=='underground/crystal'||!Number.isFinite(c.frame.yaw)||!point(c.frame)||!object(c.room)||!point(c.room.origin)||!object(c.room.bounds)||!['closed','ajar','open'].includes(String(c.stage))||!int(c.revision)||!int(c.lightBudget)||c.lightBudget>4)return false;
  if(!['width','depth','height'].every(key=>{const n=(c.room as CrystalRoom).bounds[key as keyof CrystalRoom['bounds']];return int(n)&&n>0&&n<=512;}))return false;
 }
 if(v.ferry!==undefined&&(v.domainId!==secondMineDomainId||!validTownC2R30FerryReceipt(v.ferry)))return false;
 if(v.ferryExitReady!==undefined&&(v.domainId!==secondMineDomainId||typeof v.ferryExitReady!=='boolean'))return false;
 if(v.ferryDepartedAt!==undefined&&(v.domainId!==secondMineDomainId||!int(v.ferryDepartedAt)))return false;
 if(v.undergroundStamina!==undefined&&(v.domainId!==secondMineDomainId||!Number.isFinite(v.undergroundStamina)||Number(v.undergroundStamina)<0||Number(v.undergroundStamina)>100))return false;
 if(v.guardian!==undefined&&(v.domainId!=='underground/palace'||!validGuardianView(v.guardian)))return false;
 if(v.survival!==undefined){
  const s=v.survival;if(!object(s)||typeof s.health!=='number'||s.maxHealth!==100||!Number.isFinite(s.health)||s.health<0||s.health>100)return false;
  if(s.down!==undefined&&(!object(s.down)||!int(s.down.sequence)||!Number.isFinite(s.down.deadline)||!at(s.down.point)))return false;
  if(s.spawn!==undefined&&(!object(s.spawn)||!int(s.spawn.ticket)||!['wake','reconnect-fire'].includes(String(s.spawn.kind))||!at(s.spawn.point)))return false;
 }
 if(v.vault!==undefined&&(v.domainId!=='underground/palace'||!object(v.vault)||typeof v.vault.open!=='boolean'||typeof v.vault.navigationClaimed!=='boolean'||v.vault.navigationClaimed&&!v.vault.open))return false;
 if(v.forge!==undefined){
  const f=v.forge;if(v.domainId!=='underground/warrior-city'||!object(f)||!['materials','ready','heating','outlet'].includes(String(f.phase))||!int(f.revision)||
  (f.acceptsHeatingStoke!==undefined&&typeof f.acceptsHeatingStoke!=='boolean')||
  (f.core!==undefined&&!['unformed','formed','installed'].includes(String(f.core)))||
  (f.ownBatch!==undefined&&typeof f.ownBatch!=='boolean')||(f.boosterOwned!==undefined&&typeof f.boosterOwned!=='boolean'))return false;
  if(f.stock!==undefined&&(!object(f.stock)||!int(f.stock.carried)||!int(f.stock.stored)||!int(f.stock.publicStock)))return false;
  if(f.heat!==undefined&&(!object(f.heat)||![f.heat.level,f.heat.min,f.heat.max].every(Number.isFinite)||Number(f.heat.min)<0||Number(f.heat.max)>1||Number(f.heat.min)>=Number(f.heat.max)||Number(f.heat.level)<0||Number(f.heat.level)>1))return false;
 }
 if(v.lift!==undefined){
  if(!object(v.lift)||typeof v.lift.lowerOpeningCertified!=='boolean')return false;
  const r=v.lift.receipt;
  if(r!==undefined&&(!object(r)||!nonempty(r.riderId)||!Number.isFinite(r.departedAt)||!sampleR30InterlayerRide(r as unknown as R30InterlayerRide,Number(r.departedAt))))return false;
 }
 return true;
}
/** D-owned single Presence transport consumer. No world state is created here.
 * Snapshots are private, revision-scoped, monotonic server receipts. The
 * existing socket must call receive only for an active authenticated channel. */
export function createTownUndergroundRuntimeClient(options:{
 readFoot:()=>AcceptedWorldDomainFoot|undefined;send:(frame:string)=>boolean;now:()=>number;
}){
 let state:Snapshot|undefined,sequence=0,receivedAt=-Infinity;
 let pickaxePending:Readonly<{playerId:string;revision:number;resolve:(r:UndergroundCampPickaxeResult)=>void;timer:ReturnType<typeof setTimeout>}>|undefined;
 function finishPickaxe(result:UndergroundCampPickaxeResult){
  const p=pickaxePending;if(!p)return;pickaxePending=undefined;clearTimeout(p.timer);p.resolve(result);
 }
 function read(){
  const f=options.readFoot();
  return state&&f&&f.domainId===state.domainId&&f.revision===state.domainRevision&&options.now()-receivedAt<=5000?state:undefined;
 }
 function receive(input:unknown){
  if(!validSnapshot(input))return false;
  const f=options.readFoot();
  if(!f||f.domainId!==input.domainId||f.revision!==input.domainRevision)return false;
  if(state?.domainId===input.domainId&&state.domainRevision===input.domainRevision&&input.version<=state.version)return false;
  state=structuredClone(input);receivedAt=options.now();
  const p=pickaxePending;
  if(p){
   if(state.domainId!=='underground/mine'||state.domainRevision!==p.revision||state.playerId!==p.playerId)finishPickaxe('rejected');
   else if(state.pickaxe?.claimed===true)finishPickaxe('granted');
  }
  return true;
 }
 function send(intent:UndergroundRuntimeIntent){
  const s=read();if(!s)return false;
  if((intent.action==='mining'||intent.action==='pickaxe'||intent.action==='snow-combat'&&intent.operation==='gather')&&!parseMineGameplayIntent(intent))return false;
  if(intent.action==='return-shaft'){
   const r=s.returnShaft;if(!r||r.revision!==intent.expectedRevision||!r.eligible||(!r.boardReady&&!r.callReady)||transportPending())return false;
  }else if(intent.action==='first-shaft'){
   const f=s.firstShaft;
   if(s.domainId!=='west'||!f||f.revision!==intent.expectedRevision||f.receipt)return false;
   if(intent.operation==='depart'?(!f.coverOpen||!(f.canFirstFall??f.firstFallPending)):f.coverOpen)return false;
  }else if(s.domainId==='west'||transportPending()&&
    !(intent.action==='ferry'&&s.ferry?.riderId===s.playerId&&intent.operation!=='board')&&
    !(intent.action==='lift'&&s.lift?.receipt?.riderId===s.playerId&&intent.operation==='arrive'))return false;
  if(s.survival?.down||s.survival?.spawn)return false;
  if(intent.action==='guardian'&&(s.domainId!=='underground/palace'||!s.guardian||!parseGuardianIntent(intent)))return false;
  if(intent.action==='vault'&&(s.domainId!=='underground/palace'||!s.vault?.open||s.vault.navigationClaimed||!parseVaultNavigationIntent(intent)))return false;
  if(intent.action==='material-stock'&&(s.domainId!=='underground/warrior-city'||!s.forge?.stock))return false;
  if(intent.action==='forge'&&(s.domainId!=='underground/warrior-city'||!s.forge||s.forge.revision!==intent.expectedRevision||!parseForgeIntent(intent)))return false;
  if(intent.action==='snow-combat'){
   const stock=s.snowCombat;
   if(!stock||transportPending())return false;
   if(intent.operation==='gather'){
    if(stock.ammo>=snowResourceLimit||!stock.gatherSiteIds.includes(intent.siteId))return false;
   }else if(stock.ammo<=0||!point(intent.direction)||Math.abs(Math.hypot(intent.direction.east,intent.direction.north,intent.direction.height)-1)>.001)return false;
  }
  // Never transmit principal, pose, held item, reward or a claimed landing.
  // D assigns the stable principal and revalidates the current action.
  return options.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:s.domainRevision,sequence:++sequence,intent}));
 }
 const pickaxeReceipt={
  read(){const s=read();return s?.domainId==='underground/mine'&&s.pickaxe?{playerId:s.playerId,domainId:s.domainId,claimed:s.pickaxe.claimed}:undefined;},
  claim(playerId:string,siteId:typeof undergroundCampPickaxe.siteId):Promise<UndergroundCampPickaxeResult>{
   const s=read();
   if(!s||s.domainId!=='underground/mine'||s.playerId!==playerId||siteId!==undergroundCampPickaxe.siteId||!s.pickaxe||pickaxePending||transportPending())return Promise.resolve('rejected');
   if(s.pickaxe.claimed)return Promise.resolve('already-granted');
   return new Promise(resolve=>{
    const timer=setTimeout(()=>finishPickaxe('rejected'),5000);
    pickaxePending={playerId,revision:s.domainRevision,resolve,timer};
    if(!send({action:'pickaxe',operation:'claim',siteId}))finishPickaxe('rejected');
   });
  }
 };
 function bridges(canSee:(point:Point,targetId?:string)=>boolean,requestCrystalTransfer?:(target:'underground/mine'|'underground/crystal')=>void){
  const oreBridge:R30OreBridge={
   acceptsSite:site=>!!read()?.mining?.targets.some(t=>t.id===site.target.id&&near(t.at,site.target.at)),
   readTargets:()=>read()?.mining?.targets,readCores:()=>read()?.mining?.cores,
   interaction:{readPlayerId:()=>read()?.playerId,readHeld:()=>read()?.held,
    canSee:(_player,target,p)=>canSee(p,target),dispatch:i=>{send({action:'mining',operation:i.action,targetId:i.targetId});}},
  };
  const encounterBridge:R30EncounterBridge={acceptGroup:g=>read()?.encounters?.rooms[g.id],readActors:()=>read()?.encounters?.actors};
  const pumpHouseBridge:R30PumpHouseBridge={
   supportsSite:s=>s.domainId===pumpSite.domainId&&near(s,pumpSite)&&Math.abs(s.yaw-pumpSite.yaw)<.001,
   supportsActionFoot:(role,p)=>near(p,pumpHouseActionFootAt(pumpSite,role)),
   readPlayerId:()=>read()?.playerId,readPumpSnapshot:()=>read()?.pump?.snapshot,
   readPassageOpen:()=>read()?.pump?.passageOpen===true,readFerryRunning:()=>read()?.pump?.ferryRunning,
   readLightBudget:()=>read()?.pump?.lightBudget??0,canSee:(_role,p)=>canSee(p),
   dispatch:i=>{send({action:'pump',role:i.role,expectedRevision:i.revision,hold:i.hold===true});},
  };
  const crystalBridge:R30CrystalBridge={
   acceptsFrame:(frame,room)=>{
    const c=read()?.crystal;
    return !!c&&frame.domainId===c.frame.domainId&&near(frame,c.frame)&&Math.abs(frame.yaw-c.frame.yaw)<.001&&near(room.origin,c.room.origin)&&
     room.bounds.width===c.room.bounds.width&&room.bounds.depth===c.room.bounds.depth&&room.bounds.height===c.room.bounds.height;
   },
   readGateStage:()=>read()?.crystal?.stage,readLightBudget:()=>read()?.crystal?.lightBudget??0,
   interaction:{
    readPlayerId:()=>read()?.playerId,isAimingAt:canSee,
    dispatch:(playerId,action)=>{
     const s=read(),c=s?.crystal;if(!s||!c||s.playerId!==playerId)return;
     if(action==='traverse'){
      if(c.stage==='open')requestCrystalTransfer?.(s.domainId==='underground/mine'?'underground/crystal':'underground/mine');
     }else if(c.stage==='closed'&&((action==='open-mine'&&s.domainId==='underground/mine')||(action==='open-crystal'&&s.domainId==='underground/crystal')))
      send({action:'crystal-gate',operation:action,expectedRevision:c.revision});
    }
   }
  };
  return {oreBridge,encounterBridge,pumpHouseBridge,crystalBridge,readAcceptedMiningTargets:oreBridge.readTargets,
   interlayerRide:{read:()=>read()?.lift?.receipt,now:options.now,lowerOpeningCertified:()=>read()?.lift?.lowerOpeningCertified===true,readPlayerId:()=>read()?.playerId}};
 }
 // Even a temporarily stale receipt must keep the local body locked until
 // fresh authority clears the ride or the accepted domain revision changes.
 function transportPending(){
  const f=options.readFoot(),s=state;
  return !!s&&!!f&&s.domainId===f.domainId&&s.domainRevision===f.revision&&
   (s.returnShaft?.ownRide===true||!!s.firstShaft?.receipt&&s.firstShaft.receipt.riderId===s.playerId||!!s.lift?.receipt&&s.lift.receipt.riderId===s.playerId&&s.lift.receipt.fromDomain===s.domainId||
    !!s.ferry?.riderId&&s.ferry.riderId===s.playerId);
 }
 return {receive,read,send,bridges,pickaxeReceipt,transportPending,clear(){finishPickaxe('rejected');state=undefined;receivedAt=-Infinity;}};
}
