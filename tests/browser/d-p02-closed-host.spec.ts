import {test,expect,devices} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const exact=process.env.UW4_CANDIDATE_STATION_EXACT==='on';
const selection=exact?'d-p02-station-exact':'d-p02-station';
test('D-P02 fixed station placements use real PlayCanvas V/S without admitting partial station',async({browser})=>{
 test.setTimeout(130000);
 const context=await browser.newContext(),page=await context.newPage();
 const errors:string[]=[],httpErrors:string[]=[],requests:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url());});
 page.on('request',r=>{if(r.url().includes(exact?'/d-p02-exact-source/':'/d-p02-source/')||r.url().includes('/models/world-v4/space/'))requests.push(r.url());});
 try{
  await page.goto('/?prepare='+selection+'&name=D-P02封闭资源',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:100000}).toMatch(/^(prepared|rejected)$/);
  const actual=await page.evaluate(()=>{
   const s=(window as any).__uw4Slice;
   return {preparation:s.closedPreparation,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,
    backend:s.host.backend,pose:s.sim.pose,world:s.loader.report().runtime,
    remaining:s.loader.report().chunks.filter((c:any)=>c.domainId.startsWith('candidate-weiyang-')&&c.state==='mounted').length};
  });
  console.log('D_P02_ACTUAL_HOST '+JSON.stringify({actual,errors,httpErrors,requests:requests.length}));
  expect(actual.preparation.status,JSON.stringify(actual)).toBe('prepared');
  expect(actual.preparation.result).toMatchObject({chunks:8,instances:exact?45:33,entryAllowed:false,authority:'none'});
  expect(actual.preparation.result.colliders).toBeGreaterThan(0);
  expect(actual.preparation.result.blockers).toBeGreaterThan(0);
  expect(actual.preparation.residual).toBe(0);expect(actual.remaining).toBe(0);
  expect(actual.domain).toBe('town');expect(actual.revision).toBe(0);
  expect(requests.some(u=>u.includes(exact?'/d-p02-exact-source/':'/d-p02-source/'))).toBe(true);
  if(exact){expect(requests.filter(u=>u.includes('/generated-d-p02/')).length).toBe(4);expect(actual.preparation.result.diagnostic).toMatchObject({meshProviders:20,crateBlocked:true,wrongDomainClear:true});}
  expect(requests.some(u=>u.includes('/models/world-v4/space/'))).toBe(true);
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
  const admission=await page.evaluate(async()=>await (window as any).__uw4Presence.transfer('d-p02-station'));
  expect(admission.kind).toBe('rejected');
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,'d-p02-actual-host.json'),JSON.stringify({actual,errors,httpErrors,requests,admission},null,2));
 }finally{await context.close();}
});
test('D-P02 mobile rejects before any new-space registry, visual or sidecar request',async({browser})=>{
 test.setTimeout(90000);
 const context=await browser.newContext({...devices['iPhone 13'],defaultBrowserType:undefined} as any),page=await context.newPage();
 const requests:string[]=[],errors:string[]=[];
 page.on('request',r=>{if(r.url().includes('/__uw4/prepare/d-p02-station')||r.url().includes('/d-p02-source/')||r.url().includes('/d-p02-exact-source/')||r.url().includes('/models/world-v4/space/'))requests.push(r.url());});
 page.on('pageerror',e=>errors.push(String(e)));
 try{
  await page.goto('/?prepare='+selection+'&name=D-P02移动端',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.closedPreparation?.status??'booting'),{timeout:70000}).toBe('rejected');
  const actual=await page.evaluate(()=>{const s=(window as any).__uw4Slice;return {preparation:s.closedPreparation,domain:s.presence.currentDomain};});
  expect(actual.preparation.error).toContain('pc-only-space-resource-denied');
  expect(actual.domain).toBe('town');expect(requests).toEqual([]);expect(errors).toEqual([]);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,'d-p02-mobile-denied.json'),JSON.stringify({actual,requests,errors},null,2));
 }finally{await context.close();}
});
