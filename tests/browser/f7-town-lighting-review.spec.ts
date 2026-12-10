import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('ordinary production entry renders original town at the authoritative review phase',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const ev:any={errors:[],http:[],console:[]};
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')ev.console.push(m.text().slice(0,1000));});
 page.on('pageerror',e=>ev.errors.push(String(e)));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const app=s.host.app,p=s.sim.pose,beacon=app.root.findByName('lighthouse-beacon'),bm=beacon?.findComponents('render')[0]?.meshInstances?.[0]?.material,sun=app.root.findByName('original-town-directional-key'),a=app.scene.ambientLight,ground=app.root.findByName('original-town-ground-visual');
 return {pose:p,beacon:beacon&&{enabled:beacon.enabled,material:bm?.name,depthWrite:bm?.depthWrite,blend:bm?.blendType},phase:s.townEnvironment?.phase,ambient:[a.r,a.g,a.b],sun:sun&&{enabled:sun.enabled,intensity:sun.light.intensity,shadows:sun.light.castShadows,direction:[sun.up.x,sun.up.y,sun.up.z]},ground:ground?.children.length,colors:app.root.findComponents('render').flatMap((c:any)=>c.meshInstances??[]).filter((m:any)=>m.instancingData?.vertexBuffer?.format.hasColor).reduce((r:any,m:any)=>({groups:r.groups+1,instances:r.instances+m.instancingData.count}),{groups:0,instances:0}),ready:s.loader.hasTraversableChunkAt('town',p.east,p.north,p.height+.12),cover:!document.getElementById('loading-cover')!.hidden,gate:s.startupViewGate,log:s.log,report:s.loader.report().chunks.map((c:any)=>({id:c.chunkId,state:c.state,error:c.error,blocked:c.blocked})),perf:(window as any).__uw4Perf.summary()};});
 try{
  const prewarm=process.env.UW4_LIGHTING_PREWARM==='covered'?'covered':'off';
  await page.setViewportSize({width:1280,height:800});await page.goto('/?backend='+(process.env.UW4_LIGHTING_BACKEND??'webgl2')+'&prewarm='+prewarm,{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();const fail=s?.report?.find((c:any)=>c.id==='town-street'&&c.state==='failed');if(fail)throw Error(JSON.stringify(fail));return !!(s?.ready&&s.pose.grounded&&!s.cover&&s.sun?.enabled&&s.ground>0&&s.ambient[0]>.24);},{timeout:65000}).toBe(true);
  await page.waitForTimeout(800);
  ev.start=await read();expect(ev.start.colors.groups).toBeGreaterThan(40);expect(ev.start.colors.instances).toBeGreaterThan(50000);expect(ev.start.beacon?.material).toBe('original lighthouse additive beam');expect(ev.start.beacon?.depthWrite).toBe(false);expect(ev.start.beacon?.enabled).toBe(['nightfall','deep-night'].includes(ev.start.phase));expect(ev.start.sun.shadows).toBe(false);expect(ev.start.sun.direction[1]).toBeGreaterThan(.05);
  await page.screenshot({path:resolve(out,'lighting-front.png')});
  await page.locator('#desktop-enter').click();await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('app-canvas');
  await page.mouse.move(640,400);await page.mouse.move(880,400,{steps:6});await page.waitForTimeout(350);
  ev.second=await read();await page.screenshot({path:resolve(out,'lighting-turn.png')});
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{ev.final=await read().catch(()=>null);await page.screenshot({path:resolve(out,'lighting-final.png')}).catch(()=>{});await writeFile(resolve(out,'lighting-review.json'),JSON.stringify(ev,null,2));}
});
