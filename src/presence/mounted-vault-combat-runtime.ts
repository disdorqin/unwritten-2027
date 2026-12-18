import {createUndergroundSurvival,type UndergroundSurvivalPoint} from './underground-survival.js';
import {createInventoryBoundVaultGuardian} from './mounted-vault-navigation-runtime.js';
import {settleUndergroundVaultGuardianDamage} from './underground-vault-guardian.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import {guardianJointPlate,isGuardianTargetActive,guardianBody,guardianTargets,parseGuardianIntent,type GuardianTarget,type GuardianPoint,type GuardianView} from '../shared/vault-guardian-protocol.js';

type Inventory=ReturnType<typeof createUndergroundInventoryStore>;
const palace='underground/palace',maxHealth=100;
const point=(c:UndergroundContext):UndergroundSurvivalPoint=>({layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height});
const distance=(a:GuardianPoint,b:GuardianPoint)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const valid=(c:UndergroundContext)=>/^[a-f0-9]{32}$/.test(c.principalId)&&[c.foot.east,c.foot.north,c.foot.height,c.foot.yaw,c.now].every(Number.isFinite);
const deep=(s:string)=>s.startsWith('underground/');
/** Mount the original U-5 and U-6 reducers on the sole accepted Presence
 * contact stream. The collision/sight callbacks are from the actual C2
 * palace, and the old inventory owns all resource/health commits. */
