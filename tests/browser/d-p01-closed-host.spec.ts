import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('D-P01 same actual PlayCanvas host stages fixed sky V/S without granting entry', async ({browser}) => {
  test.setTimeout(130000);
  const context=await browser.newContext();
  const page=await context.newPage();
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')console.log('D_P01_BROWSER',m.text())});
  try {
    await page.goto('/?prepare=d-p01-sky&name=D-P01封闭准备',{waitUntil:'domcontentloaded'});
    await expect.poll(()=>page.evaluate(()=> (window as any).__uw4Slice?.closedPreparation?.status ?? 'booting'),{timeout:100000}).toMatch(/^(prepared|rejected)$/);
    if(process.env.UW4_EXPECT_MOUNTED_AUTHORITY==='1') await expect.poll(()=>page.evaluate(()=>{const p=(window as any).__uw4Slice?.presence;return p?.currentStatus==='connected'&&p.clientLedGuestMotion&&!!p.restoredWorldFoot}),{timeout:30000}).toBe(true);
    const diagnostic=await page.evaluate(()=>{
      const s=(window as any).__uw4Slice;
      return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,
        id:s.presence.id,pose:s.sim.pose,backend:s.host.backend,world:s.loader.report().runtime,
        clientLed:s.presence.clientLedGuestMotion,restored:s.presence.restoredWorldFoot,status:s.presence.currentStatus,transport:s.presence.transportKind,
        skyMounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='sky'&&c.state==='mounted').length,
        remotes:s.presence.remoteActors().length};
    });
    console.log('D_P01_ACTUAL_HOST '+JSON.stringify({diagnostic,errors}));
    const dir=resolve(process.env.JA02_EVIDENCE_DIR!);
    await mkdir(dir,{recursive:true});
    await writeFile(resolve(dir,'d-p01-actual-host.json'),JSON.stringify({diagnostic,errors},null,2));
    expect(diagnostic.preparation.status,JSON.stringify(diagnostic)).toBe('prepared');
    expect(diagnostic.preparation.result.chunks).toBe(8);
    expect(diagnostic.preparation.result.instances).toBe(174);
    expect(diagnostic.preparation.result.entryAllowed).toBe(false);
    expect(diagnostic.preparation.result.probes[0].ready).toBe(true);
    expect(diagnostic.preparation.result.probes[1].ready).toBe(true);
    expect(diagnostic.preparation.result.probes.slice(2).map((p:any)=>p.ready)).toEqual([false,false,false]);
    expect(diagnostic.preparation.residual).toBe(0);
    expect(diagnostic.skyMounted).toBe(0);
    if(process.env.UW4_EXPECT_MOUNTED_AUTHORITY==='1') {
      expect(diagnostic.clientLed).toBe(true);expect(diagnostic.status).toBe('connected');
      expect(diagnostic.restored).toMatchObject({east:223,north:180,height:12});
    }
    expect(diagnostic.domain).toBe('town');
    expect(diagnostic.revision).toBe(0);
    expect(errors).toEqual([]);
  } finally {await context.close();}
});
