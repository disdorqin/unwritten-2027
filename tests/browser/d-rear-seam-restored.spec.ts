import {test,expect} from '@playwright/test';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {originalCloudRunwayStart} from '../../src/shared/original-cloud-runway';
import {createMainSummitRegistrationLandmarks} from '../../tools/voxel-tavern/town-blockout/main-summit-registration';
import {mixTownSkyColor,townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {resolve} from 'node:path';
test('restored front gate visitor crosses to rear and returns with ordinary unlocked keyboard input',async({page,context})=>{
 const permit=process.env.UW4_SUMMIT_WING_JOURNEY==='1',cloudArt=process.env.UW4_CLOUD_PASSPORT_ART==='1';
 test.setTimeout(permit&&!cloudArt?620000:180000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const ev:any={scope:'isolated saved N665, ordinary keyboard movement, real transfers; not fresh-spawn whole mountain',errors:[],http:[],legs:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain;return {p,domain:d,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),floor:s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24})?.topH,blocked:s.sim.blockedCount,escape:s.sim.needsEscape,active:s.input.state.active,locked:s.input.pointerLocked,release:s.input.releaseDiagnostic,initialHandshake:s.presence.initialTransportHandshakeOnly,protectedLock:s.presence.legacyTransportLocked,cover:!document.getElementById('loading-cover')!.hidden,pending:s.domainWorksets.pending,log:s.log,perf:(window as any).__uw4Perf.summary()};});
 const ready=async(d:string,rev:number)=>{await expect.poll(async()=>{const s=await read();return !!(s?.domain===d&&s.rev===rev&&s.ready&&s.p.grounded&&!s.escape&&!s.cover&&!s.pending&&s.status==='connected'&&Math.abs(s.floor-347)<.025);},{timeout:65000}).toBe(true);return (await read())!};
 const go=async(key:string,d:string,rev:number,n:number,sign:number)=>{
  await page.keyboard.down(key);
  try{await expect.poll(async()=>{const s=await read();return !!(s?.domain===d&&s.rev===rev&&s.p.grounded&&(s.p.north-n)*sign>=0);},{timeout:35000,intervals:[50,100,200]}).toBe(true);}
  finally{await page.keyboard.up(key);}
  const s=await ready(d,rev);expect(s.locked).toBe(false);expect(s.active).toBe(true);expect(Math.abs(s.p.east-300)).toBeLessThan(.25);ev.legs.push(s);
 };
 const face=async(yaw:number)=>{
  for(let i=0;i<11;i++){
   const a=yaw-(await read())!.p.yaw,d=Math.atan2(Math.sin(a),Math.cos(a));if(Math.abs(d)<.015)return;
   await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-420,Math.min(420,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();
  }throw Error('official passport hike aim did not settle');
 };
 const walk=async(target:{east:number;north:number;height:number},d:string,rev:number,stop=.24)=>{
  const until=Date.now()+55000;
  for(;;){
   const s=(await read())!,p=s.p,e=target.east-p.east,n=target.north-p.north,left=Math.hypot(e,n);
   if(s.domain!==d||s.rev!==rev||Date.now()>until)throw Error('passport route stopped '+JSON.stringify({target,p,d,rev}));
   if(left<stop&&p.grounded&&Math.abs(p.height-target.height)<1.25){(ev.passportRoute??=[]).push({target,p});return;}
   await face(Math.atan2(e,n));if(left>7)await page.keyboard.down('Shift');
   try{await page.keyboard.press('w',{delay:Math.max(16,Math.min(left>7?650:155,Math.round((left-.07)*(left>7?95:133))))});}finally{if(left>7)await page.keyboard.up('Shift');}
  }
 };
 const walkRouted=async(target:{east:number;north:number;height:number},dom:string,rev:number)=>{
  const steps=await planOriginalPumpWalk(page,target,.18,.38,58,18000,3.0);
  for(const p of steps)await walk(p,dom,rev,.145);
  await walk(target,dom,rev,.20);
 };
 const ledger=resolve(process.env.DEVSPACE_MANAGED_TEMP!,'guest-ledger'),passport=resolve(ledger,'summit-passports');
 const stage=async()=>{const files=(await readdir(passport)).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));
  return files.length===1?JSON.parse(await readFile(resolve(passport,files[0]!),'utf8')).stage:0;
 };
 const stamp=async(label:string,n:number)=>{
  await expect(page.locator('#scene-interact')).toContainText(label,{timeout:12000});await page.keyboard.press('e');
  await expect.poll(stage,{timeout:8500}).toBe(n);(ev.stamps??=[]).push({label,stage:n,at:(await read())?.p});
 };
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto(cloudArt?'/?prewarm=off':'/?prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  ev.start=await ready('mountain',1);expect(Math.abs(ev.start.p.north-665)).toBeLessThan(.1);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  await expect.poll(async()=>({locked:(await read())?.locked,active:(await read())?.active})).toEqual({locked:false,active:true});
  if(permit){
   ev.scope='same ordinary guest starts at the prior accepted front seam, no profile, item or gameplay state seeded';expect(await stage()).toBe(0);
   if(cloudArt){
    // The foot can be released before nearby optional art streams. Plan
    // from the live original bodies, not a view that still lacks the rail.
    await expect.poll(()=>page.evaluate(()=>{
     const s=(window as any).__uw4Slice,app=s.host.app;
     return ['original-cloud-terrace:world','original-cloud-registration:world'].every(id=>!!app.root.findByName(id)?.children.length)&&
      s.support.bodyBlockingSurfaces({domainId:'mountain',east:304.375,north:659.64,standH:347,radius:.27,bodyHeight:1.8})
       .some((surface:any)=>surface.id==='original-cloud-terrace');
    }),{timeout:15000}).toBe(true);
   }
   await walkRouted({east:306,north:659,height:347},'mountain',1);
   if(cloudArt){
    await face(0);
    await expect.poll(async()=>{
     ev.monumentDraws=await page.evaluate(()=>{
      const s=(window as any).__uw4Slice,app=s.host.app;
      const root=app.root.findByName('original-cloud-registration:world');
      const culled=app.scene.layers.getLayerById(0)?.getCulledInstances(s.camera.camera.camera);
      return (culled?.opaque??[]).filter((m:any)=>{for(let n=m.node;n;n=n.parent)if(n===root)return true;return false;}).length;
     });
     return ev.monumentDraws;
    },{timeout:15000}).toBeGreaterThan(0);
    await page.screenshot({path:resolve(dir,'original-cloud-passport-monument.png')});
   }
   await stamp('云台护照盖章',1);
   if(cloudArt){
    await face(-Math.PI/2);
    await expect.poll(async()=>{
     ev.terrace=await page.evaluate(()=>{
      const s=(window as any).__uw4Slice,app=s.host.app,root=app.root.findByName('original-cloud-terrace:world');
      const culled=app.scene.layers.getLayerById(0)?.getCulledInstances(s.camera.camera.camera);
      const draws=[...(culled?.opaque??[]),...(culled?.transparent??[])].filter((m:any)=>{
       for(let n=m.node;n;n=n.parent)if(n===root)return true;return false;
      });
      const marker=root?.findByName('cloud-terrace-printed-chinese-inscription');
      return {previewBlocked:!!s.loader.getSlot('main-summit'),draws:draws.length,instances:draws.reduce((n:number,d:any)=>n+(d.instancingData?.count??0),0),
       lights:root?.findComponents('light').length??0,inscription:!!marker?.render?.meshInstances[0]?.material.emissiveMap};
     });
     return ev.terrace?.previewBlocked===false&&ev.terrace?.draws>0&&ev.terrace?.instances>0&&ev.terrace?.lights===3&&ev.terrace?.inscription===true;
    },{timeout:15000}).toBe(true);
    if(process.env.UW4_CLOUD_RIDGE_SKY==='1'){
     await expect.poll(async()=>{
      const state=await page.evaluate(()=>{
       const s=(window as any).__uw4Slice,c=s.camera.camera.clearColor,f=s.host.app.scene.fog;
       const rgb=(x:any)=>Math.round(x.r*255)*65536+Math.round(x.g*255)*256+Math.round(x.b*255);
       return {env:s.presence.townEnvironment,foot:s.sim.pose,sky:rgb(c),fog:rgb(f.color),near:f.start,far:f.end};
      });
      if(!state.env?.weather||!Number.isFinite(state.env.dawnEpoch))return false;
      const expected=townNightWeatherAt(state.env.epochMs,state.env.dawnEpoch);
      const channel=(a:number,b:number)=>Math.max(...[0,8,16].map(n=>Math.abs((a>>n&255)-(b>>n&255))));
      // The field can tint both colours by the same active storm strength.
      // The exact weather-field mapping is checked by the host regression.
      const fits=[0,...Array.from({length:51},(_,i)=>(35+i)/100)].map(t=>({t,
       sky:mixTownSkyColor(expected.skyColor,0xd8e2e9,t),fog:mixTownSkyColor(expected.fogColor,0xd8e2e9,t)}));
      const match=fits.find(x=>channel(state.sky,x.sky)<=2&&channel(state.fog,x.fog)<=2);
      ev.sky={actual:state.sky,origin:expected.skyColor,fog:state.fog,originFog:expected.fogColor,
       near:state.near,far:state.far,phase:expected.phase,tint:match?.t};
      return !!match&&state.near>=0&&state.far>state.near;
     },{timeout:12000}).toBe(true);
    }
    await page.screenshot({path:resolve(dir,'original-cloud-terrace-ring-and-furnishings.png')});
    if(process.env.UW4_STARPORT_GROUND_WITNESS==='1'){
     await walkRouted(originalCloudRunwayStart,'mountain',1);await face(Math.PI/2);
     const inspect=()=>page.evaluate(()=>{
      const s=(window as any).__uw4Slice,app=s.host.app,pose=s.sim.pose;
      const marks=app.root.findByName('original-cloud-runway-marks');
      const draw=marks?.render?.meshInstances[0];
      const ground=s.support.query({domainId:'mountain',east:pose.east,north:pose.north,heightH:pose.height+.12,maxDrop:.24});
      const c=app.scene.layers.getLayerById(0)?.getCulledInstances(s.camera.camera.camera);
      const flight=s.presence.legacyTransportState.flight;
      return {pose,ground:ground?.topH,available:flight?.launchReady===true,marks:draw?.mesh?.primitive[0]?.count??0,
       draws:(c?.opaque??[]).filter((m:any)=>m===draw).length,label:document.getElementById('scene-interact')?.textContent,
       domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue};
     });
     await expect.poll(async()=>{ev.runway=await inspect();return ev.runway.draws;},{timeout:8000}).toBe(1);
     expect(ev.runway.ground).toBe(347);expect(ev.runway.marks).toBe(360);expect(ev.runway.available).toBe(false);
     await page.screenshot({path:resolve(dir,'original-cloud-starport-runway.png')});
     await page.keyboard.press('e');
     expect((await inspect()).domain).toBe('mountain');expect((await inspect()).revision).toBe(1);
     ev.runwayScope='Natural keyboard approach from a previously accepted H347 foot, with no earned flight parts. No rocket launch or sky arrival claimed.';
    }
    expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);return;
   }
   await walkRouted({east:300,north:665,height:347},'mountain',1);await face(0);
  }
  await go('w','summit',2,672,1);
  await go('w','summit',2,710,1);
  await page.screenshot({path:resolve(dir,'rear-entry.png')});
  if(permit){
   const src=JSON.parse(await readFile('assets-source/world-v4/legacy/q1/q1-public-summit-route.json','utf8'));expect(src.hiking.waypoints).toHaveLength(34);
   for(const p of src.hiking.waypoints.slice(1))await walk({east:src.hikingFrame.worldEastOffset+p.east,north:src.hikingFrame.worldNorthOffset+p.north,height:p.height},'summit',2,.27);
   const survey=createMainSummitRegistrationLandmarks().summit.routes.fromTrail;
   for(const t of survey){const q={east:t.east+300,north:t.north+676,height:t.height};await walkRouted(q,'summit',2);
    if(t.east===50&&t.north===998)await stamp('山顶护照盖章',2);
   }
   await stamp('山顶护照登记',3);
   for(const q of [{east:365.55,north:1690,height:800},{east:365.55,north:1692.1,height:800},{east:366.62,north:1692.1,height:800}])await walkRouted(q,'summit',2);
   await face(Math.PI/2);await expect(page.locator('#scene-interact')).toContainText('领取雪翼');await page.keyboard.press('e');
   const item=async()=>{try{const d=JSON.parse(await readFile(resolve(ledger,'underground-inventory-v1.json'),'utf8'));
    const people=Object.entries(d.players);return people.length===1&&(people[0]![1] as any).snowWingReceipt==='summit-wing/'+people[0]![0];}catch{return false;}};
   await expect.poll(item,{timeout:8000}).toBe(true);ev.wingClaimed=true;
   await page.screenshot({path:resolve(dir,'original-summit-passport-and-snow-wing.png')});
   expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);return;
  }
  await go('s','mountain',3,665,-1);
  expect(ev.legs.at(-1).blocked).toBe(ev.start.blocked);expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{ev.final=await read().catch(()=>null);await writeFile(resolve(dir,'rear-seam-restored.json'),JSON.stringify(ev,null,2));await page.screenshot({path:resolve(dir,'rear-seam-final.png')}).catch(()=>{});console.log('F7_REAR_SEAM '+JSON.stringify({start:ev.start?.p,legs:ev.legs.map((s:any)=>({p:s.p,domain:s.domain,rev:s.rev,locked:s.locked,blocked:s.blocked})),failure:ev.failure,final:ev.final?.p,log:ev.final?.log,errors:ev.errors,http:ev.http}));}
});
