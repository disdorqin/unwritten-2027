import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original two fixed summit dock meshes render at the accepted summit foot',async({page,context})=>{
 test.setTimeout(125000);
 const base=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);
 expect(base.hostname).toBe('127.0.0.1');
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:base.origin,httpOnly:true,sameSite:'Lax'}]);
 const ev:any={scope:'fresh ordinary guest at the previously accepted H800 release foot; no unlock, ride or seeded action',errors:[],http:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('original-upper-docks-r1'))ev.http.push({path:u.pathname,status:r.status()});if(r.status()>=400&&!u.pathname.endsWith('/favicon.ico'))ev.errors.push(r.status()+' '+u.pathname);});
 const sample=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return;
  const app=s.host.app,layer=app.scene.layers.getLayerById(0),camera=s.camera.camera.camera;
  const culled=layer?.getCulledInstances(camera),draws=[...(culled?.opaque??[]),...(culled?.transparent??[])];
  const docks=['summit-0','summit-1','cloud-deck-0','cloud-deck-1'].map(id=>{
   const root=app.root.findByName('original-upper-dock-frame:'+id);
   return {id,children:root?.children.length,draws:draws.filter((m:any)=>{
    for(let n=m.node;n;n=n.parent)if(n===root)return true;return false;
   }).length};
  });
  const p=s.sim.pose;
  return {docks,p,ready:s.worldGroundReady,gate:s.startupViewGate,domain:s.presence.currentDomain,
   deck:s.support.query({domainId:'summit',east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.4})?.topH,log:s.log.slice(-5)};
 });
 await page.setViewportSize({width:1280,height:800});
 await mkdir(dir,{recursive:true});
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{ev.scene=await sample();return ev.scene?.domain==='summit'&&ev.scene?.ready&&ev.scene?.gate==='released'&&
   ev.scene?.deck===800&&ev.scene?.docks.slice(0,2).every((d:any)=>d.children===1)&&ev.scene?.docks.some((d:any)=>d.draws>0);},{timeout:85000}).toBe(true);
  expect(ev.scene.p.grounded).toBe(true);expect(ev.scene.docks.slice(2).every((d:any)=>d.children===0)).toBe(true);
  expect(ev.http.filter((p:any)=>p.status===200)).toHaveLength(2);expect(ev.errors).toEqual([]);
 }finally{
  await page.screenshot({path:resolve(dir,'original-summit-docks-live.png')}).catch(()=>{});
  await writeFile(resolve(dir,'original-summit-docks-live.json'),JSON.stringify(ev,null,2));
 }
});
