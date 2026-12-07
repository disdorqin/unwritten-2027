import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('D host compressed P01 parent selection and actual failed compressed fetch fallback',async({browser})=>{
 test.setTimeout(150000);
 const results:any[]=[];
 for(const fail of [false,true]){
  const context=await browser.newContext(),page=await context.newPage();
  const errors:string[]=[],httpErrors:string[]=[],compressedRequests=new Set<string>(),rawRequests=new Set<string>();let injected=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
  page.on('request',r=>{const path=new URL(r.url()).pathname;if(!path.includes('/underground/hlod/'))return;if(path.endsWith('.meshopt.glb'))compressedRequests.add(path);else if(path.endsWith('.glb'))rawRequests.add(path);});
  if(fail)await page.route(/\/underground\/hlod\/.*\.meshopt\.glb(?:\?|$)/,async route=>{injected++;await route.abort('failed');});
  try{
   await page.goto('/?prepare=c-p01-hlod-meshopt&name=C-P01-Meshopt-'+Number(fail),{waitUntil:'domcontentloaded'});
   await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:70000}).toMatch(/^(prepared|rejected)$/);
   const actual=await page.evaluate(()=>{const s=(window as any).__uw4Slice;return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,backend:s.host.backend,mounted:s.loader.report().chunks.filter((c:any)=>c.domainId==='underground/mine'&&c.state==='mounted').length,extraCameras:s.host.app.root.findByName('closed-hlod-warm-camera')!==null};});
   results.push({fail,actual,errors,httpErrors,injected,compressedRequests:[...compressedRequests],rawRequests:[...rawRequests]});
   expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
   expect(actual.preparation.result).toMatchObject({chunks:9,instances:322,entryAllowed:false,authority:'none'});
   const d=actual.preparation.result.diagnostic;
   expect(d).toMatchObject({groups:12,members:267,extraEncodedBytes:fail?10468776:4011980,restored:true,playerEntry:false,encoding:fail?'raw':'meshopt'});
   if(fail){expect(injected).toBeGreaterThan(0);expect(d.fallback).toBeTruthy();expect(rawRequests.size).toBe(12);}
   else{expect(d.fallback).toBeNull();expect(compressedRequests.size).toBe(12);expect(rawRequests.size).toBe(0);}
   expect(d.drawn.length).toBe(12);expect(d.drawn.every((r:any)=>r.pixels>=16)).toBe(true);
   expect(d.sourceColliders).toBe(d.selectedColliders);expect(d.sourceBlockers).toBe(d.selectedBlockers);
   expect(actual.mounted).toBe(0);expect(actual.preparation.residual).toBe(0);expect(actual.extraCameras).toBe(false);
   expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
  }finally{
   await context.close();
   const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'c-p01-meshopt-single-host.json'),JSON.stringify(results,null,2));
   console.log('D_MESHOPT_HOST '+JSON.stringify(results));
  }
 }
});
