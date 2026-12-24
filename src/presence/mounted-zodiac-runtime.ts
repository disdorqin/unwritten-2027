import {createZodiacStarStoneAuthority} from './zodiac-star-stone-authority.js';
import {zodiacStarStoneIds,type ScatteredStarStoneId,type StarStoneLocation,type ZodiacStarStoneStore} from '../shared/zodiac-star-stones.js';
import type {UndergroundContext} from './underground-interlayer-transport.js';
import {townCeremonyMidnight,ceremonyLateWindowMs} from './ceremony-arrival.js';

export type MountedStoneSite=Readonly<{id:ScatteredStarStoneId;origin:StarStoneLocation;stand:StarStoneLocation;verb:string;steps:number;nightOnly?:boolean;reach?:number;authoredArt?:boolean;preparation?:Readonly<{kind:'chop';minGapMs:number;maxGapMs:number}|{kind:'overnight';bed:StarStoneLocation;nightAt:(time:number)=>boolean;stay:(p:StarStoneLocation)=>boolean}|{kind:'guide';entry:StarStoneLocation;stay:(p:StarStoneLocation)=>boolean}|{kind:'orbit';center:StarStoneLocation;minRadius:number;maxRadius:number}>}>;
export type MountedStoneSiteView=Omit<MountedStoneSite,'preparation'>&Readonly<{prepared:number;available:boolean;prepareStand?:StarStoneLocation;preparationKind?:'guide'|'overnight'|'orbit';resting?:boolean;canRest?:boolean}>;
export type XiaoweiStoryGeometry=Readonly<{route:readonly StarStoneLocation[];nightAt:(time:number)=>boolean}>;
export type XiaoweiStoryView=Readonly<{phase:'approach'|'resonance'|'return'|'witness'|'complete';point:StarStoneLocation;yaw:number;speed:number;canHandoff:boolean}>;
export type MountedZodiacGeometry=Readonly<{story?:XiaoweiStoryGeometry;sites:readonly MountedStoneSite[];ring:StarStoneLocation;supports:(p:StarStoneLocation)=>boolean;approach?:(from:StarStoneLocation,to:StarStoneLocation)=>boolean;available?:(id:ScatteredStarStoneId)=>boolean;canAcquire?:(id:ScatteredStarStoneId,c:UndergroundContext)=>boolean}>;
export const zodiacOrbitIdleMs=3000;
type Contact=Readonly<{peerId:number;context:UndergroundContext;available:boolean;down:boolean;motionVersion?:number;orbitHold?:boolean}>;
const near=(a:StarStoneLocation,b:StarStoneLocation,r:number)=>a.layer===b.layer&&Math.abs(a.height-b.height)<=.55&&Math.hypot(a.east-b.east,a.north-b.north)<=r;
const position=(c:UndergroundContext):StarStoneLocation=>({layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height});
export function createMountedZodiacRuntime(o:{geometry:MountedZodiacGeometry;store:ZodiacStarStoneStore;now:()=>number;nightOpen:()=>boolean;ceremonyStartAt?:number}){
 const contacts=new Map<number,Contact>();
 const prepared=new Map<number,{id:ScatteredStarStoneId;revision:number;count:number;at:number}>();
 const sites=new Map(o.geometry.sites.map(s=>[s.id,s]));
 const resting=new Map<number,{id:ScatteredStarStoneId;revision:number;startedAt:number;lastAt:number;complete:boolean}>();
 const orbits=new Map<number,{revision:number;last:StarStoneLocation;angle:number;travel:number;at:number;motionVersion?:number}>();
 const clear=(id:number)=>{prepared.delete(id);resting.delete(id);orbits.delete(id);};
 function advanceOrbit(c:Contact){
  const s=sites.get('tiger'),q=s?.preparation,r=orbits.get(c.peerId);
  if(!s||q?.kind!=='orbit'||!r)return;
  const p=position(c.context),now=o.now(),radius=Math.hypot(p.east-q.center.east,p.north-q.center.north);
  // A delayed heartbeat may hold the same accepted foot through the
  // orbit's existing idle budget. It never advances an angle or grants an action.
  const repeat=c.motionVersion!==undefined&&r.motionVersion===c.motionVersion;
  if((!c.available&&!(repeat&&c.orbitHold))||c.down||p.layer!==q.center.layer||Math.abs(p.height-q.center.height)>.12||radius<q.minRadius||radius>q.maxRadius||!o.geometry.supports(p)||now-r.at>zodiacOrbitIdleMs||now<r.at){clear(c.peerId);return;}
  // The same accepted pose may appear in both the packet path and the
  // periodic AOI observer. It must not shorten the next legal sample's
  // elapsed interval or count the same angle again. Validity checks above
  // still run for stale/down/unsupported contact.
  if(repeat)return;
  const angle=Math.atan2(p.east-q.center.east,p.north-q.center.north);
  const delta=Math.atan2(Math.sin(angle-r.angle),Math.cos(angle-r.angle)),distance=Math.hypot(p.east-r.last.east,p.north-r.last.north);
  if(Math.abs(delta)>.55||distance>1.5||distance>Math.max(.08,6*(now-r.at)/1000)||!(o.geometry.approach?.(r.last,p)??false)){clear(c.peerId);return;}
  r.travel+=delta;r.angle=angle;r.last=p;r.at=now;r.motionVersion=c.motionVersion;
  prepared.set(c.peerId,{id:'tiger',revision:r.revision,count:Math.min(s.steps,Math.floor((Math.abs(r.travel)+1e-6)/(2*Math.PI))),at:now});
 }
 function advanceRest(c:Contact){
  const r=resting.get(c.peerId);if(!r||r.complete)return;
  const q=sites.get(r.id)?.preparation,p=position(c.context),now=o.now();
  if(q?.kind!=='overnight'||c.down||!c.available||!q.stay(p)||!o.geometry.supports(p)||now<r.lastAt||now-r.lastAt>3000){clear(c.peerId);return;}
  if(!q.nightAt(now)){
   if(now-r.startedAt>=60_000){r.complete=true;prepared.set(c.peerId,{id:r.id,revision:r.revision,count:1,at:now});}
   else clear(c.peerId);
  }else r.lastAt=now;
 }
 const story=o.geometry.story,route=story?.route;
 const lengths=route?.map((p,i)=>i?Math.hypot(p.east-route[i-1]!.east,p.north-route[i-1]!.north,p.height-route[i-1]!.height):0)??[];
 const metres=lengths.reduce((a,b)=>a+b,0),duration=metres/1.1*1000;
 const witness=route?.[0],ringEnd=route?.at(-1);
 const ceremonyAt=o.ceremonyStartAt??townCeremonyMidnight;
 // The original flight/landing lead is not the sheep handoff. The
 // first key only opens from the actual Beijing midnight.
 const ceremonyOpen=()=>o.now()>=ceremonyAt&&o.now()<ceremonyAt+ceremonyLateWindowMs;
 const storyReady=!!story&&!!witness&&!!ringEnd&&metres>0&&route!.every(p=>p.layer==='town'&&o.geometry.supports(p))&&near(ringEnd,o.geometry.ring,.2)&&route!.every((p,i)=>!i||(o.geometry.approach?.(route![i-1]!,p)??false)&&(o.geometry.approach?.(p,route![i-1]!)??false));
 let phase:XiaoweiStoryView['phase']|undefined,phaseAt=0,handoff=false;
 const sample=(reverse:boolean,fraction:number)=>{
  const distance=Math.min(1,Math.max(0,reverse?1-fraction:fraction))*metres;
  let travelled=0;
  for(let i=1;i<route!.length;i++){
   const length=lengths[i]!;
   if(length<=0)continue;
   if(distance<=travelled+length||i===route!.length-1){
    const a=route![i-1]!,b=route![i]!,t=Math.min(1,Math.max(0,(distance-travelled)/length));
    return {point:{layer:'town',east:a.east+(b.east-a.east)*t,north:a.north+(b.north-a.north)*t,height:a.height+(b.height-a.height)*t},yaw:Math.atan2(b.east-a.east,b.north-a.north)+(reverse?Math.PI:0)};
   }
   travelled+=length;
  }
  return {point:ringEnd!,yaw:0};
 };
 function storyView():XiaoweiStoryView|undefined{
  if(!storyReady||!phase||phase==='complete'&&o.now()-phaseAt>=4000)return;
  const moving=phase==='approach'||phase==='return';
  const p=moving?sample(phase==='return',(o.now()-phaseAt)/duration):{point:phase==='resonance'?ringEnd!:witness!,yaw:0};
  return {...p,phase,speed:moving?1.1:0,canHandoff:phase==='witness'&&ceremonyOpen()};
 }
 const authority=createZodiacStarStoneAuthority({
  nowMs:o.now,origin:id=>sites.get(id)?.origin,
  playerPosition:player=>{const c=contacts.get(player);return c?position(c.context):undefined;},
  canPickup:(_,from,at)=>o.geometry.supports(from)&&near(from,at,2.5),
  canDeposit:(_,from)=>o.geometry.supports(from)&&near(from,o.geometry.ring,1.2)&&(o.geometry.approach?.(from,o.geometry.ring)??true),
  xiaoweiScene:()=>({atRingPassage:storyReady&&phase==='resonance',atNewYearsEveWitness:storyReady&&phase==='witness'&&ceremonyOpen(),bellHandoffConfirmed:handoff}),
 },o.store);
 function advanceStory(){
  if(!storyReady)return;
  const s=authority.snapshot(),now=o.now();
  if(s.firstKeyLit){if(phase!=='complete'){phase='complete';phaseAt=now-4000;}return;}
  if(s.ringCount!==11)return;
  if(!phase){
   if(s.goatRevealed){phase='witness';phaseAt=now;}
   else if(story!.nightAt(now)){phase='approach';phaseAt=now;}
   return;
  }
  if(phase==='approach'&&now-phaseAt>=duration){phase='resonance';phaseAt=now;}
  if(phase==='resonance'){
   if(!s.goatRevealed)authority.recordXiaoweiResonance();
   if(authority.snapshot().goatRevealed&&now-phaseAt>=4000){phase='return';phaseAt=now;}
  }
  if(phase==='return'&&now-phaseAt>=duration){phase='witness';phaseAt=now;}
 }
 function observe(next:readonly Contact[],connected?:ReadonlySet<number>){
  const grounded=new Set(next.map(c=>c.peerId)),live=connected??grounded;
  // Absence of a certified interaction foot is not a disconnect: airborne
  // steps and protected transport can temporarily suppress contact. Keep
  // the last accepted carrier position, but invalidate preparation timers.
  for(const [id,c] of contacts)if(!grounded.has(id)){
   clear(id);
   if(!live.has(id)){authority.releaseCarrier(id,position(c.context));contacts.delete(id);}
  }
  for(const c of next){
   const prior=contacts.get(c.peerId);
   if(c.down){authority.releaseCarrier(c.peerId,position(prior?.context??c.context));clear(c.peerId);}
   contacts.set(c.peerId,c);
   if(!c.down)authority.trackCarrier(c.peerId);
   advanceRest(c);advanceOrbit(c);
   const s=prepared.get(c.peerId),r=resting.get(c.peerId),q=s&&sites.get(s.id)?.preparation;
   if(s&&(q?.kind==='overnight'?(!r?.complete||!q.stay(position(c.context))):q?.kind==='guide'?!q.stay(position(c.context)):q?.kind==='orbit'?!orbits.has(c.peerId):!near(position(c.context),sites.get(s.id)!.stand,1.2)))clear(c.peerId);
  }
  authority.tick();advanceStory();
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
  if(id==='goat'){
   if(i.action!=='handoff'||revision!==0||!storyReady||phase!=='witness'||!ceremonyOpen()||!near(p,witness!,1.2)||!(o.geometry.approach?.(p,witness!)??false)||authority.carriedBy(c.peerId).length)return false;
   handoff=true;
   try{const ok=!!authority.inlayGoatAtFinale();if(ok){phase='complete';phaseAt=o.now();}return ok;}finally{handoff=false;}
  }
  const site=sites.get(id),state=authority.snapshot(p.layer).stones.find(s=>s.id===id&&s.revision===revision);
  if(!site||!state||authority.carriedBy(c.peerId).length)return false;
  if(state.phase==='dropped'&&state.dropPosition&&i.action==='pickup'){
   const drop=state.dropPosition;
   const at={...drop,layer:drop.area};return near(p,at,1.2)&&(o.geometry.approach?.(p,at)??true)&&authority.pickup(c.peerId,id,revision);
  }
  const q=site.preparation;
  if(state.phase!=='origin'||site.nightOnly&&!o.nightOpen()||o.geometry.available?.(id)===false||o.geometry.canAcquire?.(id,c.context)===false)return false;
  if(q?.kind==='orbit'&&i.action==='prepare'){
   if(orbits.has(c.peerId)||!near(p,site.stand,site.reach??.65)||!(o.geometry.approach?.(p,site.stand)??false))return false;
   const radius=Math.hypot(p.east-q.center.east,p.north-q.center.north);
   if(radius<q.minRadius||radius>q.maxRadius)return false;
   clear(c.peerId);
   orbits.set(c.peerId,{revision,last:p,angle:Math.atan2(p.east-q.center.east,p.north-q.center.north),travel:0,at:o.now(),motionVersion:c.motionVersion});return true;
  }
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
  if(q?.kind==='orbit'&&(!orbits.has(c.peerId)||Math.abs(orbits.get(c.peerId)!.travel)+1e-6<site.steps*2*Math.PI))return false;
  const ok=authority.pickup(c.peerId,id,revision);if(ok)clear(c.peerId);return ok;
 }
 function snapshot(c:Contact){
  const p=position(c.context),prep=prepared.get(c.peerId);
  return {...authority.snapshot(p.layer),domainId:p.layer,domainRevision:c.context.domainRevision,carried:authority.carriedBy(c.peerId),
   story:p.layer==='town'?storyView():undefined,ring:o.geometry.ring,sites:o.geometry.sites.filter(s=>s.origin.layer===p.layer).map(({preparation:q,...s}):MountedStoneSiteView=>({...s,prepared:prep?.id===s.id?prep.count:0,available:(!s.nightOnly||o.nightOpen())&&o.geometry.available?.(s.id)!==false,...(q?.kind==='overnight'?{prepareStand:q.bed,resting:resting.get(c.peerId)?.id===s.id&&!resting.get(c.peerId)?.complete,canRest:q.nightAt(o.now()),preparationKind:'overnight' as const}:q?.kind==='guide'?{prepareStand:q.entry,preparationKind:'guide' as const}:q?.kind==='orbit'?{preparationKind:'orbit' as const,resting:orbits.has(c.peerId)}: {})}))};
 }
 // Only active original orbit preparation consumes the high-frequency
 // accepted-foot path. Ordinary guests and all other activities keep
 // their cadence; full observation still handles disconnects.
 function observeOrbitContact(peerId:number,c:Contact|undefined){
  if(!orbits.has(peerId))return;
  if(!c||c.peerId!==peerId){clear(peerId);return;}
  contacts.set(peerId,c);advanceOrbit(c);
 }
 return {authority,observe,action,snapshot,hasActiveOrbit:(id:number)=>orbits.has(id),observeOrbitContact};
}
