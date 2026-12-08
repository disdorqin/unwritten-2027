import {readStarStoneLocation,zodiacStarStoneIds,type StarStoneLocation,type ZodiacStarStoneId} from '../../../shared/zodiac-star-stones';
type Stone={id:ZodiacStarStoneId;revision:number;phase:'origin'|'held'|'dropped'|'ring';origin?:StarStoneLocation;drop?:StarStoneLocation;pickupLockedUntilMs?:number};
type Site={id:ZodiacStarStoneId;stand:StarStoneLocation;origin:StarStoneLocation;verb:string;steps:number;prepared:number;available:boolean;authoredArt:boolean;reach:number;preparationKind?:'guide'|'overnight'|'orbit';prepareStand?:StarStoneLocation;resting:boolean;canRest:boolean};
type Held={id:ZodiacStarStoneId;revision:number};
export type ZodiacIntent=Held&{action:'prepare'|'pickup'|'deposit'|'handoff'};
export type ZodiacView={domainId:string;domainRevision:number;ringCount:number;ring:StarStoneLocation;stones:Stone[];sites:Site[];carried:Held[]};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const id=(v:unknown):v is ZodiacStarStoneId=>zodiacStarStoneIds.includes(v as ZodiacStarStoneId);
const publicPoint=(v:unknown)=>obj(v)?readStarStoneLocation({...v,layer:v.area}):undefined;
const near=(a:StarStoneLocation,b:StarStoneLocation,r:number)=>a.layer===b.layer&&Math.abs(a.height-b.height)<=.55&&Math.hypot(a.east-b.east,a.north-b.north)<=r;
const names=['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪'];
export function parseZodiacView(raw:unknown,domain:string,revision:number):ZodiacView|undefined{
 if(!obj(raw)||raw.domainId!==domain||raw.domainRevision!==revision||!count(raw.ringCount,12)||!Array.isArray(raw.stones)||raw.stones.length>12||!Array.isArray(raw.sites)||raw.sites.length>11||!Array.isArray(raw.carried)||raw.carried.length>1)return;
 const ring=readStarStoneLocation(raw.ring);if(!ring)return;
 const stones:Stone[]=[],sites:Site[]=[],carried:Held[]=[];
 for(const s of raw.stones){
  if(!obj(s)||!id(s.id)||!count(s.revision)||!['origin','held','dropped','ring'].includes(String(s.phase))||stones.some(x=>x.id===s.id))return;
  const origin=publicPoint(s.origin),drop=publicPoint(s.dropPosition);
  if(s.origin!==undefined&&(!origin||origin.layer!==domain)||s.dropPosition!==undefined&&(!drop||drop.layer!==domain)||s.phase==='origin'&&!origin||s.phase==='dropped'&&drop&&!count(s.pickupLockedUntilMs))return;
  stones.push({id:s.id,revision:s.revision,phase:s.phase as Stone['phase'],origin,drop,pickupLockedUntilMs:count(s.pickupLockedUntilMs)?s.pickupLockedUntilMs:undefined});
 }
 for(const s of raw.sites){
  if(!obj(s)||!id(s.id)||s.id==='goat'||sites.some(x=>x.id===s.id)||typeof s.verb!=='string'||s.verb.length>100||!count(s.steps,100)||!count(s.prepared,s.steps)||typeof s.available!=='boolean')return;
  const stand=readStarStoneLocation(s.stand),origin=readStarStoneLocation(s.origin),prepareStand=readStarStoneLocation(s.prepareStand);
  const reach=s.reach??1,kind=s.preparationKind;
  if(!stand||!origin||stand.layer!==domain||origin.layer!==domain||typeof reach!=='number'||!Number.isFinite(reach)||reach<=0||reach>2.5||kind!==undefined&&!['guide','overnight','orbit'].includes(String(kind))||s.prepareStand!==undefined&&(!prepareStand||prepareStand.layer!==domain))return;
  sites.push({id:s.id,stand,origin,verb:s.verb,steps:s.steps,prepared:s.prepared,available:s.available,authoredArt:s.authoredArt===true,reach,preparationKind:kind as Site['preparationKind'],prepareStand,resting:s.resting===true,canRest:s.canRest===true});
 }
 for(const s of raw.carried){if(!obj(s)||!id(s.id)||s.id==='goat'||!count(s.revision))return;carried.push({id:s.id,revision:s.revision})}
 return {domainId:domain,domainRevision:revision,ringCount:raw.ringCount,ring,stones,sites,carried};
}
/** Original private snapshot lease. No story, inventory or permission is
 * authored here. Scope/transport changes invalidate all old offers. */
