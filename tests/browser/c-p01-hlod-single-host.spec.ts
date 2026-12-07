import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('C verified 12 HLOD parents draw on actual D host without guest entry',async({browser})=>{
 test.setTimeout(135000);
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
 try{
  await page.goto('/?prepare=c-p01-hlod&name=C-P01-HLOD',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:110000}).toMatch(/^(prepared|rejected)$/);
  const actual=await page.evaluate(()=>{const s=(window as any).__uw4Slice;return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,pose:s.sim.pose,backend:s.host.backend,mounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='underground/mine'&&c.state==='mounted').length,extraCameras:s.host.app.root.findByName('closed-hlod-warm-camera')!==null};});
  console.log('C_P01_D_HLOD '+JSON.stringify({actual,errors,httpErrors}));
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'c-p01-hlod-single-host.json'),JSON.stringify({actual,errors,httpErrors},null,2));
  expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  expect(actual.preparation.result).toMatchObject({chunks:9,instances:322,entryAllowed:false,authority:'none'});
  const d=actual.preparation.result.diagnostic;
  expect(d).toMatchObject({groups:12,members:267,extraEncodedBytes:10468776,restored:true,playerEntry:false});
  expect(d.drawn.length).toBe(12);expect(d.drawn.every((r:any)=>r.pixels>=16)).toBe(true);
  expect(d.sourceColliders).toBe(d.selectedColliders);expect(d.sourceBlockers).toBe(d.selectedBlockers);
  expect(actual.mounted).toBe(0);expect(actual.preparation.residual).toBe(0);expect(actual.extraCameras).toBe(false);
  expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{await context.close();}
});
