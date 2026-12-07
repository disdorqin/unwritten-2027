import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('sole candidate host indexes full partition v3 and stages every underground chunk through bounded worksets',async({browser})=>{
 test.setTimeout(225000);
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
 let actual:any;
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return s?{preparation:s.closedPreparation,backend:s.host.backend,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,pose:s.sim.pose,
  mounted:s.loader.report().chunks.filter((c:any)=>c.domainId.startsWith('underground/')&&c.runtime.lod>=0).length,partition:s.loader.partitionDiagnostics,pool:s.containers.textureSharingDiagnostics}:null;});
 try{
  await page.goto('/?prepare=c-full-closed&name=C-full-closed',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>(await read())?.preparation?.status??'booting',{timeout:205000}).toMatch(/^(prepared|rejected)$/);
  actual=await read();
  expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  expect(actual.preparation.result).toMatchObject({chunks:94,instances:3533,entryAllowed:false,authority:'none'});
  const result=actual.preparation.result,d=result.diagnostic;
  expect(result.colliders+result.blockers).toBe(9017);
  expect(d).toMatchObject({roomCenters:209,partitionRooms:209,partitionPortals:178,unresolved:4,supportZones:14,doorStates:13,simultaneousFullMap:false});
  expect(d.domains.map((r:any)=>r.chunks)).toEqual([1,25,14,18,36]);
  expect(d.visualDependencyGlbs).toBe(899);
  expect(d.peakEncodedImageBytes).toBeGreaterThan(0);
  expect(d.peakEncodedVisualBytes).toBeLessThanOrEqual(d.encodedBatchLimitBytes);
  expect(d.peakEncodedSupportBytes).toBeLessThanOrEqual(d.encodedBatchLimitBytes);
  expect(d.domains.every((r:any)=>r.sharedHits>0)).toBe(true);
  expect(actual.pool).toMatchObject({textures:0,references:0,gpuEstimatedBytes:0});
  expect(actual.mounted).toBe(0);expect(actual.preparation.residual).toBe(0);
  expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  actual??=await read().catch(()=>null);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'c-full-closed-single-host.json'),JSON.stringify({actual,errors,httpErrors},null,2));console.log('D_FULL_C_HOST '+JSON.stringify({actual,errors,httpErrors}));await context.close();
 }
});
