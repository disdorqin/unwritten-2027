import { expect,test } from '@playwright/test';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('ordinary browser resumes after a permanently stalled HTTP poll',async({page})=>{
  test.skip(!process.env.JA02_EVIDENCE_DIR,'Requires an isolated official 4.0 host and evidence directory');
  test.setTimeout(160_000);
  const d=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(d,{recursive:true});
  await page.setViewportSize({width:920,height:580});
  await page.routeWebSocket(/\/presence$/,ws=>ws.close());
  const first:{time?:number;failure?:string;errorAt?:number;resumed?:number}={};
  let armed=false,pollJoins=0,pendingRoute: (()=>Promise<void>)|undefined;
  const read = ()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice;
    return {release:s?.startupViewGate,id:s?.presence.id,domain:s?.presence.currentDomain,
      transport:s?.presence.transportKind,grounded:s?.sim.pose.grounded};
  });
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('requestfailed',req=>{
    if(req.url().endsWith('/presence/poll')&&first.time!==undefined&&!first.failure){
      first.failure=req.failure()?.errorText??'unknown';
      first.errorAt=Date.now();
    }
  });
  await page.route('**/presence/poll',async route=>{
    if(armed&&first.time===undefined){
      first.time=Date.now();
      // Keep only this one response indefinitely pending until browser cancels it.
      await new Promise<void>(resolve=>{pendingRoute=async()=>{await route.abort().catch(()=>{});resolve();};});
      return;
    }
    await route.continue();
  });
  page.on('response',r=>{
    if(r.url().endsWith('/presence/poll/join')&&r.ok())pollJoins++;
    if(r.url().endsWith('/presence/poll')&&r.ok()&&first.time!==undefined&&!first.resumed)first.resumed=Date.now();
  });
  let before,after;
  try {
    await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
    await expect.poll(async()=>{
      const x=await read();
      return x.release==='released'&&x.grounded===true&&x.transport==='poll'&&x.domain==='town'&&Number.isInteger(x.id);
    },{timeout:100_000}).toBe(true);
    before=await read();armed=true;
    await expect.poll(()=>first.resumed??0,{timeout:18_000}).toBeGreaterThan(0);
    after=await read();
    expect(first.failure).toMatch(/abort|cancel/i);
    expect(first.errorAt!-first.time!).toBeGreaterThanOrEqual(3000);
    expect(first.resumed!-first.time!).toBeLessThan(9500);
    expect(after).toEqual(before);
    expect(pollJoins).toBe(1);
    expect(errors).toEqual([]);
    await page.screenshot({path:resolve(d,'ordinary-poll-restored.png')});
  } finally {
    await pendingRoute?.();
    await writeFile(resolve(d,'ordinary-poll-deadline.json'),JSON.stringify({scope:'fault injection only: first same-origin poll response blackholed after ordinary entry on official isolated 4.0 host',first,before,after,pollJoins,errors}));
  }
});
