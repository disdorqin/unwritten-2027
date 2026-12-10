import type {Page} from '@playwright/test';
import {expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parsePollMessages} from '../../tools/voxel-tavern/town-blockout/town-presence-poll';
const route=JSON.parse(readFileSync(resolve('tools/verification/f2-workshop/routes.json'),'utf8')) as Record<string,number[][]>;
const targets={weighing:[-60,150.45,.40],calibration:[-64.29,139,.89],turnout:[-37,165.56,1.26],sorting:[-141.63,101.11,.99],bellows:[-160.5,122.55,1.16]} as const;
type Site=keyof typeof targets;
type Receipt={type:'crater-workshop-receipt';accepted:boolean;station:Site;beforeRevision:string;revision:string;requestId:string;reason?:string};
export function installWorkshopTrip(page:Page){
 const receipts:Receipt[]=[];const pending=new Set<string>();
 function observe(text:string,out:boolean){
  let j;try{j=JSON.parse(text);}catch{return;}
  if(out){if(j?.type==='event'&&j.kind==='crater-workshop-action'&&typeof j.requestId==='string')pending.add(j.requestId);return;}
  if(j?.type==='crater-workshop-receipt'&&typeof j.requestId==='string'&&pending.delete(j.requestId))receipts.push(j);
 }
 page.on('websocket',w=>{w.on('framesent',e=>{if(typeof e.payload==='string')observe(e.payload,true);});w.on('framereceived',e=>{if(typeof e.payload==='string')observe(e.payload,false);});});
 page.on('request',r=>{if(new URL(r.url()).pathname!=='/presence/poll')return;try{for(const m of r.postDataJSON()?.events??[])if(m.t==='text')observe(m.d,true);}catch{}});
 page.on('response',async r=>{if(new URL(r.url()).pathname!=='/presence/poll')return;try{for(const m of parsePollMessages(await r.json())??[])if(m.t==='text')observe(m.d,false);}catch{}});
 return async(walk:(e:number,n:number,tol:number)=>Promise<void>,save:(x:unknown)=>Promise<void>)=>{
  const lip=[-71.53351673578946,159],failures:string[]=[];
  for(const id of ['turnout','calibration','bellows','weighing','sorting'] as const){
   const path=route[id];for(const [e,n] of path)await walk(e,n,.15);
   const at=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {p:s.sim.pose,d:s.presence.currentDomain};});
   const pos=await at();expect(pos.d).toBe('west');expect(pos.p.grounded).toBe(true);
   const [e,n,dy]=targets[id];const center=[640,400];let aimed=false;
   for(let i=0;i<32;i++){const {p}=await at();const de=e-p.east,dn=n-p.north,dh=path.at(-1)![2]+dy-p.height-1.6;
    const x=Math.atan2(de,dn)-p.yaw,dx=Math.atan2(Math.sin(x),Math.cos(x)),dp=Math.atan2(dh,Math.hypot(de,dn))-p.pitch;
    if(Math.abs(dx)<.035&&Math.abs(dp)<.035){aimed=true;break;}
    const clamp=(a:number)=>Math.max(-180,Math.min(180,Math.round(a)));
    await page.mouse.move(center[0],center[1]);await page.mouse.down();try{await page.mouse.move(center[0]+clamp(-dx/.002),center[1]+clamp(dp/.002),{steps:3});}finally{await page.mouse.up();}await page.waitForTimeout(60);
   }
   // Real UI button is absent/disabled until the guest really owns a core. Never grant one for the run.
   if(id==='weighing'){const equip=page.getByRole('button',{name:'手持星尘矿核',exact:true});if(await equip.count()===1&&await equip.isVisible()&&await equip.isEnabled())await equip.click();}
   const offset=receipts.length;if(aimed){await page.keyboard.press('e');}
   let r:Receipt|undefined;
   for(let i=0;aimed&&i<25&&!r;i++){r=receipts.slice(offset).find(v=>v.station===id);if(!r)await page.waitForTimeout(200);}
   const ok=!!(r?.accepted===true&&r.beforeRevision&&r.revision&&r.beforeRevision!==r.revision);
   if(!ok)failures.push(id+': '+(r?.reason??(aimed?'no matched authoritative receipt':'no aim convergence')));
   await save({id,operator:pos.p,aimed,ok,reason:r?.reason,from:r?.beforeRevision,to:r?.revision});
   for(const [re,rn] of [...path.slice(0,-1)].reverse())await walk(re,rn,.15);await walk(lip[0],lip[1],.15);
  }
  return failures;
 };
}
