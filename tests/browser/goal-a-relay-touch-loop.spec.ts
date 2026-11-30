import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
test('AX07 touch holds survive HUD refresh; real local entry and three-band calibration',async({page,context})=>{
 test.setTimeout(65000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tools/voxel-tavern/town-blockout/alien-world/preview.html?review=relay-north-entry',{waitUntil:'domcontentloaded',timeout:24000});
 await page.locator('#domain').selectOption('alien-signal-relay');
 await expect(page.locator('#description')).toContainText('局部审查起点');
 await page.locator('#walk').tap();
 const controls=page.locator('#touch-controls'),prompt=page.locator('#interaction-prompt'),status=page.locator('#field-status');
 await expect(controls).toBeVisible();
 const pos=async()=>{const m=(await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);if(!m)throw Error('foot unavailable');return {e:Number(m[1]),n:Number(m[2])}};
 const start=await pos();expect(Math.hypot(start.e-376,start.n-360)).toBeLessThan(.15);
 const cdp=await context.newCDPSession(page);
 async function touch(type:'touchStart'|'touchMove'|'touchEnd',x=0,y=0){await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})}
 const b=await controls.getByRole('button',{name:'前进',exact:true}).boundingBox();if(!b)throw Error('no direction button');
 for(let i=0;i<12;i++){
  const p=await pos(),d=p.n-343.4;if(Math.abs(d)<.35)break;
  if(d<0)throw Error('overshot local console approach');
  await touch('touchStart',b.x+b.width/2,b.y+b.height/2);
  await page.waitForTimeout(Math.min(1500,Math.max(70,(d-.16)/4.1*850)));
  await touch('touchEnd');await page.waitForTimeout(550);
 }
 const foot=await pos();console.log('touch relay foot',foot);
 expect(Math.abs(foot.e-376)).toBeLessThan(.25);expect(Math.abs(foot.n-343.4)).toBeLessThan(.5);
 const yaw=-Math.atan2(378.3-foot.e,342.94-foot.n),delta=Math.atan2(Math.sin(yaw-Math.PI),Math.cos(yaw-Math.PI));
 await touch('touchStart',330,420);await touch('touchMove',330-delta/.006,470);await touch('touchEnd');
 await expect(prompt).toContainText('AX07');
 const first=prompt.locator('[data-relay-action=start]'),handle=await first.elementHandle();if(!handle)throw Error('no start');
 await page.waitForTimeout(480);expect(await handle.evaluate(e=>e.isConnected)).toBe(true);
 const at=await first.boundingBox();if(!at)throw Error('start not visible');
 await touch('touchStart',at.x+at.width/2,at.y+at.height/2);await page.waitForTimeout(360);await touch('touchEnd');
 await expect(prompt.locator('[data-relay-action=lock]')).toBeVisible();
 const click=async(action:string)=>prompt.locator('[data-relay-action='+action+']').tap();
 await click('lock');await expect(status).toContainText('相位不匹配');
 for(const action of ['right','lock','left','left','lock','right','lock'])await click(action);
 await expect(status).toContainText('三段信号已稳定锁定');
 await mkdir(resolve('.evidence/goal-a-relay-touch-loop'),{recursive:true});
 await page.screenshot({path:resolve('.evidence/goal-a-relay-touch-loop/calibrated.jpg'),type:'jpeg',quality:85});
 await click('reset');await expect(status).toContainText('待机');
 await click('start');await click('cancel');await expect(status).toContainText('已取消');
 expect(errors).toEqual([]);
});
