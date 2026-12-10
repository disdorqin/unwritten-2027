import type {CraterDisplayPack} from '../../../shared/crater-workshop-display-wire';
import type {CraterWorkshopAction} from '../network/crater-workshop-bridge';
const kinds=['stardust','scrap','rubble'] as const;
const names={stardust:'星尘矿核',scrap:'废矿核',rubble:'碎石矿核'};
export function createCraterWorkshopHud(panel:HTMLElement|null,send:(action:CraterWorkshopAction)=>boolean){
 const label=panel?.querySelector<HTMLElement>('[data-workshop-pack-label]');
 const buttons=Array.from(panel?.querySelectorAll<HTMLButtonElement>('button[data-workshop-pack]')??[]);
 let current:CraterDisplayPack|undefined,reverse=false,signature='';
 const click=(event:MouseEvent)=>{
  if(!event.isTrusted||!current)return;
  const b=event.currentTarget as HTMLButtonElement,key=b.dataset.workshopPack;
  if(b.hidden||b.disabled)return;
  if(key==='return'&&current.held)send({kind:'return'});
  else if(key==='reverse'&&reverse)send({kind:'operate',station:'calibration',reverse:true});
  else if(kinds.includes(key as typeof kinds[number])&&current.canEquip.includes(key as typeof kinds[number]))send({kind:'equip',mineral:key as typeof kinds[number]});
 };
 buttons.forEach(b=>b.addEventListener('click',click));
 return {paint(pack:CraterDisplayPack|undefined,dial:boolean){
  const nextReverse=!!pack&&dial;
  if(current===pack&&reverse===nextReverse)return;
  current=pack;reverse=nextReverse;
  const next=pack?JSON.stringify([pack,reverse]):'';
  if(next===signature)return;signature=next;
  if(panel)panel.hidden=!pack||!pack.held&&!pack.canEquip.length&&!reverse;
  if(label)label.textContent=pack?.held?'手持：'+names[pack.held.kind]:'选择已有矿核';
  for(const b of buttons){const key=b.dataset.workshopPack;
   b.hidden=key==='return'?!pack?.held:key==='reverse'?!reverse:!pack?.canEquip.includes(key as typeof kinds[number]);
   if(kinds.includes(key as typeof kinds[number]))b.textContent=names[key as typeof kinds[number]]+' × '+(pack?.cores[key as typeof kinds[number]]??0);
  }
 },dispose(){current=undefined;buttons.forEach(b=>b.removeEventListener('click',click));if(panel)panel.hidden=true;}};
}
