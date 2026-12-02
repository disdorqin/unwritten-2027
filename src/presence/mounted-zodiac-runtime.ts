import {createZodiacStarStoneAuthority} from './zodiac-star-stone-authority.js';
import {zodiacStarStoneIds,type ScatteredStarStoneId,type StarStoneLocation,type ZodiacStarStoneStore} from '../shared/zodiac-star-stones.js';
import type {UndergroundContext} from './underground-interlayer-transport.js';

export type MountedStoneSite=Readonly<{id:ScatteredStarStoneId;origin:StarStoneLocation;stand:StarStoneLocation;verb:string;steps:number;nightOnly?:boolean;reach?:number;authoredArt?:boolean;preparation?:Readonly<{kind:'chop';minGapMs:number;maxGapMs:number}|{kind:'overnight';bed:StarStoneLocation;nightAt:(time:number)=>boolean;stay:(p:StarStoneLocation)=>boolean}|{kind:'guide';entry:StarStoneLocation;stay:(p:StarStoneLocation)=>boolean}>}>;
export type MountedStoneSiteView=Omit<MountedStoneSite,'preparation'>&Readonly<{prepared:number;available:boolean;prepareStand?:StarStoneLocation;preparationKind?:'guide'|'overnight';resting?:boolean;canRest?:boolean}>;
export type MountedZodiacGeometry=Readonly<{sites:readonly MountedStoneSite[];ring:StarStoneLocation;supports:(p:StarStoneLocation)=>boolean;approach?:(from:StarStoneLocation,to:StarStoneLocation)=>boolean;available?:(id:ScatteredStarStoneId)=>boolean;canAcquire?:(id:ScatteredStarStoneId,c:UndergroundContext)=>boolean}>;
type Contact=Readonly<{peerId:number;context:UndergroundContext;available:boolean;down:boolean}>;
const near=(a:StarStoneLocation,b:StarStoneLocation,r:number)=>a.layer===b.layer&&Math.abs(a.height-b.height)<=.55&&Math.hypot(a.east-b.east,a.north-b.north)<=r;
const position=(c:UndergroundContext):StarStoneLocation=>({layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height});
export function createMountedZodiacRuntime(o:{geometry:MountedZodiacGeometry;store:ZodiacStarStoneStore;now:()=>number;nightOpen:()=>boolean}){
 const contacts=new Map<number,Contact>();
 const prepared=new Map<number,{id:ScatteredStarStoneId;revision:number;count:number;at:number}>();
 const sites=new Map(o.geometry.sites.map(s=>[s.id,s]));
 const resting=new Map<number,{id:ScatteredStarStoneId;revision:number;startedAt:number;lastAt:number;complete:boolean}>();
 const clear=(id:number)=>{prepared.delete(id);resting.delete(id);};
 function advanceRest(c:Contact){
  const r=resting.get(c.peerId);if(!r||r.complete)return;
  const q=sites.get(r.id)?.preparation,p=position(c.context),now=o.now();
  if(q?.kind!=='overnight'||c.down||!c.available||!q.stay(p)||!o.geometry.supports(p)||now<r.lastAt||now-r.lastAt>3000){clear(c.peerId);return;}
  if(!q.nightAt(now)){
   if(now-r.startedAt>=60_000){r.complete=true;prepared.set(c.peerId,{id:r.id,revision:r.revision,count:1,at:now});}
   else clear(c.peerId);
  }else r.lastAt=now;
 }
 const authority=createZodiacStarStoneAuthority({
  nowMs:o.now,origin:id=>sites.get(id)?.origin,
  playerPosition:player=>{const c=contacts.get(player);return c?position(c.context):undefined;},
  canPickup:(_,from,at)=>o.geometry.supports(from)&&near(from,at,2.5),
  canDeposit:(_,from)=>o.geometry.supports(from)&&near(from,o.geometry.ring,1.2)&&(o.geometry.approach?.(from,o.geometry.ring)??true),
  // The authored Xiaowei witness/handoff is not a generic bell-game receipt.
  // No story key can be manufactured from a client claim or clock alone.
  xiaoweiScene:()=>({atRingPassage:false,atNewYearsEveWitness:false,bellHandoffConfirmed:false}),
 },o.store);
 function observe(next:readonly Contact[]){
  const live=new Set(next.map(c=>c.peerId));
  for(const [id,c] of contacts)if(!live.has(id)){authority.releaseCarrier(id,position(c.context));contacts.delete(id);clear(id);}
  for(const c of next){
   const prior=contacts.get(c.peerId);
   if(c.down){authority.releaseCarrier(c.peerId,position(prior?.context??c.context));clear(c.peerId);}
   contacts.set(c.peerId,c);
   if(!c.down)authority.trackCarrier(c.peerId);
   advanceRest(c);
   const s=prepared.get(c.peerId),r=resting.get(c.peerId),q=s&&sites.get(s.id)?.preparation;
   if(s&&(q?.kind==='overnight'?(!r?.complete||!q.stay(position(c.context))):q?.kind==='guide'?!q.stay(position(c.context)):!near(position(c.context),sites.get(s.id)!.stand,1.2)))clear(c.peerId);
  }
  authority.tick();
 }
 function action(c:Contact,value:unknown){
  if(!c.available||c.down||!value||typeof value!=='object')return false;
  const i=value as Record<string,unknown>;
  if(Object.keys(i).some(k=>!['action','id','revision'].includes(k)))return false;
  if(typeof i.id!=='string'||!zodiacStarStoneIds.includes(i.id as never)||!Number.isSafeInteger(i.revision)||Number(i.revision)<0)return false;
  const id=i.id as typeof zodiacStarStoneIds[number],revision=Number(i.revision),p=position(c.context);
  if(!o.geometry.supports(p))return false;
  contacts.set(c.peerId,c);
  if(i.action==='deposit')return !!authority.deposit(c.peerId,id,revision);
  if(id==='goat')return false;
  const site=sites.get(id),state=authority.snapshot(p.layer).stones.find(s=>s.id===id&&s.revision===revision);
  if(!site||!state||authority.carriedBy(c.peerId).length)return false;
  if(state.phase==='dropped'&&state.dropPosition&&i.action==='pickup'){
   const drop=state.dropPosition;
   const at={...drop,layer:drop.area};return near(p,at,1.2)&&(o.geometry.approach?.(p,at)??true)&&authority.pickup(c.peerId,id,revision);
  }
  const q=site.preparation;
  if(state.phase!=='origin'||site.nightOnly&&!o.nightOpen()||o.geometry.available?.(id)===false||o.geometry.canAcquire?.(id,c.context)===false)return false;
  if(q?.kind==='guide'&&i.action==='prepare'){
   if(!near(p,q.entry,.8)||o.geometry.approach?.(p,q.entry)===false)return false;
   prepared.set(c.peerId,{id,revision,count:site.steps,at:o.now()});return true;
  }
  if(q?.kind==='overnight'&&i.action==='prepare'){
   const now=o.now(),old=resting.get(c.peerId);
   if(old||!q.nightAt(now)||!near(p,q.bed,.8)||o.geometry.approach?.(p,q.bed)===false)return false;
   resting.set(c.peerId,{id,revision,startedAt:now,lastAt:now,complete:false});return true;
  }
  if(!near(p,site.stand,site.reach??1.0)||o.geometry.approach?.(p,site.stand)===false)return false;
  if(q?.kind==='chop'){
   const e=site.origin.east-p.east,n=site.origin.north-p.north,d=Math.hypot(e,n);
   if(!Number.isFinite(c.context.foot.yaw)||d>.1&&(e*Math.sin(c.context.foot.yaw)+n*Math.cos(c.context.foot.yaw))/d<Math.cos(.65))return false;
  }
  if(i.action==='prepare'&&site.steps>0){
   const old=prepared.get(c.peerId),now=o.now();
   const same=old&&old.id===id&&old.revision===revision,gap=now-(old?.at??-Infinity);
   if(same&&gap<(q?.kind==='chop'?q.minGapMs:200))return false;
   const count=same&&(q?.kind!=='chop'||gap<=q.maxGapMs)?old.count+1:1;
   prepared.set(c.peerId,{id,revision,count:Math.min(site.steps,count),at:now});return true;
  }
  if(i.action!=='pickup')return false;
  const prep=prepared.get(c.peerId);
  if(site.steps>0&&(!prep||prep.id!==id||prep.revision!==revision||prep.count<site.steps))return false;
  if(q?.kind==='overnight'&&(!resting.get(c.peerId)?.complete||!q.stay(p)))return false;
  const ok=authority.pickup(c.peerId,id,revision);if(ok)clear(c.peerId);return ok;
 }
 function snapshot(c:Contact){
  const p=position(c.context),prep=prepared.get(c.peerId);
  return {...authority.snapshot(p.layer),domainId:p.layer,domainRevision:c.context.domainRevision,carried:authority.carriedBy(c.peerId),
   ring:o.geometry.ring,sites:o.geometry.sites.filter(s=>s.origin.layer===p.layer).map(({preparation:q,...s}):MountedStoneSiteView=>({...s,prepared:prep?.id===s.id?prep.count:0,available:(!s.nightOnly||o.nightOpen())&&o.geometry.available?.(s.id)!==false,...(q?.kind==='overnight'?{prepareStand:q.bed,resting:resting.get(c.peerId)?.id===s.id&&!resting.get(c.peerId)?.complete,canRest:q.nightAt(o.now()),preparationKind:'overnight' as const}:q?.kind==='guide'?{prepareStand:q.entry,preparationKind:'guide' as const}: {})}))};
 }
 return {authority,observe,action,snapshot};
}
