import {test,expect} from '@playwright/test';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('ordinary Host restores original sky guest and walks actual dorm route in both directions',async({page,context})=>{
 test.setTimeout(120000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SKY_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const result:any={legs:[],errors:[],http:[]};
 page.on('pageerror',e=>result.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))result.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose;return {pose:{...p},domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,id:s.presence.id,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt('sky',p.east,p.north,p.height+.12),cover:!document.getElementById('loading-cover')!.hidden,blocked:s.sim.blockedCount,owner:s.loader.getSlot('original-sky-core-r1')?.state,support:s.support.diagnostics,log:s.log};});
 const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
 async function walk(e:number,n:number){
  for(let k=0;k<25;k++){
   const p=(await read())!.pose,dist=Math.hypot(e-p.east,n-p.north);if(dist<.13)return;
   const yaw=Math.atan2(e-p.east,n-p.north);
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   for(let j=0;j<10;j++){
    const d=angle(yaw-(await read())!.pose.yaw);if(Math.abs(d)<.004)break;
    const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
    await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(50);
   }
   await page.keyboard.down('w');await page.waitForTimeout(Math.max(20,Math.min(1800,dist/7.5*850)));await page.keyboard.up('w');await page.waitForTimeout(80);
   result.legs.push(await read());
  }throw Error('sky walk stuck '+JSON.stringify(await read()));
 }
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?name=D-Sky-Restore',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.rev===1&&p.ready&&p.owner==='mounted'&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:60000}).toBe(true);
  result.start=await read();
  const policy=JSON.parse(await readFile('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8'));
  for(const [e,,z] of [...policy.dormRoute.slice(1),...policy.dormRoute.slice(0,-1).reverse()])await walk(e,-z);
  result.end=await read();expect(result.end.rev).toBe(1);expect(result.end.id).toBe(result.start.id);expect(result.end.blocked).toBe(result.start.blocked);
  expect(Math.hypot(result.end.pose.east+13,result.end.pose.north+12)).toBeLessThan(.15);
  expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
  result.perf=await page.evaluate(()=>(window as any).__uw4Perf.summary());
  // Ordinary reload with the same genuine issued cookie and durable foot.
  await page.waitForTimeout(450);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.rev===1&&p.ready&&p.owner==='mounted'&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:60000}).toBe(true);
  result.restored=await read();expect(Math.hypot(result.restored.pose.east-result.end.pose.east,result.restored.pose.north-result.end.pose.north)).toBeLessThan(.15);
  expect(result.restored.support.analyticSurfaces).toBe(6);expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
 }finally{result.final=await read().catch(()=>null);await writeFile(resolve(dir,'d-sky-restored.json'),JSON.stringify(result,null,2));console.log('D_SKY_RESTORED '+JSON.stringify({start:result.start,end:result.end,final:result.final,legs:result.legs.length,errors:result.errors,http:result.http}));}
});
