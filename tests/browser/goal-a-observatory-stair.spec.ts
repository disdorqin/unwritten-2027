import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
test('observatory west stair sixteen treads with ordinary first-person keys',async({page})=>{
 test.setTimeout(65000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html?review=observatory-west-entry',{waitUntil:'domcontentloaded',timeout:24000});
 await page.locator('#domain').selectOption('alien-signal-observatory');
 await expect(page.locator('#description')).toContainText('局部审查起点 E358/N352');
 const pos=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);if(!m)throw Error('no foot');return {e:Number(m[1]),n:Number(m[2]),h:Number(m[3])}};
 await page.mouse.move(1100,400);await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
 const start=await pos();expect(Math.hypot(start.e-358,start.n-352)).toBeLessThan(.15);
 async function moveTo(e:number,key:'w'|'s'){
  for(let i=0;i<15;i++){const p=await pos(),d=Math.abs(e-p.e);if(d<.4)return;await page.keyboard.down(key);try{await page.waitForTimeout(Math.min(1600,Math.max(80,(d-.15)/4.1*850)))}finally{await page.keyboard.up(key)}await page.waitForTimeout(550)}
  throw Error('stairs blocked '+JSON.stringify(await pos()));
 }
 await moveTo(380,'w');const top=await pos();console.log('stair top',top);
 expect(Math.abs(top.n-352)).toBeLessThan(.3);expect(top.h-start.h).toBeGreaterThan(3.7);expect(top.h-start.h).toBeLessThan(4.2);
 await mkdir(resolve('.evidence/goal-a-observatory-stair'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-observatory-stair/top.jpg'),type:'jpeg',quality:85});
 await moveTo(358,'s');const end=await pos();console.log('stair return',end);
 expect(Math.hypot(end.e-start.e,end.n-start.n)).toBeLessThan(.6);expect(Math.abs(end.h-start.h)).toBeLessThan(.15);
 await page.screenshot({path:resolve('.evidence/goal-a-observatory-stair/return.jpg'),type:'jpeg',quality:85});
 expect(errors).toEqual([]);
});
