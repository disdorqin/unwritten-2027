import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
test('AX07 local north-entry actual keyboard calibration and exit',async({page})=>{
 test.setTimeout(65000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html?review=relay-north-entry',{waitUntil:'domcontentloaded',timeout:24000});
 await page.locator('#domain').selectOption('alien-signal-relay');
 await expect(page.locator('#description')).toContainText('局部审查起点');
 const status=page.locator('#field-status'),prompt=page.locator('#interaction-prompt');
 const pos=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);if(!m)throw Error('no foot');return {e:Number(m[1]),n:Number(m[2]),h:Number(m[3])}};
 await page.mouse.move(1100,400);await page.keyboard.press('f');
 await page.evaluate(()=>{const w=window as Window&{__relayDx?:number};w.__relayDx=0;document.addEventListener('mousemove',e=>{if(document.pointerLockElement)w.__relayDx=(w.__relayDx??0)+e.movementX})});
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
 const start=await pos();expect(Math.hypot(start.e-376,start.n-360)).toBeLessThan(.15);
 await page.keyboard.press('e');await expect(status).toContainText('未完成');
 async function moveToNorth(n:number,key:'w'|'s'){
  for(let i=0;i<12;i++){
   const p=await pos(),d=Math.abs(n-p.n);if(d<.35)return;
   await page.keyboard.down(key);try{await page.waitForTimeout(Math.min(1600,Math.max(75,(d-.16)/4.1*850)))}finally{await page.keyboard.up(key)}
   await page.waitForTimeout(550);
  }
  throw Error('north walk blocked '+JSON.stringify(await pos()));
 }
 await moveToNorth(343.3,'w');
 const foot=await pos();console.log('inside relay',foot);
 expect(Math.abs(foot.e-376)).toBeLessThan(.25);
 // Aim at the physical interior console. Pointer-lock yaw starts at pi.
 const de=378.3-foot.e,dn=342.94-foot.n;
 const next=-Math.atan2(de,dn);let delta=next-Math.PI;while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
 const dx=Math.round(-delta/.0022),dy=Math.round((-.05-(-.30))/.0019);
 await page.mouse.move(1100+dx,400+dy);
 await expect(prompt).toContainText('AX07',{timeout:5000});
 await page.keyboard.press('e');await expect(prompt).toContainText('A / ◀');
 await page.keyboard.press('e');await expect(status).toContainText('相位不匹配');
 for(const key of ['d','e','a','a','e','d','e'])await page.keyboard.press(key);
 await expect(status).toContainText('三段信号已稳定锁定');
 await mkdir(resolve('.evidence/goal-a-relay-local-loop'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-relay-local-loop/calibrated.jpg'),type:'jpeg',quality:85});
 await page.keyboard.press('r');await expect(status).toContainText('待机');
 await page.keyboard.press('e');await expect(prompt).toContainText('A / ◀');
 // Leave the active console without relocking the browser pointer first.
 // A normal turn away must cancel the current practice.
 let cursor=1100+dx;
 const norm=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
 for(let i=0;i<6;i++){
  const received=await page.evaluate(()=>(window as Window&{__relayDx?:number}).__relayDx??0);
  const error=norm(received*.0022);
  if(Math.abs(error)<.003)break;
  const step=Math.round(-error/.0022);
  cursor=Math.max(10,Math.min(1590,cursor+step));await page.mouse.move(cursor,400);
 }
 const received=await page.evaluate(()=>(window as Window&{__relayDx?:number}).__relayDx??0);
 expect(Math.abs(norm(received*.0022))).toBeLessThan(.008);
 await moveToNorth(360,'s');await expect(prompt).toBeHidden();await expect(status).toContainText('已取消');
 const end=await pos();console.log('relay exit',end);
 expect(Math.hypot(end.e-start.e,end.n-start.n)).toBeLessThan(.6);
 await page.keyboard.press('f');await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
 const resumed=await pos();expect(Math.hypot(resumed.e-end.e,resumed.n-end.n)).toBeLessThan(.15);
 expect(errors).toEqual([]);
});
