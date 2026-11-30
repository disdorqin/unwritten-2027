import {expect,test} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

test('Goal-A landing: normal keyboard and pointer-lock walk to the candidate return gate',async({page})=>{
 test.setTimeout(45000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#chunks')).toContainText('/ 64');
 await page.locator('#domain').selectOption('alien-red-landing');
 await page.mouse.move(720,450);
 await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
 const position=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);if(!m)throw Error('no foot');return {e:Number(m[1]),n:Number(m[2]),h:Number(m[3])}};
 const first=await position();
 expect(Math.hypot(first.e-64,first.n-64)).toBeLessThan(.15);
 await page.keyboard.press('e');
 await expect(page.locator('#return-status')).toContainText('回门未受理');
 let yaw=-Math.atan2(16,18),cursor=720;
 await page.evaluate(()=>{const w=window as Window&{__returnMouseDelta?:number};w.__returnMouseDelta=0;document.addEventListener('mousemove',e=>{w.__returnMouseDelta=(w.__returnMouseDelta??0)+e.movementX})});
 for(let i=0;i<15;i++){
  const p=await position(),de=80-p.e,dn=64-p.n,dist=Math.hypot(de,dn);
  console.log('return walk',i,p,dist);
  if(dist<.9)break;
  const target=-Math.atan2(de,dn);
  let delta=target-yaw;while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
  const dx=Math.round(-delta/.0022);
  const before=await page.evaluate(()=>(window as Window&{__returnMouseDelta?:number}).__returnMouseDelta??0);
  cursor+=dx;await page.mouse.move(cursor,450);
  const after=await page.evaluate(()=>(window as Window&{__returnMouseDelta?:number}).__returnMouseDelta??0);
  yaw-=(after-before)*.0022;
  await page.keyboard.down('w');
  try{await page.waitForTimeout(Math.min(1800,Math.max(100,(dist-.45)/4.1*850)))}finally{await page.keyboard.up('w')}
  await page.waitForTimeout(600);
 }
 const foot=await position();expect(Math.hypot(80-foot.e,64-foot.n)).toBeLessThan(1.25);
 await page.keyboard.press('e');
 await expect(page.locator('#return-status')).toContainText('候选回门已受理');
 await expect(page.locator('#return-status')).toContainText('正式跨域等待总控权威');
 await mkdir(resolve('.evidence/goal-a-local-return-gate'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-local-return-gate/landing-return.jpg'),type:'jpeg',quality:85});
 expect(errors).toEqual([]);
});