export function createMountedVaultCombatRuntime(o:Readonly<{
 inventory:Inventory;now:()=>number;
 wakePoint:UndergroundSurvivalPoint;
 fires:Parameters<typeof createUndergroundSurvival>[0]['fires'];
 local:(p:GuardianPoint)=>GuardianPoint;
 supports:(c:UndergroundContext)=>boolean;
 lineOfSight:(c:UndergroundContext)=>boolean;
 pickTarget:(c:UndergroundContext,id:string)=>GuardianTarget|undefined;
 snowTarget:(c:UndergroundContext,direction:GuardianPoint)=>GuardianTarget|undefined;
 doorwayClear:()=>boolean;
 canReach:(a:UndergroundSurvivalPoint,b:UndergroundSurvivalPoint)=>boolean;
}>){
 const contacts=new Map<string,UndergroundContext>(),stillSince=new Map<string,number>(),lastHeal=new Map<string,number>(),lastHit=new Map<string,number>();
 const initial=o.inventory.survivalSnapshot(),tracked=new Set(initial?.players.map(p=>p.id));
 const entryMode=(id:string)=>deep(contacts.get(id)?.domainId??'')?'survival' as const:'peace' as const;
 const survival=createUndergroundSurvival({
  maxHealth,reconnectFromZeroHealth:25,fires:o.fires,defaultWakePoint:o.wakePoint,
  fallbackRecoveryFireId:o.fires.find(f=>f.recovery&&f.point.layer==='underground/mine')?.id,
  now:o.now,initial,readBoundBed:()=>undefined,readEntryMode:entryMode,
  readAcceptedFoot(id){const c=contacts.get(id);if(!c)return;const p=point(c),fire=o.fires.find(f=>f.point.layer===p.layer&&distance(f.point,p)<=2&&o.canReach(p,f.point));
   return {playerId:id,point:p,standingStill:o.now()-(stillSince.get(id)??o.now())>=750,fireId:fire?.id};},
  areTeammates:(a,b)=>a!==b&&contacts.get(a)?.domainId===contacts.get(b)?.domainId,
  canReach:(a,b)=>a.layer===b.layer&&distance(a,b)<=2&&o.canReach(a,b),
  readTripOre:o.inventory.carriedOre,chooseHalf:ore=>ore.flatMap(s=>Math.floor(s.count/2)>0?[{id:s.id,count:Math.floor(s.count/2)}]:[]),save:o.inventory.commitSurvival,
 });
 function nextSequence(id:string){return (survival.snapshot().players.find(p=>p.id===id)?.lastSequence??0)+1;}
 const alive=(id:string)=>{const s=survival.status(id);return s.connected&&s.mode==='survival'&&Number(s.health)>0&&!s.down&&!s.spawn;};
 let coreEpoch=o.now(),nextAttackAt=coreEpoch,attacks=0,hitSequence=0,yieldAt:number|undefined;
 const guardian=createInventoryBoundVaultGuardian(o.inventory,{encounterId:'palace/guardian-v1',partySize:1,now:o.now,
  soloStageHealth:30,pickDamage:1,snowDamage:1,glancingPickDamage:.05,armourBreakHits:3,transitionMs:3200,requireDualCore:true,initialStage:o.inventory.guardianStage(),saveStage:o.inventory.commitGuardianStage,
  readCoreWindow:()=>{const t=(o.now()-coreEpoch)%6000;return t<2200?'stone':t<4400?'ice':'both';}});
 let lastStage=1;
 function view():GuardianView{
  const v=guardian.snapshot();
  return o.inventory.vaultOpened()?{...v,pose:'yielded',stage:3,stageRemaining:0,warning:undefined,vaultDoorOpen:true,coreWindow:'neither'}:v;
 }
 function inside(c:UndergroundContext){const p=o.local(c.foot);return c.domainId===palace&&Math.abs(p.height-guardianBody.height)<.12&&p.north>=104&&p.north<=126&&Math.hypot(p.east,p.north-126)<=22;}
 let previouslyAttached:ReadonlySet<string>=new Set();
 function observe(rows:readonly UndergroundContext[],connectedPrincipals?:ReadonlySet<string>){
  const now=o.now(),previous=new Map(contacts);contacts.clear();
  for(const c of rows)if(valid(c))contacts.set(c.principalId,c);
  // A visual-only step can temporarily lose certified contact without losing
  // its authenticated session. It remains ineligible for gameplay contact,
  // but must not acquire a reconnect-fire ticket while the socket is alive.
  const connected=connectedPrincipals??new Set(contacts.keys());
  for(const id of previouslyAttached)if(tracked.has(id)&&!connected.has(id)&&survival.status(id).connected){
   survival.disconnect(id);stillSince.delete(id);lastHeal.delete(id);lastHit.delete(id);
  }
  previouslyAttached=connected;
  for(const c of contacts.values()){
   const id=c.principalId;if(deep(c.domainId))tracked.add(id);if(!tracked.has(id))continue;
   const prior=previous.get(id);
   if(!prior||prior.domainId!==c.domainId||distance(prior.foot,c.foot)>.025)stillSince.set(id,now);
   if(!survival.status(id).connected)survival.reconnect(id);
   let s=survival.status(id);
   if(s.spawn&&s.spawn.point.layer===c.domainId&&distance(c.foot,s.spawn.point)<.20&&o.canReach(point(c),s.spawn.point))survival.confirmSpawn(id,s.spawn.ticket);
   survival.syncDepthMode(id);s=survival.status(id);
   if(s.down&&now>=s.down.deadline)survival.wakeIfExpired(id,s.down.sequence);
   if(now-(lastHeal.get(id)??0)>=1000&&alive(id)){
    lastHeal.set(id,now);survival.healAtFire(id,nextSequence(id),1000);
   }
  }
 }
 function tick(){
  if(o.inventory.vaultOpened())return;
  const now=o.now(),players=[...contacts.values()].filter(c=>inside(c)&&alive(c.principalId));
  const sight=players.some(c=>o.lineOfSight(c));
  guardian.updateOccupancy({insideArena:players.length>0,crossedMidline:players.some(c=>o.local(c.foot).north>=115),atHandCue:players.some(c=>distance(o.local(c.foot),guardianBody)<3),guardianHasSight:sight});
  let v=view();
  if(v.stage!==lastStage){lastStage=v.stage;coreEpoch=now;nextAttackAt=now+4200;}
  if(v.pose==='yielding'){
   yieldAt??=now;
   if(now-yieldAt>=1600)guardian.confirmYielded(o.doorwayClear());
   return;
  }
  if(v.pose!=='fighting')return;
  if(v.warning&&now>=v.warning.readyAt){
   const hit=guardian.releaseAttack(v.warning.id);if(hit){
    for(const c of players){
     const p=o.local(c.foot);let damage=0;
     if(hit.kind==='sweep'){
      const d=Math.hypot(p.east,p.north-123);
      if(d<=9&&d>.05&&(123-p.north)/d>=Math.cos(75*Math.PI/180)&&o.lineOfSight(c))damage=33;
     }else{const r=Math.hypot(p.east-hit.impact[0],p.north-hit.impact[1]);if(r<=2)damage=r<=1.2?20:10;}
     if(damage>0)survival.damage(c.principalId,{sequence:nextSequence(c.principalId),kind:'monster',amount:settleUndergroundVaultGuardianDamage(maxHealth,[{attackId:hit.id,damage}])});
    }
    nextAttackAt=now+(v.stage===1?2300:v.stage===2?1900:1650);
    if(players.length&&!players.some(c=>alive(c.principalId)))guardian.retryAfterPartyWipe();
   }
   return;
  }
  if(!v.warning&&players.length&&now>=nextAttackAt){
   const target=players.reduce((a,b)=>distance(o.local(a.foot),guardianBody)<=distance(o.local(b.foot),guardianBody)?a:b);
   const p=o.local(target.foot),id='attack-'+(++attacks);
   const throwing=v.stage===1?attacks%4===0:v.stage===2?attacks%3!==0:attacks%2===0;
   guardian.warnAttack(throwing?{id,kind:'throw',impact:[p.east,p.north,p.height]}:{id,kind:'sweep'});
  }
 }
 function action(c:UndergroundContext,value:unknown){
  const i=parseGuardianIntent(value);
  if(!i||!valid(c)||c.domainId!==palace||!inside(c)||!alive(c.principalId)||!o.supports(c)||o.inventory.vaultOpened())return false;
  const now=o.now(),id=c.principalId;
  if(now-(lastHit.get(id)??-Infinity)<800)return false;
  let target:GuardianTarget|undefined;
  if(i.action==='guardian'){
   if(!o.inventory.inventory(id)?.pickaxe)return false;
   target=o.pickTarget(c,i.targetId);if(!target||!isGuardianTargetActive(view(),target))return false;
  }else{
   const d=i.direction,flat=Math.hypot(d.east,d.north);
   if(flat>.1&&(d.east*Math.sin(c.foot.yaw)+d.north*Math.cos(c.foot.yaw))/flat<Math.cos(.55))return false;
   if(!o.inventory.spendSnowball(id,()=>alive(id)))return false;
   target=o.snowTarget(c,d);
  }
  lastHit.set(id,now);
  if(!target)return true; // a real thrown snowball was consumed on a miss
  const exposed=i.action==='guardian'&&view().stage===2?guardianJointPlate(target):undefined;
  const hit=guardian.hit({id:'hit-'+(++hitSequence),actorId:id,tool:i.action==='guardian'?'pickaxe':'snowball',
   target:exposed?'exposed-stone':target.kind,plateId:exposed??('plateId'in target?target.plateId:undefined)});
  return hit.kind!=='ignored'&&hit.kind!=='duplicate';
 }
 function disconnect(id:string){
  if(!tracked.has(id)||!survival.status(id).connected)return;
  survival.disconnect(id);contacts.delete(id);stillSince.delete(id);lastHeal.delete(id);lastHit.delete(id);
 }
 const runtime:MountedUndergroundRuntime={
  observe,disconnect,tick,action,
  snapshot(c){
   const id=c.principalId,s=survival.status(id);
   const status=tracked.has(id)?{survival:{health:s.health??maxHealth,maxHealth,down:s.down,spawn:s.spawn}}:{};
   return c.domainId===palace?{...status,guardian:view(),snowCombat:{ammo:o.inventory.inventory(id)?.snowballs??0,gatherSiteIds:[]}}:status;
  },
  blocksMotion:c=>tracked.has(c.principalId)&&!!(survival.status(c.principalId).down||survival.status(c.principalId).spawn),
  allowsTransfer(c,target){const s=survival.status(c.principalId);return !tracked.has(c.principalId)||!s.down&&(!s.spawn||s.spawn.point.layer===target);},
  recoveryLanding(c,target){
   const spawn=survival.status(c.principalId).spawn;
   if(!spawn||spawn.point.layer!==target)return;
   const {east,north,height}=spawn.point;return {east,north,height,yaw:c.foot.yaw};
  },
 };
 return {runtime,view,survival} as const;
}
