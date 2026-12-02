import {weiyangElevatorSpec,type WeiyangDeckId,type WeiyangPassengerFoot} from './goal-b-weiyang-main-ring';
import type {createGoalBWeiyangScene} from './goal-b-weiyang-scene';
import {validElevatorIntent,type ElevatorPresentation,type ElevatorPacket} from '../../../src/shared/goal-b-elevator-wire';
type Ship=Awaited<ReturnType<typeof createGoalBWeiyangScene>>;
type Foot=Readonly<WeiyangPassengerFoot&{yaw:number}>;
type Context=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:Foot;fresh:boolean;connected:boolean}>;
import type {WeiyangElevatorReceipt} from '../../../src/presence/weiyang-elevator-journal';
export type {WeiyangElevatorReceipt} from '../../../src/presence/weiyang-elevator-journal';
type Trip=NonNullable<WeiyangElevatorReceipt['trip']>;
export type WeiyangElevatorIntent=Readonly<{action:'call'|'ride';target:WeiyangDeckId}|{action:'exit'}>;
export type WeiyangElevatorHost=Readonly<{
 now():number;
 context(id:string):Context|undefined;
 read():WeiyangElevatorReceipt;
 /** Compare the one cabin receipt and (on exit) the rider's accepted
  * guest checkpoint in a durable transaction. Never grant membership. */
 commit(prior:WeiyangElevatorReceipt,next:WeiyangElevatorReceipt,exit:Readonly<{id:string;domainRevision:number;foot:Foot}>|undefined,guard:()=>boolean):boolean|Promise<boolean>;
 /** Check all other accepted feet against the real platform and sill. */
 canDepart(rider:string|undefined):boolean;
}>;
const decks=['lower','middle','upper'] as const;
const isDeck=(v:unknown):v is WeiyangDeckId=>decks.includes(v as WeiyangDeckId);
const distance=(a:WeiyangPassengerFoot,b:WeiyangPassengerFoot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const finite=(p:Foot)=>[p.east,p.north,p.height,p.yaw].every(Number.isFinite);
/** Real, one-car mounted service; server time reconstructs the original
 * door/car reducer. Only departure/arrival receipts are durable writes.
 * The authenticated source foot is locked during the trip; the host's
 * single CAS accepts the target floor at open doors, never client height. */
export function createWeiyangElevatorAuthority(ship:Ship,host:WeiyangElevatorHost){
 const ring=ship.ring;
 let chain=Promise.resolve(),lastKey='';
 function duration(t:Trip){return 2*weiyangElevatorSpec.doorSeconds+Math.abs(ring.decks[t.to].height-ring.decks[t.from].height)/weiyangElevatorSpec.travelSpeed;}
 function valid(r:WeiyangElevatorReceipt){
  if(!r||!Number.isSafeInteger(r.revision)||r.revision<0||!isDeck(r.deck))return false;
  const t=r.trip;if(!t)return true;
  return t.from===r.deck&&isDeck(t.to)&&t.to!==t.from&&Number.isFinite(t.startedAt)&&(!t.rider||!!t.rider.id&&Number.isSafeInteger(t.rider.domainRevision)&&t.rider.domainRevision>=0&&finite(t.rider.foot)&&Math.abs(t.rider.foot.height-ring.decks[t.from].height)<.025&&Math.abs(t.rider.foot.east-ring.center.east)<=1.22&&Math.abs(t.rider.foot.north-ring.center.north)<=1.22);
 }
 function sync(r=host.read()){
  const now=host.now();if(!valid(r)||!Number.isFinite(now))return;
  const t=r.trip,elapsed=t?Math.max(0,Math.min(duration(t),(now-t.startedAt)/1000)):0;
  if(t&&now<t.startedAt)return;
  const key=JSON.stringify([r,elapsed]);
  if(key!==lastKey){
   if(!ring.restoreElevatorDock(r.deck))return;
   if(t){
    if(t.rider){
     if(!ring.boardPassenger(t.rider.foot)||!ring.requestElevatorDeck(t.to))return;
    }else if(!ring.callElevatorDeck(t.to))return;
    for(let s=elapsed;s>1e-8;){const dt=Math.min(.25,s);ring.advanceElevator(dt);s-=dt;}
   }
   lastKey=key;
  }
  const car=ring.elevatorSnapshot();
  const presentation:ElevatorPresentation={deck:r.deck,...(t?{target:t.to}:{}),elapsed,occupied:!!t?.rider};
  return {revision:r.revision,car,presentation,rider:t?.rider?.id,domainRevision:t?.rider?.domainRevision,
   passengerFoot:t?.rider?{...t.rider.foot,height:car.carHeight}:undefined,
   complete:!!t&&elapsed>=duration(t)-1e-8&&car.phase==='open'&&car.deck===t.to};
 }
 function context(id:string){const c=host.context(id);return c?.principalId===id&&c.domainId==='weiyang-hub'&&c.connected&&c.fresh&&finite(c.foot)?c:undefined;}
 function deckAt(p:Foot){return decks.find(d=>Math.abs(ring.decks[d].height-p.height)<=.025);}
 function atCall(p:Foot){const d=deckAt(p);return d&&ship.walkableAt(p.east,p.north,d)&&Math.abs(p.east-ring.center.east)<=1.3&&p.north>=ring.center.north-3.4&&p.north<=ring.center.north-2.42?d:undefined;}
 function atCar(p:Foot){const d=deckAt(p);return d&&ship.walkableAt(p.east,p.north,d)&&Math.abs(p.east-ring.center.east)<=1.22&&Math.abs(p.north-ring.center.north)<=1.22?d:undefined;}
 async function settleEmpty(){
  const r=host.read(),frame=sync(r);
  if(!frame?.complete||r.trip?.rider||!r.trip)return false;
  const next={revision:r.revision+1,deck:r.trip.to};
  const ok=await host.commit(r,next,undefined,()=>JSON.stringify(host.read())===JSON.stringify(r));
  if(ok)sync();return ok;
 }
 async function run(id:string,raw:unknown){
  if(!validElevatorIntent(raw))return false;
  await settleEmpty();
  const c=context(id),r=host.read(),frame=sync(r);if(!c||!frame)return false;
  const guard=()=>{const live=context(id);return !!live&&live.domainRevision===c.domainRevision&&distance(c.foot,live.foot)<=.035&&JSON.stringify(host.read())===JSON.stringify(r);};
  if(raw.action==='exit'){
   const rider=r.trip?.rider;if(!rider||rider.id!==id||rider.domainRevision!==c.domainRevision||!frame.complete||!frame.passengerFoot||distance(c.foot,rider.foot)>.035)return false;
   const foot=frame.passengerFoot;
   if(!frame.car.deck||!ship.walkableAt(foot.east,foot.north,frame.car.deck))return false;
   const next={revision:r.revision+1,deck:r.trip!.to};
   const ok=await host.commit(r,next,{id,domainRevision:c.domainRevision,foot},guard);if(ok)sync();return ok;
  }
  if(r.trip||frame.car.phase!=='open')return false;
  const source=raw.action==='call'?atCall(c.foot):atCar(c.foot);
  if(!source)return false;
  if(raw.action==='call'){
   if(raw.target!==source)return false; // call only to one's own physical lobby
   if(source===r.deck)return true;
  }else if(source!==r.deck||raw.target===source)return false;
  const rider=raw.action==='ride'?{id,domainRevision:c.domainRevision,foot:{...c.foot}}:undefined;
  if(!host.canDepart(rider?.id))return false;
  const next:WeiyangElevatorReceipt={revision:r.revision+1,deck:r.deck,trip:{from:r.deck,to:raw.target,startedAt:host.now(),...(rider?{rider}:{})}};
  const ok=await host.commit(r,next,undefined,()=>guard()&&host.canDepart(rider?.id));if(ok)sync();return ok;
 }
 function action(id:string,raw:unknown){const p=chain.then(()=>run(id,raw));chain=p.then(()=>{},()=>{});return p;}
 function tick(){const p=chain.then(async()=>{await settleEmpty();return sync();});chain=p.then(()=>{},()=>{});return p;}
 function packet(id:string,domainRevision:number,version:number,exitFoot?:Foot):ElevatorPacket|undefined{
  const frame=sync();if(!frame)return;
  const own=frame.rider===id&&frame.domainRevision===domainRevision,c=context(id),stationary=host.context(id);
  const acceptedFoot=!own&&stationary?.principalId===id&&stationary.connected&&stationary.domainId==='weiyang-hub'&&stationary.domainRevision===domainRevision&&finite(stationary.foot)&&deckAt(stationary.foot)?{...stationary.foot}:undefined;
  const actionReady=!!c&&c.domainRevision===domainRevision&&(own?frame.complete:
   !frame.presentation.target&&!frame.presentation.occupied&&(!!atCar(c.foot)||!!atCall(c.foot)));
  return {domainId:'weiyang-hub',domainRevision,version,frame:frame.presentation,complete:frame.complete,actionReady,
   ...(own&&frame.passengerFoot?{passengerFoot:frame.passengerFoot}:{}),...(exitFoot?{exitFoot}:{}),...(acceptedFoot?{acceptedFoot}:{})};
 }
 return {action,tick,packet,snapshot:()=>sync(),blocksMotion:(id:string)=>host.read().trip?.rider?.id===id,atCall,atCar};
}
