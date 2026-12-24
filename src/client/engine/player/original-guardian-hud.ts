/** Compact presentation only. The caller supplies the current fresh private
 * palace view; this never creates combat state, input, or resource grants. */
import {validGuardianView} from '../../../shared/vault-guardian-protocol';
import {snowResourceLimit} from '../../../shared/snow-stock';
import type {DeepGameplayView} from '../network/underground-deep-gameplay';
import {r30DeepFrames,r30LayerLocal,type R30Point} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
type Hud=Readonly<{title:string;health:number;maxHealth:number;hp:string;percent:number;hint:string;ammo:string;warning:string}>;
const palace='underground/palace';
const number=(n:number)=>String(Math.round(n*100)/100);
export function projectOriginalGuardianHud(domain:string,pose:R30Point,view:DeepGameplayView|undefined):Hud|undefined{
 const g=view?.guardian;
 if(domain!==palace||![pose.east,pose.north,pose.height].every(Number.isFinite)||!validGuardianView(g))return;
 // Forecourt and combat only; not a global map overlay or a rear-room marker.
 const p=r30LayerLocal(r30DeepFrames.minus190,pose);
 if(p.north<100||p.north>145||Math.abs(p.east)>22||Math.abs(p.height+2.4)>.6)return;
 const ammo=view?.ammo,stock=typeof ammo==='number'&&Number.isSafeInteger(ammo)&&ammo>=0&&ammo<=snowResourceLimit?String(ammo):'—';
 let hint:string;
 switch(g.pose){
  case 'kneeling':hint='守卫尚未苏醒';break;
  case 'rising':hint='守卫正在苏醒';break;
  case 'transitioning':hint='阶段切换，准备下一轮';break;
  case 'yielding':hint='守卫正在退让';break;
  case 'yielded':hint=view?.vault?.open?(view.vault.navigationClaimed?'导航核心已领取':'库门开启 · 寻找导航核心'):'等待库门回执';break;
  case 'fighting':
   if(g.stage===1)hint='瞄准发光关节 · 挥镐';
   else if(g.stage===2)hint=g.brokenArmour?.length?'已破甲 · 攻击露出关节':'瞄准护甲 · 投掷雪球';
   else hint=({'stone':'石核窗口 · 挥镐','ice':'冰核窗口 · 投掷雪球','both':'双核窗口 · 均可攻击','neither':'等待核心窗口'} as const)[g.coreWindow];
   break;
 }
 return {title:'守库者 · 第 '+g.stage+'/3 阶段',health:g.stageRemaining,maxHealth:g.stageHealth,
  hp:number(g.stageRemaining)+' / '+number(g.stageHealth),percent:100*g.stageRemaining/g.stageHealth,
  hint,ammo:'雪球 '+stock,warning:g.warning?.kind==='sweep'?'横扫预警 · 离开攻击范围':g.warning?.kind==='throw'?'投掷预警 · 避开落点':''};
}

export function createOriginalGuardianHud(parent:HTMLElement){
 const doc=parent.ownerDocument,root=doc.createElement('section');root.id='original-guardian-hud';root.hidden=true;
 root.setAttribute('aria-label','守卫战况');
 root.style.cssText='position:fixed;z-index:11;left:50%;top:calc(82px + var(--safe-top,0px));transform:translateX(-50%);width:min(285px,calc(100vw - 30px - var(--safe-left,0px) - var(--safe-right,0px)));box-sizing:border-box;padding:8px 12px;border-radius:12px;background:var(--hud-panel,#192825f7);border:1px solid var(--hud-border,#b0c3ae55);box-shadow:var(--hud-shadow,0 3px 12px #09151155);color:var(--hud-text,#f6f1df);font:600 12px/1.35 system-ui,sans-serif;pointer-events:none;';
 const row=()=>{const e=doc.createElement('div');e.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px';return e;};
 const header=row(),title=doc.createElement('strong'),hp=doc.createElement('span');title.style.color='var(--hud-accent,#eac780)';hp.style.fontVariantNumeric='tabular-nums';header.append(title,hp);
 const meter=doc.createElement('div'),fill=doc.createElement('div');meter.setAttribute('role','progressbar');meter.setAttribute('aria-label','守卫阶段生命');meter.setAttribute('aria-valuemin','0');
 meter.style.cssText='height:7px;border-radius:8px;background:#101b19;overflow:hidden;margin:5px 0';
 fill.style.cssText='height:100%;width:0;background:#dc9a72;border-radius:8px';meter.append(fill);
 const lower=row(),hint=doc.createElement('span'),ammo=doc.createElement('span');ammo.style.cssText='white-space:nowrap;color:var(--hud-accent,#eac780);font-variant-numeric:tabular-nums';lower.append(hint,ammo);
 const warning=doc.createElement('div');warning.style.cssText='text-align:center;margin-top:4px;color:#ffd3a4;font-weight:700';warning.setAttribute('aria-live','polite');warning.hidden=true;
 root.append(header,meter,lower,warning);parent.append(root);
 let last='',disposed=false;
 function clear(){
  if(root.hidden&&!last)return;
  root.hidden=true;last='';title.textContent=hp.textContent=hint.textContent=ammo.textContent=warning.textContent='';
  warning.hidden=true;fill.style.width='0';meter.removeAttribute('aria-valuenow');meter.removeAttribute('aria-valuemax');
 }
 function sync(model:Hud|undefined){
  if(disposed)return;
  if(!model){clear();return;}
  const key=JSON.stringify(model);if(key===last)return;
  last=key;root.hidden=false;title.textContent=model.title;hp.textContent='HP '+model.hp;
  meter.setAttribute('aria-valuemax',String(model.maxHealth));meter.setAttribute('aria-valuenow',String(model.health));fill.style.width=model.percent+'%';
  hint.textContent=model.hint;ammo.textContent=model.ammo;
  warning.hidden=!model.warning;warning.textContent=model.warning;
 }
 return {sync,dispose(){if(disposed)return;clear();disposed=true;root.remove();}};
}
