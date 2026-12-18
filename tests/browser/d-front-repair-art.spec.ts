import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('the four genuinely hung weights appear on the original frame with its exact body collision',async({page,context})=>{
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const url=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_FRONT_REPAIR_ART_COOKIE!;
 expect(url.hostname).toBe('127.0.0.1');expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:url.origin,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'formal host, original frame at the certified approach beside the real repaired shared save',errors:[],http:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const art=s.host.app.root.findByName('original-front-repair-weightFrame'),p=s.sim.pose,domain=s.presence.currentDomain;
  const visible=s.host.app.scene.layers.getLayerById(0)?.getCulledInstances(s.camera.camera.camera)?.opaque?.some((mi:any)=>mi.node===art);
  const q=(east:number,north:number)=>s.support.bodyBlocked({domainId:'town',east,north,standH:140,supportHeight:140,radius:.27});
  return {domain,p,ready:s.worldGroundReady,release:s.startupViewGate,line:s.presence.getCableLineState(1),visible,
   vertexCount:art?.render?.meshInstances?.[0]?.mesh.vertexBuffer?.numVertices,centerSolid:q(440.6,514.9),standClear:!q(439.98,515.98),log:s.log};
 });
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return !!(s?.domain==='town'&&s.ready&&s.release==='released'&&s.vertexCount>0);},{timeout:67000}).toBe(true);
  out.before=await read();expect(out.before.line).toMatchObject({stage:'full-line',version:30,weightMounted:[true,true,true,true]});
  expect(out.before.centerSolid).toBe(true);expect(out.before.standClear).toBe(true);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640,140,{steps:7});await page.mouse.up();
  await expect.poll(async()=>((await read())?.p.pitch??0)<-.35).toBe(true);
  await expect.poll(async()=>(await read())?.visible===true).toBe(true);
  out.shown=await read();expect(out.shown.vertexCount).toBe(14*24);expect(out.shown.p.height).toBe(140);
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
  await page.screenshot({path:resolve(dir,'front-repair-four-real-weights.png')});
 }finally{
  out.final=await read().catch(()=>null);await writeFile(resolve(dir,'front-repair-art.json'),JSON.stringify(out,null,2));
 }
});
