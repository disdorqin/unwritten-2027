import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('sole host uses C pixel-qualified full HLOD alternatives without changing source S or guest domain',async({browser})=>{
 test.setTimeout(252000);
 const kind=process.env.UW4_FULL_HLOD_KIND;
 if(kind!=='scale'&&kind!=='legacy')throw Error('explicit verified HLOD alternative required');
 const expected=kind==='scale'?{chunks:32,groups:100,members:862,held:0,parentBytes:26317768}:{chunks:5,groups:15,members:123,held:5,parentBytes:12129136};
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url())});
 let actual:any;
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return s?{preparation:s.closedPreparation,backend:s.host.backend,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,
 mounted:s.loader.report().chunks.filter((c:any)=>c.domainId.startsWith('underground/')&&c.runtime.lod>=0).length,
 extraCamera:!!s.host.app.root.findByName('closed-hlod-warm-camera'),pool:s.containers.textureSharingDiagnostics}:null});
 try{
  await page.goto('/?prepare=c-full-hlod-'+kind+'&name=D-HLOD-'+kind,{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>(await read())?.preparation?.status??'booting',{timeout:237000}).toMatch(/^(prepared|rejected)$/);
  actual=await read();
  expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  const p=actual.preparation.result,d=p.diagnostic;
  expect(p).toMatchObject({chunks:expected.chunks,entryAllowed:false,authority:'none'});
  expect(d).toMatchObject({kind,groups:expected.groups,members:expected.members,held:expected.held,parentBytes:expected.parentBytes,restored:true,remainingTextures:0,remainingReferences:0});
  expect(d.drawn.length).toBe(expected.groups);expect(d.drawn.every((r:any)=>r.pixels>=16)).toBe(true);
  expect(new Set(d.drawn.map((r:any)=>r.id)).size).toBe(expected.groups);
  expect(d.peakEncodedUpperBytes).toBeLessThanOrEqual(d.encodedLimitBytes);
  expect(actual.preparation.residual).toBe(0);expect(actual.mounted).toBe(0);expect(actual.extraCamera).toBe(false);
  expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  actual??=await read().catch(()=>null);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,'c-full-hlod-'+kind+'-single-host.json'),JSON.stringify({actual,errors,httpErrors},null,2));
  console.log('D_FULL_HLOD_HOST '+JSON.stringify({actual,errors,httpErrors}));await context.close();
 }
});
