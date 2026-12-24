import {Ray,Vec3,type Entity,type RenderComponent} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import {originalSnakePose,originalSnakeVisual} from '../../../shared/original-workface-pins';
import {snowResourceLimit} from '../../../shared/snow-stock';
import {mineBestiary} from '../../../shared/mine-bestiary';
import {minerArt,minerSpawns,snowGroupSpawns,snowArt,snowSites} from '../../../shared/original-mine-encounter-pins';
export const originalSnakeSpawns={'mine1/90-D-01/1':[12.7874,166.9616],
 'mine1/90-D-02/1':[11.0659,155.8784],'mine1/90-D-03/1':[15.0960,177.9211]} as const;
const allSpawns={...originalSnakeSpawns,...minerSpawns,...snowGroupSpawns};
export type OriginalSnakeId=keyof typeof allSpawns;
export const originalCreatureIds=Object.keys(allSpawns) as OriginalSnakeId[];
export const originalMeleeIds=originalCreatureIds.filter(id=>!(id in snowGroupSpawns));
export function meleeSpecies(id:OriginalSnakeId){return allSpawns[id][2]??'rock-snake';}
export const originalSnakeIds=Object.keys(originalSnakeSpawns) as (keyof typeof originalSnakeSpawns)[];
const phases=new Set(['rest','peek','chase','orbit','windup','recover','retreat','rebuild','defeated']);
const rec=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export type SnakeView={id:OriginalSnakeId;east:number;north:number;phase:string;hits:number;pickaxe:boolean};
export function readOriginalSnake(raw:unknown,id:OriginalSnakeId=originalSnakeIds[0]):SnakeView|undefined{
 if(!rec(raw)||!rec(raw.encounters)||!Array.isArray(raw.encounters.actors))return;
 const picks=raw.encounters.actors.filter(a=>rec(a)&&a.id===id),a=picks[0];
 return picks.length===1?readActor(a,id,raw.held==='pickaxe'):undefined;
}
function readActor(a:Record<string,any>,id:OriginalSnakeId,pickaxe:boolean):SnakeView|undefined{
 const species=meleeSpecies(id);
 if(a.species!==species||!phases.has(a.phase)||!rec(a.at)||!Number.isFinite(a.at.east)||!Number.isFinite(a.at.north)||
 !Number.isSafeInteger(a.remainingHits)||a.remainingHits<0||a.remainingHits>mineBestiary[species].hits||(a.phase==='defeated')!==(a.remainingHits===0)||Math.hypot(a.at.east-allSpawns[id][0],a.at.north-allSpawns[id][1])>18.5)return;
 return {id,east:a.at.east,north:a.at.north,phase:a.phase,hits:a.remainingHits,pickaxe};
}
/** One pass, fail closed per duplicate identity. No N×N snapshot scan. */
export function readOriginalCreatures(raw:unknown){
 const views=new Map<OriginalSnakeId,SnakeView>(),seen=new Set<OriginalSnakeId>();
 if(!rec(raw)||!rec(raw.encounters)||!Array.isArray(raw.encounters.actors))return views;
 for(const a of raw.encounters.actors){
  if(!rec(a)||typeof a.id!=='string'||!Object.hasOwn(allSpawns,a.id))continue;
  const id=a.id as OriginalSnakeId;if(seen.has(id)){views.delete(id);continue;}seen.add(id);
  const v=readActor(a,id,raw.held==='pickaxe');if(v)views.set(id,v);
 }
 return views;
}
type PoseRow=[string,[number,number,number],[number,number,number,number],[number,number,number],boolean];
type Species=ReturnType<typeof meleeSpecies>;
const poseCache=new Map<Species,Promise<Record<string,PoseRow[]>>>();
function assets(species:Species){return species==='rock-snake'?{visual:originalSnakeVisual,pose:originalSnakePose}:species==='snow-clump'?snowArt:minerArt[species];}
function poseTable(species:Species){
 const cached=poseCache.get(species);if(cached)return cached;
 const {visual,pose}=assets(species);
 const pending=(async()=>{
  const req=await fetch(pose.uri+'?v='+pose.sha256);if(!req.ok)throw Error('original mine poses unavailable');
  const bytes=await req.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(bytes.byteLength!==pose.bytes||hash!==pose.sha256)throw Error('original mine pose pin mismatch');
  const data=JSON.parse(new TextDecoder().decode(bytes));
  if(data.schemaVersion!==1||data.kind!==(species==='rock-snake'?'original-r30-snake':'original-r30-'+species)||data.asset.sha256!==visual.sha256)throw Error('original mine character mismatch');
  return data.frames as Record<string,PoseRow[]>;
 })().catch(e=>{poseCache.delete(species);throw e;});poseCache.set(species,pending);return pending;
}
/** The accepted world actor owns its root placement and heading. Original
 * pose exports contain a zero/identity root row, which is only visibility
 * when the GLB's actual root is the native instance entity. Descendant
 * joints still receive their complete original local pose. */
