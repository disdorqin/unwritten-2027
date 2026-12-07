import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
test('C-P01 frozen mine selection stages in D single actual host, no guest entry grant',async({browser})=>{
  test.setTimeout(130000);
  const context=await browser.newContext(),page=await context.newPage();
  const errors:string[]=[],httpErrors:string[]=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('response',r=>{if(r.status()>=400)httpErrors.push(r.status()+' '+r.url())});
  try{
    await page.goto('/?prepare=c-p01-closed&name=C-P01封闭准备',{waitUntil:'domcontentloaded'});
    await expect.poll(()=>page.evaluate(()=> (window as any).__uw4Slice?.closedPreparation?.status ?? 'booting'),{timeout:100000}).toMatch(/^(prepared|rejected)$/);
    if(process.env.UW4_EXPECT_MOUNTED_AUTHORITY==='1') await expect.poll(()=>page.evaluate(()=>{const p=(window as any).__uw4Slice?.presence;return p?.currentStatus==='connected'&&p.clientLedGuestMotion&&!!p.restoredWorldFoot}),{timeout:30000}).toBe(true);
    const diagnostic=await page.evaluate(()=>{
      const s=(window as any).__uw4Slice;
      return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,
        id:s.presence.id,pose:s.sim.pose,backend:s.host.backend,world:s.loader.report().runtime,
        clientLed:s.presence.clientLedGuestMotion,restored:s.presence.restoredWorldFoot,status:s.presence.currentStatus,transport:s.presence.transportKind,
        mineMounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='underground/mine'&&c.state==='mounted').length};
    });
    console.log('C_P01_D_ACTUAL_HOST '+JSON.stringify({diagnostic,errors,httpErrors}));
    const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
    await writeFile(resolve(dir,'c-p01-d-actual-host.json'),JSON.stringify({diagnostic,errors,httpErrors},null,2));
    expect(diagnostic.preparation.status,JSON.stringify(diagnostic)).toBe('prepared');
    expect(diagnostic.preparation.result.chunks).toBe(9);
    expect(diagnostic.preparation.result.instances).toBe(322);
    expect(diagnostic.preparation.result.probes.map((p:any)=>p.ready)).toEqual([true,false]);
    expect(diagnostic.preparation.result.entryAllowed).toBe(false);
    expect(diagnostic.preparation.residual).toBe(0);expect(diagnostic.mineMounted).toBe(0);
    if(process.env.UW4_EXPECT_MOUNTED_AUTHORITY==='1') {
      expect(diagnostic.clientLed).toBe(true);expect(diagnostic.status).toBe('connected');
      expect(diagnostic.restored).toMatchObject({east:223,north:180,height:12});
    }
    expect(diagnostic.domain).toBe('town');expect(diagnostic.revision).toBe(0);
    expect(errors).toEqual([]);
    expect(httpErrors.filter(e=>!e.endsWith('/favicon.ico'))).toEqual([]);
  }finally{await context.close()}
});