export function createZodiacActivityBridge(now:()=>number){
 let domain='',revision=-1,view:ZodiacView|undefined,received=-Infinity;
 const clear=()=>{view=undefined;received=-Infinity};
 const join=(d:string,r:number)=>{clear();domain=d;revision=r};
 const receive=(raw:unknown)=>{const next=parseZodiacView(raw,domain,revision);if(!next)return false;view=next;received=now();return true};
 const read=()=>{const age=now()-received;return age>=0&&age<=3500?view:undefined};
 const permits=(intent:ZodiacIntent)=>{
  const v=read();if(!v)return false;
  if(intent.action==='deposit')return v.carried.some(s=>s.id===intent.id&&s.revision===intent.revision)&&v.ring.layer===domain;
  if(intent.action!=='pickup'&&intent.action!=='prepare'||v.carried.length)return false;
  const s=v.stones.find(s=>s.id===intent.id&&s.revision===intent.revision);
  if(!s)return false;
  if(s.phase==='dropped')return intent.action==='pickup'&&!!s.drop;
  const site=v.sites.find(x=>x.id===s.id);
  return s.phase==='origin'&&!!site?.available&&!site.authoredArt&&(intent.action==='prepare'?site.prepared<site.steps:site.prepared>=site.steps);
 };
 return {join,disconnect:clear,receive,read,permits};
}
export const sameZodiacIntent=(a:ZodiacIntent|undefined,b:ZodiacIntent|undefined)=>!!a&&!!b&&a.id===b.id&&a.revision===b.revision&&a.action===b.action;
export type ZodiacActionOffer={intent:ZodiacIntent;label:string;stand:StarStoneLocation};
/** Only a physically mounted candidate source is actionable. The original
 * authority still checks exact reach, preparation, facing and pickup delay.
 * Specialized guide/rest/orbit and ring are held until their source art is
 * explicitly paired; dropped stones use the original dynamic art. */
export function findZodiacAction(v:ZodiacView|undefined,foot:StarStoneLocation,sourceReady:(p:StarStoneLocation,id:ZodiacStarStoneId,kind:'drop'|'site'|'ring')=>boolean,epochMs:number|undefined):ZodiacActionOffer|undefined{
 if(!v||v.domainId!==foot.layer)return;
 const candidates:ZodiacActionOffer[]=[];
 const held=v.carried[0];
 if(held){
  if(near(foot,v.ring,1.2)&&sourceReady(v.ring,held.id,'ring'))return {intent:{action:'deposit',...held},label:'归环 · '+names[zodiacStarStoneIds.indexOf(held.id)]+'石 ('+v.ringCount+'/12)',stand:v.ring};
  return;
 }
 for(const stone of v.stones){
  if(stone.phase==='dropped'&&stone.drop&&epochMs!==undefined&&epochMs>=(stone.pickupLockedUntilMs??Infinity)&&near(foot,stone.drop,1.1)&&sourceReady(stone.drop,stone.id,'drop')){
   candidates.push({intent:{action:'pickup',id:stone.id,revision:stone.revision},label:'拾回遗落星石',stand:stone.drop});continue;
  }
  const site=v.sites.find(s=>s.id===stone.id);
  if(stone.phase!=='origin'||!site?.available||site.authoredArt||site.preparationKind||site.prepareStand||!near(foot,site.stand,site.reach)||!sourceReady(site.stand,stone.id,'site'))continue;
  const prepare=site.prepared<site.steps;
  candidates.push({intent:{action:prepare?'prepare':'pickup',id:stone.id,revision:stone.revision},label:prepare?site.verb+' ('+site.prepared+'/'+site.steps+')':'拾取'+names[zodiacStarStoneIds.indexOf(stone.id)]+'石',stand:site.stand});
 }
 return candidates.length===1?candidates[0]:undefined;
}
