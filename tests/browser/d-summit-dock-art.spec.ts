import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createMainSummitRegistrationLandmarks} from '../../tools/voxel-tavern/town-blockout/main-summit-registration';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';

test('original two fixed summit dock meshes render at the accepted summit foot',async({page,context})=>{
 const wing=process.env.UW4_SUMMIT_WING_ART==='1';test.setTimeout(wing?210000:125000);
 const base=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);
 expect(base.hostname).toBe('127.0.0.1');
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:base.origin,httpOnly:true,sameSite:'Lax'}]);
 const ev:any={scope:'fresh ordinary guest at the previously accepted H800 release foot; no unlock, ride or seeded action',errors:[],http:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('original-upper-docks-r1')||u.pathname.includes('original-summit-wing-r1'))ev.http.push({path:u.pathname,status:r.status()});if(r.status()>=400&&!u.pathname.endsWith('/favicon.ico'))ev.errors.push(r.status()+' '+u.pathname);});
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
  const frame=app.root.findByName('original-summit-wing-rack:world'),cloth=frame?.findByName('snow-wing-rack-cloth');
  const wingDraws=draws.filter((m:any)=>{for(let n=m.node;n;n=n.parent)if(n===cloth)return true;return false;}).length;
  const lodge=app.root.findByName('original-summit-registration:world');
  const lodgeDraws=draws.filter((m:any)=>{for(let n=m.node;n;n=n.parent)if(n===lodge)return true;return false;}).length;
  const p=s.sim.pose;
  return {docks,p,wingDraws,lodgeDraws,ready:s.worldGroundReady,gate:s.startupViewGate,domain:s.presence.currentDomain,
   deck:s.support.query({domainId:'summit',east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.4})?.topH,log:s.log.slice(-5)};
 });
 await page.setViewportSize({width:1280,height:800});
 await mkdir(dir,{recursive:true});
 try{
  if(wing)await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{ev.scene=await sample();return ev.scene?.domain==='summit'&&ev.scene?.ready&&ev.scene?.gate==='released'&&
   ev.scene?.deck===800&&ev.scene?.docks.slice(0,2).every((d:any)=>d.children===1)&&ev.scene?.docks.some((d:any)=>d.draws>0);},{timeout:85000}).toBe(true);
  expect(ev.scene.p.grounded).toBe(true);expect(ev.scene.docks.slice(2).every((d:any)=>d.children===0)).toBe(true);
  expect(ev.http.filter((p:any)=>p.status===200&&p.path.includes('original-upper-docks-r1'))).toHaveLength(2);
  if(wing){
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   const aim=async(yaw:number)=>{
    for(let i=0;i<11;i++){
     const d=yaw-(await sample())!.p.yaw,delta=Math.atan2(Math.sin(d),Math.cos(d));if(Math.abs(delta)<.018)return;
     await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-420,Math.min(420,Math.round(-delta/.002))),400,{steps:4});await page.mouse.up();
    }throw Error('survey heading did not settle');
   };
   const go=async(east:number,north:number)=>{
    for(let i=0;i<65;i++){
     const p=(await sample())!.p,e=east-p.east,n=north-p.north,d=Math.hypot(e,n);if(d<.19)return;
     await aim(Math.atan2(e,n));await page.keyboard.press('w',{delay:Math.max(15,Math.min(440,Math.round((d-.09)*124)))});
    }throw Error('summit walk stopped '+JSON.stringify({east,north,p:(await sample())?.p}));
   };
   const survey=createMainSummitRegistrationLandmarks().summit.routes.fromCable;
   ev.footSegments=[];
   for(const t of [...survey,{east:65.55,north:1014,height:800},{east:65.55,north:1016.1,height:800},{east:66.62,north:1016.1,height:800}]){
    const target={east:300+t.east,north:676+t.north,height:800};
    const route=await planOriginalPumpWalk(page,target,.18,.47,58,15000);
    ev.footSegments.push({target,walk:route.length});
    if(route.length)for(const step of route)await go(step.east,step.north);else await go(target.east,target.north);
    if(t.east===54&&t.north===998){
     await aim(Math.atan2(362.5-target.east,1680.8-target.north));
     await expect.poll(async()=>{ev.lodge=await sample();return ev.lodge?.lodgeDraws>0;},{timeout:20000}).toBe(true);
     await page.screenshot({path:resolve(dir,'original-summit-passport-lodge.png')});
    }
   }
   await aim(Math.PI/2);
   await expect.poll(async()=>{ev.wing=await sample();return ev.wing?.ready&&ev.wing.wingDraws>0;},{timeout:30000}).toBe(true);
   await expect(page.locator('#scene-interact')).toContainText('领取雪翼');
   expect(ev.http.filter((p:any)=>p.status===200&&p.path.includes('original-summit-wing-r1'))).toHaveLength(1);
   await page.screenshot({path:resolve(dir,'original-summit-wing-live.png')});
  }
  expect(ev.errors).toEqual([]);
 }finally{
  await page.screenshot({path:resolve(dir,'original-summit-docks-live.png')}).catch(()=>{});
  await writeFile(resolve(dir,'original-summit-docks-live.json'),JSON.stringify(ev,null,2));
 }
});
