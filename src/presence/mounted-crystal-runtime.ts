import {createUndergroundMineGate} from './underground-mine-gate.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import type {WorldTransferPolicy} from './world-domain-transfer-router.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
type Point=Readonly<{east:number;north:number;height:number}>;
type GateOptions=Parameters<typeof createUndergroundMineGate>[0];
// Structural server port: production compilation must not pull viewer/Three.js files into src.
type Contract=NonNullable<GateOptions['passage']>&Readonly<{
 frame:Point&Readonly<{yaw:number;domainId:string}>;
 room:Readonly<{origin:Point;bounds:Readonly<{width:number;depth:number;height:number}>}>;
 winch:GateOptions['winch'];returnSwitch:NonNullable<GateOptions['crystalSwitch']>;
}>;
const mine='underground/mine',crystal='underground/crystal';
export function parseMountedCrystalIntent(v:unknown){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==3)return;
 const i=v as Record<string,unknown>;
 if(i.action==='crystal-gate'&&(i.operation==='open-mine'||i.operation==='open-crystal')&&Number.isSafeInteger(i.expectedRevision)&&Number(i.expectedRevision)>=0)return {operation:i.operation,expectedRevision:Number(i.expectedRevision)};
}
/** One durable gate, backed by the original reducer and installed R30 contract.
 * The existing router alone commits the guest domain and landing. */
export function createMountedCrystalRuntime(o:{
 contract:Contract;inventory:ReturnType<typeof createUndergroundInventoryStore>;
 now:()=>number;admitted:(c:UndergroundContext)=>boolean;cleared:()=>boolean;
 certified:()=>boolean;supports:(c:UndergroundContext)=>boolean;
 seesLever:(c:UndergroundContext,side:'mine'|'crystal')=>boolean;
}){
 let accepted:UndergroundContext|undefined;
 const c=o.contract;
 const gate=createUndergroundMineGate({winch:c.winch,crystalSwitch:c.returnSwitch,passage:c,
  readAcceptedFoot:id=>accepted?.principalId===id?{...accepted.foot,playerId:id,domainId:accepted.domainId}:undefined,
  encounter:{isSectionCleared:()=>o.cleared()},now:o.now,revealMs:1500,
  initialOpen:o.inventory.crystalGateOpened(),saveOpen:o.inventory.commitCrystalGateOpen});
 const revision=(stage=gate.state())=>({closed:0,ajar:1,open:2}[stage]);
 const legal=(ctx:UndergroundContext)=>/^[a-f0-9]{32}$/.test(ctx.principalId)&&o.certified()&&o.admitted(ctx)&&o.supports(ctx);
 function crossing(ctx:UndergroundContext){
  const side=ctx.domainId===mine?'mine':ctx.domainId===crystal?'crystal':undefined;
  if(!side||!c.isAtThreshold(side,{...ctx.foot,playerId:ctx.principalId,domainId:ctx.domainId})||!legal(ctx))return;
  accepted=ctx;try{return gate.resolveTraversal(ctx.principalId)?.landing.domainId;}finally{accepted=undefined;}
 }
 const runtime:MountedUndergroundRuntime={
  action(ctx,v){
   const i=parseMountedCrystalIntent(v);if(!i||!legal(ctx)||i.expectedRevision!==revision()||gate.state()!=='closed')return false;
   const side=ctx.domainId===mine&&i.operation==='open-mine'?'mine':ctx.domainId===crystal&&i.operation==='open-crystal'?'crystal':undefined;
   if(!side||!o.seesLever(ctx,side))return false;
   accepted=ctx;try{return (side==='mine'?gate.openFromMine(ctx.principalId):gate.openFromCrystal(ctx.principalId))==='ajar';}finally{accepted=undefined;}
  },
  tick:()=>{gate.state();},
  snapshot:ctx=>{if(!o.certified()||![mine,crystal].includes(ctx.domainId))return {};
   const stage=gate.state(),target=stage==='open'?crossing(ctx):undefined;return {crystal:{...(target?{crossingTo:target}:{}),frame:c.frame,room:c.room,stage,revision:revision(stage),lightBudget:ctx.domainId===crystal?2:0}};},
  blocksMotion:()=>false,allowsTransfer:()=>true,
 };
 const transfer:WorldTransferPolicy={
  accepts:(s,t)=>s===mine&&t===crystal||s===crystal&&t===mine,
  resolve(r,id){
   const ctx={principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now:o.now()};
   if(id!==r.principalId||!legal(ctx))return {kind:'rejected',reason:'locked'};
   accepted=ctx;
   try{
    const result=gate.resolveTraversal(id);
    if(!result||result.landing.domainId!==r.targetDomain)return {kind:'rejected',reason:'crystal-gate-closed-or-off-threshold'};
    const {east,north,height,yaw}=result.landing;
    return {kind:'accepted',targetDomain:r.targetDomain,landing:{east,north,height,yaw}};
   }finally{accepted=undefined;}
  },
 };
 return {runtime,transfer,state:gate.state} as const;
}
