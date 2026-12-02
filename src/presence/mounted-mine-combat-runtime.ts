import {createUndergroundMineEncounter} from './underground-mine-encounter.js';
import type {createUndergroundSurvival} from './underground-survival.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import {parseGuardianIntent,type GuardianPoint} from '../shared/vault-guardian-protocol.js';
import {mineEncounterDamageFraction,type MineEncounterFrame,type MineEncounterHost,type createMineBestiaryEncounter} from '../shared/mine-bestiary.js';
type Spawn=Parameters<typeof createMineBestiaryEncounter>[0][number];
type Actor=ReturnType<ReturnType<typeof createMineBestiaryEncounter>['snapshot']>[number];
type Frame=Extract<MineEncounterFrame,{mode:'survival'}>;
type Accepted=NonNullable<ReturnType<Parameters<typeof createUndergroundMineEncounter>[0]['readAcceptedEncounter']>>;
type Input=Readonly<{action:'combat';operation:'strike';targetId:string}>|Readonly<{action:'snow-combat';operation:'throw';direction:GuardianPoint}>;
export function parseMineCombatIntent(value:unknown):Input|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3)return;
 const v=value as Record<string,unknown>;
 if(v.action==='combat'&&v.operation==='strike'&&typeof v.targetId==='string'&&/^mine1\/[\w-]+\/[1-5]$/.test(v.targetId))return {action:'combat',operation:'strike',targetId:v.targetId};
 const snow=parseGuardianIntent(value);if(snow?.action==='snow-combat')return snow;
}
const mine='underground/mine';
const dist=(a:{east:number;north:number},b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
/** One original encounter reducer, on the same accepted feet and U6 ledger
 * as the palace. No client hit/health/clear claim. Fixed-step rate is shared,
 * not multiplied by player count. */
export function createMountedMineCombatRuntime(o:Readonly<{
 spawns:readonly Spawn[];rooms:Readonly<Record<string,string>>;
 inventory:ReturnType<typeof createUndergroundInventoryStore>;
 survival:ReturnType<typeof createUndergroundSurvival>;
 now:()=>number;host:MineEncounterHost;
 admitted:(c:UndergroundContext)=>boolean;
 pickTarget:(c:UndergroundContext,actor:Actor)=>boolean;
 throwTarget:(c:UndergroundContext,d:GuardianPoint)=>{target?:string;landing?:{east:number;north:number}};
}>){
 let frame:Accepted|undefined,frameId:string|undefined,tick=0,nextAt=-Infinity,turn=0;
 let pending:{playerId:string;tick:number;sequence:number}|undefined;
 const contacts=new Map<string,UndergroundContext>(),motion=new Map<string,Frame['player']['action']>();
 const noise=new Map<string,{action:Frame['player']['action'];until:number}>(),lastHit=new Map<string,number>();
 const encounter=createUndergroundMineEncounter({spawns:o.spawns,host:o.host,survival:o.survival,maxHealth:100,
  damageByBand:{light:100*mineEncounterDamageFraction.light,medium:100*mineEncounterDamageFraction.medium},
  readAcceptedEncounter:id=>id===frameId?frame:undefined});
 const alive=(c:UndergroundContext)=>{const s=o.survival.status(c.principalId);return c.domainId===mine&&o.admitted(c)&&s.mode==='survival'&&s.connected&&Number(s.health)>0&&!s.down&&!s.spawn;};
 function roomAt(p:{east:number;north:number}){
  const actor=encounter.snapshot().filter(a=>a.phase!=='defeated'&&dist(a.at,p)<=18).sort((a,b)=>dist(a.at,p)-dist(b.at,p))[0];
  return actor?.room??'mine1/quiet';
 }
 function step(c:UndergroundContext,action:Frame['player']['action'],contact?:Frame['contact'],landing?:Frame['snowballLanding'],room=roomAt(c.foot)){
  if(pending||o.now()<nextAt||!alive(c))return false;
  nextAt=o.now()+100;
  frameId=c.principalId;frame={section:'mine',player:{room,at:{east:c.foot.east,north:c.foot.north},action},contact,snowballLanding:landing};
  pending={playerId:c.principalId,tick:++tick,sequence:(o.survival.snapshot().players.find(p=>p.id===c.principalId)?.lastSequence??0)+1};
  try{encounter.advance(pending);pending=undefined;return true;}finally{frame=undefined;frameId=undefined;}
 }
 function observe(rows:readonly UndergroundContext[]){
  const prev=new Map(contacts);contacts.clear();
  for(const c of rows)if(c.domainId===mine&&o.admitted(c)){
   contacts.set(c.principalId,c);const old=prev.get(c.principalId),dt=old?(c.now-old.now)/1000:0;
   const speed=old&&dt>0?dist(old.foot,c.foot)/dt:0;
   motion.set(c.principalId,speed>4?'run':speed>.1?'walk':'quiet');
  }
  for(const id of prev.keys())if(!contacts.has(id)){noise.delete(id);motion.delete(id);lastHit.delete(id);}
 }
 function advance(){
  if(pending){encounter.advance(pending);pending=undefined;return;}
  if(o.now()<nextAt)return;
  const rows=[...contacts.values()].filter(alive);if(!rows.length)return;
  const c=rows[(turn++)%rows.length],n=noise.get(c.principalId);
  step(c,n&&n.until>=o.now()?n.action:motion.get(c.principalId)??'quiet');
 }
 function noteAccepted(c:UndergroundContext,action:'mine'|'scoop-snow'){
  if(c.domainId===mine&&o.admitted(c))noise.set(c.principalId,{action,until:o.now()+500});
 }
 const runtime:MountedUndergroundRuntime={observe,tick:advance,
  action(c,value){
   const i=parseMineCombatIntent(value),id=c.principalId,now=o.now();
   if(!i||!alive(c)||pending||now<nextAt||now-(lastHit.get(id)??-Infinity)<650)return false;
   const actors=encounter.snapshot();
   if(i.action==='combat'){
    const actor=actors.find(a=>a.id===i.targetId&&a.phase!=='defeated');
    if(!actor||!o.inventory.inventory(id)?.pickaxe||!o.pickTarget(c,actor))return false;
    lastHit.set(id,now);return step(c,'mine',{target:actor.id,tool:'pickaxe'},undefined,actor.room);
   }
   const d=i.direction,flat=Math.hypot(d.east,d.north);
   if(flat>.1&&(d.east*Math.sin(c.foot.yaw)+d.north*Math.cos(c.foot.yaw))/flat<Math.cos(.55))return false;
   const hit=o.throwTarget(c,d);
   if(!o.inventory.spendSnowball(id,()=>alive(c)))return false;
   lastHit.set(id,now);
   const actor=actors.find(a=>a.id===hit.target&&a.phase!=='defeated'),room=actor?.room??roomAt(hit.landing??c.foot);
   return step(c,'throw-snowball',actor?{target:actor.id,tool:'snowball'}:undefined,hit.landing?{room,at:hit.landing}:undefined,room);
  },
  snapshot:c=>c.domainId===mine?{encounters:{rooms:o.rooms,actors:encounter.snapshot()}}:{},
  blocksMotion:()=>false,allowsTransfer:()=>true,
 };
 return {runtime,noteAccepted,snapshot:encounter.snapshot,isSectionCleared:encounter.isSectionCleared} as const;
}
