/** V-line V3 performance root-cause review: measure the SAME production entry
 * with NO Playwright input/screenshot during the sampling window. If the active
 * frame long tails disappear while engine stage budgets stay low, the >100 ms
 * spikes seen in screenshot specs are harness CDP injection stalls, not town
 * rendering cost. No clock/authority manipulation; only perf reset + idle. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('idle active frames have no >100ms long tail on the real GPU',async({page})=>{
 test.setTimeout(300000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const ev:any={errors:[],http:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,perf=(window as any).__uw4Perf.summary();
  return {ready:s.loader.hasTraversableChunkAt(s.presence.currentDomain,p.east,p.north,p.height+.12),
   grounded:p.grounded,cover:!document.getElementById('loading-cover')!.hidden,domain:s.presence.currentDomain,
   backend:perf.backend,software:perf.software,colors:s.host.app.root.findComponents('render').flatMap((c:any)=>c.meshInstances??[])
    .filter((m:any)=>m.instancingData?.vertexBuffer?.format.hasColor).reduce((r:any,m:any)=>({groups:r.groups+1,instances:r.instances+m.instancingData.count}),{groups:0,instances:0}),
   perf};});
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?backend='+(process.env.UW4_LIGHTING_BACKEND??'webgl2')+'&name=V-Perf-Idle-Review',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.grounded&&!x.cover&&x.domain==='town');},{timeout:70000}).toBe(true);
  ev.start=await read();
  // Clear the frame sampler, then let the real engine run untouched for ~8 s.
  await page.evaluate(()=>(window as any).__uw4Perf.reset());
  await page.waitForTimeout(8000);
  ev.idle=await read();
  const p=ev.idle.perf,a=p.q2.frame.active;
  ev.summary={backend:p.backend,software:p.software,frames:p.frames,active:a.frames,
   activeP50:a.frameMs.p50,activeP95:a.frameMs.p95,activeMax:a.frameMs.maxMs,
   over25:a.frameMs.over25,over50:a.frameMs.over50,over100:a.frameMs.over100,
   cpuUpdateP99:p.cpuUpdateMs.p99,cpuRenderP99:p.cpuRenderMs.p99,gpuP99:p.gpuMs.p99,
   stagingP95:p.q2.stage?.stages?.staging?.p95??null,draws:p.draws,
   colors:ev.idle.colors};
  expect(p.software!==true).toBe(true);
  expect(ev.summary.colors.instances).toBeGreaterThan(50000);
  // The core finding: with no harness input during sampling, the active frame
  // long tail vanishes. This isolates the >100 ms spikes in screenshot specs
  // to CDP injection stalls, not town rendering / staging / GPU work.
  expect(ev.summary.over100).toBe(0);
  expect(ev.summary.activeP95).toBeLessThan(33.4);
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{await writeFile(resolve(out,'perf-idle-review.json'),JSON.stringify(ev,null,2));}
});
