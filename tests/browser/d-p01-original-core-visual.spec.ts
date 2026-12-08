import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('original sky pinned V and exact S consumed by existing host without opening a player domain',async({browser})=>{
 test.setTimeout(130000);
 const context=await browser.newContext(),page=await context.newPage(),errors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 try{
  await page.goto('/?prepare=d-p01-core-visual&name=original-core',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>page.evaluate(()=> (window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:100000}).toMatch(/^(prepared|rejected)$/);
  const diagnostic=await page.evaluate(()=>{
   const s=(window as any).__uw4Slice;
   return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,backend:s.host.backend,
    sceneRootExists:!!s.host.app.root.findByName('d-p01-original-core-diagnostic'),cameraExists:!!s.host.app.root.findByName('closed-hlod-warm-camera'),
    skyMounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='sky'&&c.state==='mounted').length};
  });
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,'d-p01-original-core-visual.json'),JSON.stringify({diagnostic,errors},null,2));
  console.log('D_P01_ORIGINAL_CORE_VISUAL '+JSON.stringify({diagnostic,errors}));
  expect(diagnostic.preparation.status,JSON.stringify(diagnostic)).toBe('prepared');
  expect(diagnostic.preparation.result.diagnostic.pixels).toBeGreaterThanOrEqual(16);
  expect(diagnostic.preparation.result.diagnostic.meshInstances).toBeGreaterThanOrEqual(200);
  expect(diagnostic.preparation.result.diagnostic.scope).toBe('original-paired-closed-vs');
  expect(diagnostic.preparation.result.diagnostic.certified.map((p:any)=>p.ready)).toEqual([true,true,true]);
  expect(diagnostic.preparation.result.diagnostic.rejected.map((p:any)=>p.ready)).toEqual([false,false,false]);
  expect(diagnostic.preparation.result.diagnostic.wrongDomain).toBe(false);
  expect(diagnostic.preparation.result.diagnostic.residualSupport).toBe(false);
  expect(diagnostic.preparation.result.entryAllowed).toBe(false);
  expect(diagnostic.preparation.residual).toBe(0);
  expect(diagnostic.sceneRootExists).toBe(false);expect(diagnostic.cameraExists).toBe(false);expect(diagnostic.skyMounted).toBe(0);
  expect(diagnostic.domain).toBe('town');expect(diagnostic.revision).toBe(0);expect(errors).toEqual([]);
 }finally{await context.close();}
});
