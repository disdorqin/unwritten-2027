/** A single deliberate deep interaction may wait only for an already-running
 * HTTP exchange. Same authenticated session, accepted local revision and exact
 * foot are mandatory; no replay, permission, or invisible hold is created. */
import {deepGameplayIntent,type DeepGameplayIntent,type DeepGameplayView} from './underground-deep-gameplay';
import {guardianTargets,isGuardianTargetActive} from '../../../shared/vault-guardian-protocol';

type DeepPressContext=Readonly<{domain:string;revision:number;session:string;peerId:number;now:number;foot:Readonly<{east:number;north:number;height:number;yaw:number}>}>;
export type DeferredDeepPress=Readonly<{intent:DeepGameplayIntent;context:DeepPressContext;signature:string}>;
const domains=new Set(['underground/warrior-city','underground/palace','underground/crystal']);
function signature(i:DeepGameplayIntent,v:DeepGameplayView|undefined){
 if(!v)return;
 switch(i.action){
  case 'forge':return v.forge&&JSON.stringify([i.action,v.forge.revision,v.forge.phase,v.forge.core,v.forge.ownBatch,v.forge.boosterOwned,v.forge.acceptsHeatingStoke]);
  case 'material-stock':return v.forge?.stock&&JSON.stringify([i.action,i.operation,v.forge.stock.carried,v.forge.stock.stored]);
  case 'vault':return v.vault&&JSON.stringify([i.action,v.vault.open,v.vault.navigationClaimed]);
  case 'crystal-gate':return JSON.stringify([i.action,v.crystalStage,v.crystalCrossing??null]);
  case 'guardian':{
   const g=v.guardian,t=guardianTargets.find(x=>x.id===i.targetId);
   if(!g||!t||!isGuardianTargetActive(g,t)||!
      ((g.stage===1||g.stage===2)&&t.kind==='joint'||g.stage===3&&t.kind==='stone-core'&&(g.coreWindow==='stone'||g.coreWindow==='both')))return;
   return JSON.stringify([i.action,g.stage,g.pose,g.stage===3?g.coreWindow:null,g.brokenArmour??[]]);
  }
  case 'snow-combat':{
   const g=v.guardian;
   // The native E offer only throws at exposed armour / the active ice
   // channel. Never preserve a shot across the transition to a new phase.
   if(!g||g.stage===1||g.stage===3&&g.coreWindow!=='ice'&&g.coreWindow!=='both')return;
   return JSON.stringify([i.action,g.stage,g.pose,g.stage===3?g.coreWindow:null,g.brokenArmour??[],v.ammo]);
  }
 }
}
export function deferOriginalDeepPress(raw:unknown,v:DeepGameplayView|undefined,c:DeepPressContext):DeferredDeepPress|undefined{
 if(!domains.has(c.domain)||!c.session||!Number.isSafeInteger(c.peerId)||c.peerId<1||!Number.isSafeInteger(c.revision)||c.revision<0||
    ![c.now,c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite))return;
 const intent=deepGameplayIntent(raw,c.domain,v),s=intent&&signature(intent,v);
 if(!intent||!s)return;
 return {intent,signature:s,context:{...c,foot:{...c.foot}}};
}
export function takeOriginalDeepPress(p:DeferredDeepPress,v:DeepGameplayView|undefined,c:DeepPressContext):DeepGameplayIntent|undefined{
 const q=p.context,age=c.now-q.now;
 if(!Number.isFinite(age)||age<0||age>500||c.domain!==q.domain||c.revision!==q.revision||
    c.session!==q.session||c.peerId!==q.peerId||c.foot.east!==q.foot.east||c.foot.north!==q.foot.north||c.foot.height!==q.foot.height||c.foot.yaw!==q.foot.yaw)return;
 const intent=deepGameplayIntent(p.intent,c.domain,v);
 if(intent&&signature(intent,v)===p.signature)return intent;
}