export function applyOriginalCreaturePhase(entity:Entity,rows:readonly PoseRow[]){
 for(const [name,p,q,k,visible] of rows){
  const o=entity.findByName(name) as Entity|undefined;if(!o)continue;
  if(o!==entity){o.setLocalPosition(...p);o.setLocalRotation(...q);o.setLocalScale(...k);}
  o.enabled=visible;
 }
}
export function createOriginalSnakeArt(id:OriginalSnakeId,root:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,warn:(e:unknown)=>void){
 const species=meleeSpecies(id),{visual}=assets(species);
 const key={assetId:'original-mine-shared-'+species,uri:visual.uri,contentHash:visual.sha256,byteLength:visual.bytes,verifiedPins:[visual]};
 let active:AbortController|undefined,release:(()=>void)|undefined,entity:Entity|undefined,poses:Record<string,PoseRow[]>|undefined,want=false,nextTry=0,phase='',old:SnakeView|undefined;
 let renders:readonly RenderComponent[]=[], previousHeight:number|undefined;
 function show(s:SnakeView|undefined,h?:number){
  want=!!s&&s.hits>0&&h!==undefined;
  if(!want){old=undefined;active?.abort();active=undefined;if(entity)entity.enabled=false;return;}
  if(!entity&&!active&&performance.now()>=nextTry){
   const a=new AbortController();active=a;
   void Promise.all([pool.load(key,{signal:a.signal}),poseTable(species)]).then(([entry,frames])=>{
    if(a.signal.aborted||!want)return;if(!pool.acquire(key))throw Error('missing snake container');
    release=()=>{if(entity)pool.disposeInstance(entry,entity);pool.release(key);};
    entity=entry.instantiate(id);entity.tags.add('original-mine-creature:'+id);entity.enabled=false;root.addChild(entity);renders=entity.findComponents('render') as RenderComponent[];poses=frames;
   }).catch(e=>{if(!a.signal.aborted){release?.();release=undefined;entity=undefined;nextTry=performance.now()+5000;warn(e);}}).finally(()=>{if(active===a)active=undefined;});
  }
  if(!entity||!s||h===undefined||!poses?.[s.phase])return;
  // Server snapshots are much slower than the render clock: keep the same
  // staged transforms while neither the terrain height nor actor pose moved.
  if(entity.enabled&&old?.east===s.east&&old.north===s.north&&previousHeight===h&&phase===s.phase)return;
  entity.enabled=true;entity.setPosition(s.east,h,-s.north);previousHeight=h;
  if(old&&Math.hypot(old.east-s.east,old.north-s.north)>.01)entity.setEulerAngles(0,Math.atan2(old.east-s.east,s.north-old.north)*180/Math.PI,0);
  old=s;if(phase===s.phase)return;
  applyOriginalCreaturePhase(entity,poses[s.phase]!);
  phase=s.phase;
 }
 // Presentation only. The server still resolves the first actual ray hit.
 const visible=()=>!!entity?.enabled&&phase!=='';
 const hitPoint=new Vec3();
 const aimed=(ray:Ray,maxDistance=Infinity)=>visible()&&renders.some(r=>r.enabled&&r.entity.enabled&&
   r.meshInstances.some(m=>m.visible&&m.aabb.intersectsRay(ray,hitPoint)&&hitPoint.distance(ray.origin)<=maxDistance));
 return {show,visible,aimed,dispose(){
  show(undefined);release?.();release=undefined;entity=undefined;poses=undefined;renders=[];
  phase='';previousHeight=undefined;nextTry=0;
 }};
}

type CreatureDraw=ReturnType<typeof createOriginalSnakeArt>;
/** The accepted mine domain owns the instances. A local modal, camera cull or
 * in-progress transfer only hides; an actual leave releases all references
 * so the existing bounded container pool can cache or evict them normally. */
export function createOriginalMineCreatureScope(actors:ReadonlyMap<OriginalSnakeId,CreatureDraw>){
 let current:'outside'|'hidden'|'visible'='outside';
 const dispose=()=>{if(current==='outside')return;current='outside';for(const art of actors.values())art.dispose();};
 return {dispose,sync(inMine:boolean,playable:boolean,nearby:(id:OriginalSnakeId)=>{a?:SnakeView;h?:number}){
  if(!inMine){dispose();return;}
  if(!playable){
   if(current==='visible'){current='hidden';for(const art of actors.values())art.show(undefined);}
   return;
  }
  current='visible';
  for(const [id,art] of actors){const {a,h}=nearby(id);art.show(a,h);}
 }};
}

export type MineSnowState=Readonly<{ammo:number;gatherSiteIds:ReadonlySet<string>}>;
export function readMineSnowState(v:unknown):MineSnowState|undefined{
 if(!rec(v)||!rec(v.snowCombat))return;
 const a=v.snowCombat,ids=a.gatherSiteIds;if(!Number.isSafeInteger(a.ammo)||a.ammo<0||a.ammo>snowResourceLimit||!Array.isArray(ids)||ids.length>6||ids.some(i=>typeof i!=='string'||!Object.hasOwn(snowSites,i))||new Set(ids).size!==ids.length)return;
 return {ammo:a.ammo,gatherSiteIds:new Set(ids)};
}
export function offeredSnowSite(state:MineSnowState|undefined,p:{east:number;north:number;height:number;yaw:number}){
 if(!state||state.ammo>=snowResourceLimit)return;
 for(const id of state.gatherSiteIds){
  const [e,n,h]=snowSites[id as keyof typeof snowSites],de=e-p.east,dn=n-p.north,d=Math.hypot(de,dn);
  if(d<=1.8&&Math.abs(h-p.height)<.15&&(d<=.2||(de*Math.sin(p.yaw)+dn*Math.cos(p.yaw))/d>=Math.cos(.35)))return id;
 }
}

/** Same eye-to-source finite sight line as the original host. A mounted live
 * creature in front of that source suppresses only the misleading UI offer;
 * the server still owns the actual first triangle intersection and grant. */
export function originalSnowGatherRay(id:string,p:{east:number;north:number;height:number},ray:Ray){
 if(!Object.hasOwn(snowSites,id))return;const source=snowSites[id as keyof typeof snowSites];
 const [e,n,h]=source,origin=new Vec3(p.east,p.height+1.65,-p.north);
 const direction=new Vec3(e-origin.x,h-origin.y,-n-origin.z),length=direction.length();
 if(!Number.isFinite(length)||length<=0||length>2.44)return;
 ray.set(origin,direction.mulScalar(1/length));return length;
}
