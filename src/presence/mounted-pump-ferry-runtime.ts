import {createUndergroundPumpHouse,type PumpHouseOptions,type PumpHouseAction} from './underground-pump-house.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import type {UndergroundWaterState} from './underground-water-state.js';
import type {UndergroundContext,MountedUndergroundRuntime} from './underground-interlayer-transport.js';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {TransferPose} from './world-domain-transfer-router.js';
type Dock='near'|'far';
type Point=Omit<TransferPose,'yaw'>;
type Role=Parameters<PumpHouseOptions['canUse']>[1];
type Rider={principal:string;revision:number;foot:TransferPose;stage:'boarded'|'ready'|'traveling'|'arrived'|'exit';departedAt?:number};
export type FerryRow={revision:number;dock:Dock;rider?:Rider};
export function validFerryRow(row:FerryRow){
 const r=row?.rider;
 return !!row&&Number.isSafeInteger(row.revision)&&row.revision>=0&&['near','far'].includes(row.dock)&&
 (!r||/^[a-f0-9]{32}$/.test(r.principal)&&Number.isSafeInteger(r.revision)&&r.revision>=0&&
 ['boarded','ready','traveling','arrived','exit'].includes(r.stage)&&
 !!r.foot&&[r.foot.east,r.foot.north,r.foot.height,r.foot.yaw].every(Number.isFinite)&&
 (['traveling','arrived','exit'].includes(r.stage)?Number.isSafeInteger(r.departedAt)&&r.departedAt!>=0:r.departedAt===undefined));
}
const domain='underground/mine-2',travelMs=6000;
const opposite=(d:Dock):Dock=>d==='near'?'far':'near';
const distance=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
export function createMountedPumpFerryRuntime(o:{
 inventory:ReturnType<typeof createUndergroundInventoryStore>;water:UndergroundWaterState;now:()=>number;
 admitted:(c:UndergroundContext)=>boolean;supportsPump:(c:UndergroundContext,r:Role)=>boolean;
 piers:(c:UndergroundContext)=>{near:Point;far:Point}|undefined;supports:(p:Point)=>boolean;
 checkpoint:(id:string)=>GuestCheckpoint|undefined;
}){
 let contact:UndergroundContext|undefined;
 let row=o.inventory.ferrySnapshot()??{revision:0,dock:'near'} as FerryRow;
 if(!validFerryRow(row))throw Error('Invalid durable ferry state');
 let pumpNight=o.inventory.pumpSnapshot()?.night;
 const pump=createUndergroundPumpHouse({
 domainId:domain,now:o.now,initial:o.inventory.pumpSnapshot()?.snapshot,
 readAcceptedFoot:id=>contact?.principalId===id?{playerId:id,domainId:contact.domainId,...contact.foot}:undefined,
 canUse:(id,r)=>!!contact&&contact.principalId===id&&o.supportsPump(contact,r),
 canSpendStamina:(id,n)=>o.inventory.undergroundStamina(id,o.now())>=n,
 save:(s,d)=>{const night=o.water.tonight().nightOrdinal;
  const effectNight=d&&d.stamina>0?night:pumpNight??night-1;
  o.inventory.commitPump(s,effectNight,d);pumpNight=effectNight;},
 mayCross:()=>true,isRegisteredLowWaterOre:()=>false,
 config:{drainPerSecond:.13,refillPerSecond:.015,passageWaterLimit:.55,jamEveryPumpMs:5200,pumpHeartbeatMaxMs:1200,staminaPerSecond:2,blockageStrikes:3}});
 function save(next:Omit<FerryRow,'revision'>){const value={...next,revision:row.revision+1};o.inventory.commitFerry(value);row=value;}
 function sync(){
  const p=pump.projected(),night=o.water.tonight().nightOrdinal;
  o.water.setPumpOffset(p?.passageOpen&&pumpNight===night?-1:0);
  const r=row.rider;if(!r)return;
  const c=o.checkpoint(r.principal);
  if(c&&c.revision>r.revision){save({dock:r.stage==='exit'?opposite(row.dock):row.dock});return;}
  if(!c||c.revision!==r.revision||c.domain!==domain||o.water.tonight().level!=='mid'){save({dock:row.dock});return;}
  if(r.stage==='traveling'&&o.now()-(r.departedAt??Infinity)>=travelMs)save({dock:row.dock,rider:{...r,stage:'arrived'}});
 }
 function own(c:UndergroundContext){const r=row.rider;return c.domainId===domain&&r?.principal===c.principalId&&r.revision===c.domainRevision?r:undefined;}
 function pumpView(){const p=pump.projected();return p?{snapshot:{...p,operator:p.lastPumpAtMs!==undefined&&o.now()-p.lastPumpAtMs<=1200?p.operator:undefined},passageOpen:p.passageOpen,ferryRunning:o.water.tonight().level==='mid',lightBudget:2}:undefined;}
 function ferryView(){
  const level=o.water.tonight().level,r=row.rider,d=row.dock;
  if(level!=='mid')return {revision:row.revision,state:level==='low'?'grounded':'stopped',progress:0};
  if(!r)return {revision:row.revision,state:d+'-docked',progress:0};
  const arrived=r.stage==='arrived'||r.stage==='exit';
  return {revision:row.revision,state:arrived?opposite(d)+'-boarded':r.stage==='traveling'?'traveling-to-'+opposite(d):d+'-'+r.stage,
    progress:arrived?1:r.stage==='traveling'?Math.max(0,Math.min(1,(o.now()-r.departedAt!)/travelMs)):0,riderId:r.principal};
 }
 function landing(c:UndergroundContext,t:string){sync();const r=own(c);if(t!==domain||r?.stage!=='exit'||distance(r.foot,c.foot)>.04)return;const p=o.piers(c)?.[opposite(row.dock)];if(p&&o.supports(p))return {...p,yaw:c.foot.yaw};}
 const runtime:MountedUndergroundRuntime={
  tick:sync,
  action(c,input){
   if(c.domainId!==domain||!o.admitted(c)||!input||typeof input!=='object')return false;
   const v=input as Record<string,unknown>;
   sync();
   if(v.action==='pump'&&row.rider?.principal!==c.principalId){
    if(!Number.isSafeInteger(v.expectedRevision)||typeof v.role!=='string'||typeof v.hold!=='boolean')return false;
    const rev=Number(v.expectedRevision);contact=c;
    if(v.role==='pump'&&v.hold){const s=pump.snapshot();if(s.operator&&s.operator!==c.principalId&&o.now()-(s.lastPumpAtMs??0)<=1200){contact=undefined;return false;}}
    try{
     if(v.role==='pump'){if(v.hold){const result=pump.pump(c.principalId,rev);sync();return result==='pumping'||result==='jammed';}return pump.release(c.principalId,rev);}
     if(!['journal','open-cover','strike-blockage','reset-lever'].includes(v.role))return false;
     const result=pump.interact(c.principalId,rev,v.role as PumpHouseAction);sync();return result!=='rejected';
    }finally{contact=undefined;}
   }
   if(v.action!=='ferry'||v.expectedRevision!==row.revision||o.water.tonight().level!=='mid')return false;
   const piers=o.piers(c);if(!piers)return false;
   const r=own(c);
   if(v.operation==='board'&&!row.rider&&distance(c.foot,piers[row.dock])<=1.45&&o.supports(c.foot)&&o.supports(piers[opposite(row.dock)])){
    save({dock:row.dock,rider:{principal:c.principalId,revision:c.domainRevision,foot:{...c.foot},stage:'boarded'}});return true;}
   if(!r||distance(r.foot,c.foot)>.04)return false;
   if(v.operation==='pole'&&r.stage==='boarded'){save({dock:row.dock,rider:{...r,stage:'ready'}});return true;}
   if(v.operation==='travel'&&r.stage==='ready'){save({dock:row.dock,rider:{...r,stage:'traveling',departedAt:o.now()}});return true;}
   if(v.operation==='disembark'&&r.stage==='arrived'){save({dock:row.dock,rider:{...r,stage:'exit'}});return true;}
   return false;
  },
  snapshot(c){if(c.domainId!==domain)return {};sync();return {pump:pumpView(),riverWater:o.water.tonight(),pumpOwnPickaxe:o.inventory.inventory(c.principalId)?.pickaxe===true,ferry:ferryView(),ferryExitReady:own(c)?.stage==='exit',ferryDepartedAt:row.rider?.stage==='traveling'?row.rider.departedAt:undefined,undergroundStamina:o.inventory.undergroundStamina(c.principalId,o.now())};},
  blocksMotion(c){return !!own(c);},
  allowsTransfer(c,t){const r=own(c);return !r||t===domain&&r.stage==='exit';},
  transportLanding:landing,
  protectedArrival(c){const foot=landing(c,domain);if(foot&&row.revision>0)return {kind:'ferry',tripId:row.revision,targetDomain:domain,foot};}
 };
 return {runtime,pumpView,ferryView};
}
