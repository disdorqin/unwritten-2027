import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
test('Goal-A touch: drag view, hold direction, release, pause/resume and local return',async({page,context})=>{
 test.setTimeout(45000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#chunks')).toContainText('/ 64');
 await page.locator('#walk').tap();
 const controls=page.locator('#touch-controls');
 await expect(controls).toBeVisible();
 expect(await page.evaluate(()=>document.pointerLockElement)).toBeNull();
 const pos=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);if(!m)throw Error('foot unavailable');return {e:Number(m[1]),n:Number(m[2])}};
 const start=await pos();expect(Math.hypot(start.e-64,start.n-64)).toBeLessThan(.15);
 await controls.getByRole('button',{name:'交互'}).tap();
 await expect(page.locator('#return-status')).toContainText('回门未受理');
 const cdp=await context.newCDPSession(page);
 async function touch(type:'touchStart'|'touchMove'|'touchEnd',x=0,y=0){await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})}
 // Drag the free canvas to turn from the canonical first route bearing
 // toward the actual return gate. The same yaw drives desktop and touch.
 await touch('touchStart',115,485);await touch('touchMove',256,485);await touch('touchEnd');
 const b=await controls.getByRole('button',{name:'前进',exact:true}).boundingBox();if(!b)throw Error('missing direction button');
 for(let i=0;i<8;i++){
  const p=await pos(),d=Math.hypot(80-p.e,64-p.n);
  console.log('touch return',i,p,d);
  if(d<.9)break;
  await touch('touchStart',b.x+b.width/2,b.y+b.height/2);
  await page.waitForTimeout(Math.min(1200,Math.max(120,(d-.4)/4.1*900)));
  await touch('touchEnd');await page.waitForTimeout(600);
 }
 const at=await pos();expect(Math.hypot(at.e-80,at.n-64)).toBeLessThan(1.25);
 await page.waitForTimeout(700);const stopped=await pos();expect(Math.hypot(stopped.e-at.e,stopped.n-at.n)).toBeLessThan(.15);
 await controls.getByRole('button',{name:'退出行走'}).tap();await expect(controls).toBeHidden();
 await page.locator('#walk').tap();await expect(controls).toBeVisible();
 const resumed=await pos();expect(Math.hypot(stopped.e-resumed.e,stopped.n-resumed.n)).toBeLessThan(.15);
 await controls.getByRole('button',{name:'交互'}).tap();
 await expect(page.locator('#return-status')).toContainText('候选回门已受理');
 await mkdir(resolve('.evidence/goal-a-touch-return'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-touch-return/landing.jpg'),type:'jpeg',quality:85});
 expect(errors).toEqual([]);
});
