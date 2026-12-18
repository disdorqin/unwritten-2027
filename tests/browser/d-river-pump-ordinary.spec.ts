import {expect,test} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('a visitor operates, releases and jams the original real pump; water opens the passage from its certified work face',async({page,context})=>{
 test.setTimeout(95000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'isolated prior-admitted pump bench; no items, pump progress or reduced water preseeded',errors:[],http:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  return {p:s.presence.undergroundPump,pose:s.sim.pose,ready:s.worldGroundReady,gate:s.startupViewGate,status:s.presence.currentStatus,
   active:s.input.state.active,log:s.log,hold:document.getElementById('shaft-winch')?.textContent};
 });
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.gate==='released'&&x.pose.grounded&&x.p?.river.level==='high');},{timeout:45000}).toBe(true);
  out.before=await read();expect(out.before.p.pumpedMs).toBe(0);
  await page.locator('#app-canvas').click({position:{x:480,y:310}});
  await expect(page.locator('#shaft-winch')).toHaveText(/排水机/);
  await page.keyboard.down('e');
  try{
   await expect.poll(async()=>{const x=await read();return !!(x?.p?.own&&x.p.pumpedMs>=900&&x.p.water<1);},{timeout:13000}).toBe(true);
   out.working=await read();
   await page.screenshot({path:resolve(dir,'original-river-pump-working.png')});
  }finally{await page.keyboard.up('e');}
  await expect.poll(async()=>(await read())?.p?.own,{timeout:3500}).toBe(false);
  out.released=await read();
  const settled=out.released.p.pumpedMs;await page.waitForTimeout(1400);
  expect((await read())?.p?.pumpedMs).toBe(settled);

  // New milestone, not a substitute for the later authoritative repair loop.
  // Run a second hold from the already-proved released state until the
  // unmodified production rules open the passage and then jam the pump.
  expect(out.released.p.passageOpen).toBe(false);
  await page.keyboard.down('e');
  try{
   await expect.poll(async()=>{
    const x=await read();return x?.p?.passageOpen===true&&x.p.water<=.55;
   },{timeout:10000}).toBe(true);
   out.passage=await read();
   await expect.poll(async()=>(await read())?.p?.stage,{timeout:12000}).toBe('jammed');
   out.jammed=await read();
   expect(out.jammed.p.pumpedMs).toBe(5200);
   expect(out.jammed.p.repairedJams).toBe(0);
   expect(out.jammed.p.own).toBe(false);
   await page.screenshot({path:resolve(dir,'original-river-pump-jammed.png')});
  }finally{await page.keyboard.up('e');}

  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=await read().catch(()=>null);await writeFile(resolve(dir,'original-river-pump.json'),JSON.stringify(out,null,2));}
});
