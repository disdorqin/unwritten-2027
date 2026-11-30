import {expect,test} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

test('Goal-A relay entry diagnostic: actual preview pointer lock and normal W input',async({page})=>{
 test.setTimeout(30000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const stage=(s:string)=>console.log('[relay diagnostic] '+s);
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html',{waitUntil:'domcontentloaded',timeout:12000});
 await page.locator('#domain').waitFor({timeout:8000});stage('preview loaded');
 await page.locator('#domain').selectOption('alien-signal-relay');stage('relay selected');
 await expect(page.locator('#chunks')).toContainText('/ 64',{timeout:8000});
 await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??''),{timeout:6000}).toBe('world');
 stage('pointer locked');
 const position=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);return m?{e:Number(m[1]),n:Number(m[2]),h:Number(m[3])}:undefined};
 await expect.poll(async()=>await position(),{timeout:5000}).toBeDefined();
 const before=(await position())!;stage('spawn '+JSON.stringify(before));
 expect(Math.hypot(before.e-64,before.n-64)).toBeLessThan(.15);
 await page.keyboard.down('w');
 try{await expect.poll(async()=>{const p=await position();return p?Math.hypot(p.e-before.e,p.n-before.n):0},{timeout:7000}).toBeGreaterThan(2)}finally{await page.keyboard.up('w')}
 const after=(await position())!;stage('first normal movement '+JSON.stringify(after));
 await expect(page.locator('#support')).toContainText('READY');
 // Escape/pause and F resume must never send the player back to the spawn.
 await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??''),{timeout:5000}).toBe('');
 await page.waitForTimeout(650);
 const stopped=(await position())!;
 await page.keyboard.press('f');
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??''),{timeout:5000}).toBe('world');
 await page.waitForTimeout(650);
 const resumed=(await position())!;
 stage('resume '+JSON.stringify(resumed));
 expect(Math.hypot(resumed.e-stopped.e,resumed.n-stopped.n)).toBeLessThan(.15);
 expect(Math.hypot(resumed.e-before.e,resumed.n-before.n)).toBeGreaterThan(2);
 await mkdir(resolve('.evidence/goal-a-relay-entry-resume'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-relay-entry-resume/entry.jpg'),type:'jpeg',quality:82});
 expect(errors).toEqual([]);
 stage('passed entry only, not full relay route');
});
