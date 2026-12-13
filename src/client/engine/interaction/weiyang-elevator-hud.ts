import type {ElevatorIntent} from '../../../shared/goal-b-elevator-wire';
import {weiyangDeckNames} from '../../../shared/weiyang-elevator-presentation';
export function createWeiyangElevatorHud(send:(a:ElevatorIntent)=>boolean,release:()=>void){
 const root=document.createElement('section');root.style.cssText='position:fixed;z-index:70;right:16px;bottom:108px;background:#fff9ed;color:#304d43;border:1px solid #b4c2ac;border-radius:12px;padding:12px;max-width:220px;font-family:SimSun,serif;display:none;';
 const title=document.createElement('div'),actions=document.createElement('div');title.textContent='未央号 · 电梯';root.append(title,actions);document.body.append(root);
 let prior='',current:ElevatorIntent[]=[];
 function sync(offers:ElevatorIntent[]){
  const key=JSON.stringify(offers);current=offers;if(key===prior)return;prior=key;actions.replaceChildren();root.style.display=offers.length?'block':'none';
  for(const a of offers){const b=document.createElement('button');b.type='button';b.textContent=a.action==='exit'?'确认到达':a.action==='call'?'呼叫电梯':'前往'+weiyangDeckNames[a.target];b.style.cssText='display:block;margin-top:8px;padding:9px 12px;border:1px solid #879d89;border-radius:8px;background:#f3f6ea;color:#304d43;cursor:pointer;';b.onclick=()=>{release();send(a);};actions.append(b);}
 }
 return {sync,activate(){if(current.length!==1)return false;release();return send(current[0]!);},dispose(){root.remove();}};
}
