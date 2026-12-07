import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('D host consumes pinned texture sharing with actual compressed HLOD and fully retires the closed selection',async({browser})=>{
 test.setTimeout(110000);
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
 let actual:any;
 try{
  await page.goto('/?prepare=c-p01-textures&name=C-P01-Textures',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:85000}).toMatch(/^(prepared|rejected)$/);
  actual=await page.evaluate(()=>{const s=(window as any).__uw4Slice;return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,backend:s.host.backend,mounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='underground/mine'&&c.state==='mounted').length,extraCameras:s.host.app.root.findByName('closed-hlod-warm-camera')!==null};});
  expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  expect(actual.preparation.result).toMatchObject({chunks:9,instances:322,colliders:207,blockers:820,entryAllowed:false,authority:'none'});
  const d=actual.preparation.result.diagnostic;
  expect(d).toMatchObject({groups:12,members:267,extraEncodedBytes:4011980,encoding:'meshopt',fallback:null,restored:true,playerEntry:false});
  expect(d.visualDependencyGlbs).toBe(76);
  expect(d.drawn.every((r:any)=>r.pixels>=16)).toBe(true);
  expect(d.texturePool.references).toBeGreaterThan(d.texturePool.textures);
  expect(d.texturePool.hits).toBeGreaterThan(0);
  expect(d.texturePool.verifiedResources).toBeGreaterThan(0);
  expect(actual.preparation.result.texturePoolAfter).toMatchObject({references:0,textures:0,gpuEstimatedBytes:0});
  expect(actual.mounted).toBe(0);expect(actual.preparation.residual).toBe(0);expect(actual.extraCameras).toBe(false);
  expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'c-p01-texture-single-host.json'),JSON.stringify({actual,errors,httpErrors},null,2));
  console.log('D_TEXTURE_HOST '+JSON.stringify({actual,errors,httpErrors}));await context.close();
 }
});
