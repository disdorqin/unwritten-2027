import {createGoalBSkyWingReturn,type SkyWingWorld} from './goal-b-sky-wing-return';
import {validSkyWingIntent,validSkyWingRecord,type SkyWingPacket,type SkyWingRecord} from '../../../src/shared/goal-b-sky-wing-wire';
import type {WorldTransferPolicy,TransferPose} from '../../../src/presence/world-domain-transfer-router';
type Context=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:TransferPose;fresh:boolean;connected:boolean}>;
export type SkyWingHost=Readonly<{
 context(id:string):Context|undefined;
 read(id:string):SkyWingRecord|undefined;
 canUseSnowWing(id:string):boolean;
 commit(id:string,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean):boolean|Promise<boolean>;
 now():number;
 tickSeconds():number;
}>;
const dist=(a:TransferPose|{east:number;north:number;height:number},b:TransferPose|{east:number;north:number;height:number})=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
/** One adapter for C's sole durable ledger; no timer, file or permission of its own. */
export function createGoalBSkyWingRuntime(world:SkyWingWorld,host:SkyWingHost){
 const departure=world.sky.wingDeparture();
 const queues=new Map<string,Promise<unknown>>();
 const leases=new Map<string,{pitch:number;turn:number;at:number;generation:number}>();
 const generations=new Map<string,number>();
 const generation=(id:string)=>generations.get(id)??0;
 function context(id:string){
  const c=host.context(id);
  return c?.principalId===id&&c.connected&&c.domainId==='sky'&&Number.isSafeInteger(c.domainRevision)&&c.domainRevision>=0&&[c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite)?c:undefined;
 }
 function current(id:string,c=context(id)){
  const r=c&&host.read(id);return validSkyWingRecord(r)&&r.domainRevision===c?.domainRevision?r:undefined;
 }
 function locked(r:SkyWingRecord|undefined){return r?.checkpoint?.status==='flying'||r?.checkpoint?.status==='landed';}
 function restore(r:SkyWingRecord){
  const engine=createGoalBSkyWingReturn(world);
  return !r.checkpoint||engine.restore(r.checkpoint)?engine:undefined;
 }
 function run<T>(id:string,f:()=>Promise<T>){
  const p=(queues.get(id)??Promise.resolve()).then(f);
  const q=p.catch(()=>undefined);queues.set(id,q);void q.then(()=>{if(queues.get(id)===q)queues.delete(id);});return p;
 }
 function release(id:string){leases.delete(id);generations.set(id,generation(id)+1);}
 async function commit(id:string,c:Context,r:SkyWingRecord,next:SkyWingRecord,g:number){
  if(!validSkyWingRecord(next)||next.revision!==r.revision+1)return false;
  const guard=()=>{const live=context(id),row=live&&current(id,live);return !!live&&live.domainRevision===c.domainRevision&&dist(live.foot,c.foot)<=.035&&row?.revision===r.revision&&generation(id)===g&&host.canUseSnowWing(id);};
  return !!await host.commit(id,r,next,guard);
 }
 async function actionOnce(id:string,raw:unknown){
  if(!validSkyWingIntent(raw))return false;
  if(raw.action==='release'){release(id);return true;}
  const c=context(id),r=c&&current(id,c),g=generation(id);
  if(!c?.fresh||!r||!departure||!host.canUseSnowWing(id))return false;
  if(raw.action==='launch'){
   if(locked(r))return false;
   const engine=createGoalBSkyWingReturn(world);
   if(!engine.launch(true,c.foot))return false;
   const next={...r,revision:r.revision+1,checkpoint:engine.checkpoint()!};
   const ok=await commit(id,c,r,next,g);if(ok)leases.delete(id);return ok;
  }
  if(raw.action!=='controls'||r.checkpoint?.status!=='flying'||raw.controls.sequence<=r.inputSequence)return false;
  const next={...r,revision:r.revision+1,inputSequence:raw.controls.sequence};
  const ok=await commit(id,c,r,next,g);
  if(ok&&generation(id)===g)leases.set(id,{pitch:raw.controls.pitch,turn:raw.controls.turn,at:host.now(),generation:g});
  return ok;
 }
 async function tickOnce(id:string){
  const c=context(id),r=c&&current(id,c),g=generation(id);
  if(!c||r?.checkpoint?.status!=='flying'||!host.canUseSnowWing(id))return false;
  const engine=restore(r),seconds=host.tickSeconds(),now=host.now();
  if(!engine||!Number.isFinite(seconds)||seconds<=0||seconds>.1||!Number.isFinite(now))return false;
  const l=leases.get(id);
  const input=l&&l.generation===g&&now>=l.at&&now-l.at<=1800?{pitch:l.pitch,turn:l.turn}:{pitch:0,turn:0};
  engine.tick(seconds,input);
  const next={...r,revision:r.revision+1,checkpoint:engine.checkpoint()!};
  const ok=await commit(id,c,r,next,g);if(ok&&next.checkpoint.status!=='flying')leases.delete(id);return ok;
 }
 function snapshot(id:string,version:number):SkyWingPacket|undefined{
  const c=context(id),r=c&&current(id,c);if(!c||!r||!departure)return;
  const arrival=r.checkpoint?.status==='landed'?restore(r)?.snapshot().arrival:undefined;
  const packet:SkyWingPacket={domainId:'sky',domainRevision:c.domainRevision,version,departure,record:r,
   launchReady:!locked(r)&&c.fresh&&host.canUseSnowWing(id)&&dist(c.foot,departure)<=.35&&world.sky.supportsStep(c.foot,c.foot),
   ...(arrival?{arrivalDomain:arrival.domainId}:{})};
  if(r.checkpoint?.status==='landed'&&!arrival)return;
  return packet;
 }
 const transfer:WorldTransferPolicy={
  accepts:(s,t)=>s==='sky'&&['town','mountain','west','summit'].includes(t),
  resolve(req,id){
   const c=context(id),r=c&&current(id,c);
   if(req.principalId!==id||!c||!r||r.checkpoint?.status!=='landed'||!host.canUseSnowWing(id)||req.sourceDomain!=='sky'||req.sourceRevision!==c.domainRevision||dist(req.acceptedPose,c.foot)>.035)return {kind:'rejected',reason:'locked'};
   const arrival=restore(r)?.snapshot().arrival;
   if(!arrival||arrival.domainId!==req.targetDomain)return {kind:'rejected',reason:'unsafe-landing'};
   return {kind:'accepted',targetDomain:arrival.domainId,landing:{...arrival.foot,yaw:r.checkpoint.engine.flight.heading}};
  }
 };
 return {action:(id:string,v:unknown)=>run(id,()=>actionOnce(id,v)),tick:(id:string)=>run(id,()=>tickOnce(id)),snapshot,transfer,
  blocksMotion:(id:string)=>locked(current(id)),allowsTransfer:(id:string,target:string)=>{const r=current(id);return !locked(r)||r?.checkpoint?.status==='landed'&&restore(r)?.snapshot().arrival?.domainId===target;},disconnect:release};
}
