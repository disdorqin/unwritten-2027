import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('actual town host shares exact encoded ledger with all four selected underground owner companions',async({browser})=>{
 test.setTimeout(130000);
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return s?{preparation:s.closedPreparation,backend:s.host.backend,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,pose:s.sim.pose,mounted:s.loader.report().chunks.filter((c:any)=>c.runtime.lod>=0).map((c:any)=>c.chunkId),budget:s.loader.worksetBudgetDiagnostics}:null;});
 let actual:any;
 try{
  await page.goto('/?prepare=c-joined-host&name=C-joined-host',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>(await read())?.preparation?.status??'booting',{timeout:110000}).toMatch(/^(prepared|rejected)$/);
  actual=await read();expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  expect(actual.preparation.result).toMatchObject({chunks:4,entryAllowed:false,authority:'none'});
  const d=actual.preparation.result.diagnostic;
  expect(d.indexed).toMatchObject({chunks:94,instances:3584,assets:848,resources:1835});
  expect(d.rows.map((r:any)=>r.group)).toEqual(['mine','river','city','palace']);
  expect(d.rows.reduce((n:number,r:any)=>n+r.frames,0)).toBeGreaterThan(2600);
  expect(d.rows.reduce((n:number,r:any)=>n+r.metres,0)).toBeGreaterThan(330);
  expect(d.active.reservations-d.baseline.reservations).toBe(8);
  expect(d.after).toMatchObject({visualBytes:d.baseline.visualBytes,supportBytes:d.baseline.supportBytes,reservations:d.baseline.reservations});
  expect(actual.mounted.sort()).toEqual(['town-core','town-landmark','town-street']);
  expect(actual.preparation.residual).toBe(0);expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  actual??=await read().catch(()=>null);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'d-joined-host.json'),JSON.stringify({actual,errors,httpErrors},null,2));console.log('D_JOINED_ACTUAL_HOST '+JSON.stringify({actual,errors,httpErrors}));await context.close();
 }
});
