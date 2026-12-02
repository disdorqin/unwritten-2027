import {createZodiacStarStoneAuthority} from './zodiac-star-stone-authority.js';
import {zodiacStarStoneIds,type ScatteredStarStoneId,type StarStoneLocation,type ZodiacStarStoneStore} from '../shared/zodiac-star-stones.js';
import type {UndergroundContext} from './underground-interlayer-transport.js';

export type MountedStoneSite=Readonly<{id:ScatteredStarStoneId;origin:StarStoneLocation;stand:StarStoneLocation;verb:string;steps:number;nightOnly?:boolean;reach?:number;authoredArt?:boolean}>;
export type MountedZodiacGeometry=Readonly<{sites:readonly MountedStoneSite[];ring:StarStoneLocation;supports:(p:StarStoneLocation)=>boolean;approach?:(from:StarStoneLocation,to:StarStoneLocation)=>boolean;available?:(id:ScatteredStarStoneId)=>boolean;canAcquire?:(id:ScatteredStarStoneId,c:UndergroundContext)=>boolean}>;
type Contact=Readonly<{peerId:number;context:UndergroundContext;available:boolean;down:boolean}>;
const near=(a:StarStoneLocation,b:StarStoneLocation,r:number)=>a.layer===b.layer&&Math.abs(a.height-b.height)<=.55&&Math.hypot(a.east-b.east,a.north-b.north)<=r;
const position=(c:UndergroundContext):StarStoneLocation=>({layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height});
export function createMountedZodiacRuntime(o:{geometry:MountedZodiacGeometry;store:ZodiacStarStoneStore;now:()=>number;nightOpen:()=>boolean}){
 const contacts=new Map<number,Contact>();
 const prepared=new Map<number,{id:ScatteredStarStoneId;revision:number;count:number;at:number}>();
 const sites=new Map(o.geometry.sites.map(s=>[s.id,s]));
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
  for(const [id,c] of contacts)if(!live.has(id)){authority.releaseCarrier(id,position(c.context));contacts.delete(id);prepared.delete(id);}
  for(const c of next){
   const prior=contacts.get(c.peerId);
   if(c.down){authority.releaseCarrier(c.peerId,position(prior?.context??c.context));prepared.delete(c.peerId);}
   contacts.set(c.peerId,c);
   if(!c.down)authority.trackCarrier(c.peerId);
   const s=prepared.get(c.peerId);
   if(s&&!near(position(c.context),sites.get(s.id)!.stand,1.2))prepared.delete(c.peerId);
  }
  authority.tick();
 }
 function action(c:Contact,value:unknown){
  if(!c.available||c.down||!value||typeof value!=='object')return false;
  const i=value as Record<string,unknown>;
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
  if(state.phase!=='origin'||!near(p,site.stand,site.reach??1.0)||site.nightOnly&&!o.nightOpen()||o.geometry.available?.(id)===false||o.geometry.canAcquire?.(id,c.context)===false||o.geometry.approach?.(p,site.stand)===false)return false;
  if(i.action==='prepare'&&site.steps>0){
   const old=prepared.get(c.peerId),now=o.now();
   if(old&&old.id===id&&old.revision===revision&&now-old.at<200)return false;
   const count=old&&old.id===id&&old.revision===revision?old.count+1:1;
   prepared.set(c.peerId,{id,revision,count:Math.min(site.steps,count),at:now});return true;
  }
  if(i.action!=='pickup')return false;
  const prep=prepared.get(c.peerId);
  if(site.steps>0&&(!prep||prep.id!==id||prep.revision!==revision||prep.count<site.steps))return false;
  const ok=authority.pickup(c.peerId,id,revision);if(ok)prepared.delete(c.peerId);return ok;
 }
 function snapshot(c:Contact){
  const p=position(c.context),prep=prepared.get(c.peerId);
  return {...authority.snapshot(p.layer),domainId:p.layer,domainRevision:c.context.domainRevision,carried:authority.carriedBy(c.peerId),
   ring:o.geometry.ring,sites:o.geometry.sites.filter(s=>s.origin.layer===p.layer).map(s=>({...s,prepared:prep?.id===s.id?prep.count:0,available:(!s.nightOnly||o.nightOpen())&&o.geometry.available?.(s.id)!==false}))};
 }
 return {authority,observe,action,snapshot};
}
