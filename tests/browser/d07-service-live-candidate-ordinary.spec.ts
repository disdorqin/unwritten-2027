/** Exact isolated preview host only. This fixture starts with a known
 * test checkpoint; keyboard/WS/renderer acceptance is real, natural orbital
 * admission is explicitly NOT tested. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
test('native D07 service isolated fixture: actual keyboard from canonical gate through west service gate',async({page,context})=>{
 test.setTimeout(300000);
 const token=process.env.UW4_D07_FIXTURE_TOKEN,dir=process.env.JA02_EVIDENCE_DIR;
 test.skip(!token||!dir,'explicit isolated D07 fixture only');
 expect(token,'isolated test token required').toBeTruthy();expect(dir,'fixture evidence directory').toBeTruthy();
 await mkdir(dir!,{recursive:true});await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:token!,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const out:any={scope:'isolated admitted test checkpoint, ordinary keyboard and actual server/render; NOT natural orbital admission',errors:[],http:[],sourceRequests:[],consoleErrors:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')out.consoleErrors.push(m.text().slice(0,400));});page.on('request',r=>{const u=new URL(r.url());if(u.pathname.includes('weiyang')||u.pathname.includes('d07')||u.pathname.includes('/space/'))out.sourceRequests.push(u.pathname);});page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const c=s.loader.getSlot('original-weiyang-ring-lower');return {slot:c?{state:c.state,error:c.error,roots:c.mounted?.roots.length}:null,report:s.report?.chunks?.filter((x:any)=>x.chunkId?.includes('weiyang')),support:s.support.diagnostics,pose:s.sim.pose,domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.worldGroundReady,gate:s.startupViewGate,log:s.log,groundTrace:s.groundTrace?.slice(-3),active:s.input.state.active,blocked:s.sim.blockedCount,d07:s.presence.d07Joint,enabled:s.presence.nativeD07ServiceCandidateSupported,service:s.presence.d07Service,d09:s.presence.d09Expedition,d09Enabled:s.presence.nativeD09ExpeditionCandidateSupported,d09Slot:(()=>{const d=s.loader.getSlot('original-weiyang-d09-expedition');return d?{state:d.state,error:d.error,roots:d.mounted?.roots.length,blocked:d.blocked}:null;})(),text:document.getElementById('scene-interact')?.textContent};});
 await page.setViewportSize({width:1280,height:800});const btn=page.locator('#scene-interact');
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 const face=async(yaw:number)=>{await activate();for(let i=0;i<10;i++){const p=(await read())!.pose,e=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));if(Math.abs(e)<.025)return;await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-e/.002))),400,{steps:4});await page.mouse.up();}throw Error('candidate view did not settle');};
 try{
  await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.gate==='released'&&p.pose.grounded&&p.domain==='weiyang-hub'&&p.enabled&&p.d07?.offer==='balance');},{timeout:75000}).toBe(true);
  out.start=await read();expect(out.start.rev).toBe(7);await activate();await expect(btn).toContainText('平衡气闸压力',{timeout:12000});
  await page.keyboard.press('e');await expect.poll(async()=>(await read())?.d07?.offer,{timeout:10000}).toBe('open');out.balanced=await read();await activate();
  await expect(btn).toContainText('复核气压后开启');await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.d07?.phase,{timeout:18000}).toBe('open');out.open=await read();expect([out.open.d07.left,out.open.d07.right]).toEqual([20,20]);
  await page.screenshot({path:join(dir!,'D07-native-open-fixture.png')});await face(0);
  const end=Date.now()+15000;
  for(;;){const p=(await read())!.pose,d=298.28-p.north;if(Math.abs(d)<.12)break;if(Date.now()>end)throw Error('ordinary D07 walk stopped '+JSON.stringify(p));
   await face(d>=0?0:Math.PI);await page.keyboard.down('w');try{let best=Math.abs(d);const stop=Date.now()+Math.max(100,Math.min(250,best*120));
    do{await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await read())!.pose,left=Math.abs(298.28-q.north);if(left<.12||left>best+.04)break;best=Math.min(best,left);}while(Date.now()<stop);
   }finally{await page.keyboard.up('w');}
  }
  await face(Math.PI);await expect.poll(async()=>(await read())?.d07?.offer,{timeout:12000}).toBe('close');await expect(btn).toContainText('关闭气闸');
  out.north=await read();expect(out.north.pose.north).toBeGreaterThan(298);expect(out.north.rev).toBe(7);
  await page.screenshot({path:join(dir!,'D07-native-north-fixture.png')});await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.d07?.phase,{timeout:18000}).toBe('sealed');
  out.closed=await read();expect([out.closed.d07.left,out.closed.d07.right]).toEqual([0,0]);expect(out.closed.blocked).toBe(0);
  // Move with real keyboard and mouse, not injected pose. Walk to the exact
  // west actuator socket, then make the next verified physical crossing.
  const walk=async(east:number,north:number)=>{
   const deadline=Date.now()+30000;
   while(Date.now()<deadline){
    const p=(await read())!.pose,dx=east-p.east,dn=north-p.north,d=Math.hypot(dx,dn);if(d<.09)return;
    await face(Math.atan2(dx,dn));await page.keyboard.down('w');
    try{let best=d;const stop=Date.now()+Math.max(85,Math.min(650,d*115));do{
      await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await read())!.pose,remaining=Math.hypot(east-q.east,north-q.north);if(remaining<.09||remaining>best+.04)break;best=Math.min(best,remaining);
    }while(Date.now()<stop);}finally{await page.keyboard.up('w');}
   }
   throw Error('service walk stopped '+JSON.stringify(await read()));
  };
  await walk(256,318.7);await walk(256,319);await face(0);
  await expect.poll(async()=>(await read())?.service?.offer?.action,{timeout:12000}).toBe('balance');
  out.westBefore=await read();await expect(btn).toContainText('西门平衡压力');
  await page.keyboard.press('e');await expect.poll(async()=>(await read())?.service?.offer?.action,{timeout:10000}).toBe('open');
  await activate();await expect(btn).toContainText('西门复核气压后开启');await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.service?.phase,{timeout:18000}).toBe('open');
  out.westOpen=await read();await page.screenshot({path:join(dir!,'D07-service-west-open-fixture.png')});
  await walk(256,320.94);await face(Math.PI);
  await expect.poll(async()=>(await read())?.service?.offer?.action,{timeout:12000}).toBe('close');await expect(btn).toContainText('西门关闭');
  out.westNorth=await read();await page.screenshot({path:join(dir!,'D07-service-west-cross-fixture.png')});await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.service?.phase,{timeout:18000}).toBe('sealed');
  out.westClosed=await read();expect(Object.values(out.westClosed.service.steps).every(x=>x===0)).toBe(true);expect(out.westClosed.pose.north).toBeGreaterThan(320.8);
  if(process.env.UW4_D07_FULL_SERVICE_FIXTURE==='on'){
    const drive=async(gate:string,label:string,south:number,north:number)=>{
      await walk(256,south);await face(0);
      await expect.poll(async()=>(await read())?.service?.offer?.gate,{timeout:12000}).toBe(gate);
      await expect(btn).toContainText(label+'平衡压力');await page.keyboard.press('e');
      await expect.poll(async()=>(await read())?.service?.offer?.action,{timeout:10000}).toBe('open');
      await activate();await expect(btn).toContainText(label+'复核气压后开启');await page.keyboard.press('e');
      await expect.poll(async()=>(await read())?.service?.phase,{timeout:18000}).toBe('open');
      await page.screenshot({path:join(dir!,'D07-service-'+gate+'-open-fixture.png')});
      await walk(256,north);await face(Math.PI);await expect.poll(async()=>(await read())?.service?.offer?.action,{timeout:12000}).toBe('close');
      await expect(btn).toContainText(label+'关闭');await page.keyboard.press('e');
      await expect.poll(async()=>(await read())?.service?.phase,{timeout:18000}).toBe('sealed');
      out[gate+'Closed']=await read();expect(Object.values(out[gate+'Closed'].service.steps).every(x=>x===0)).toBe(true);
    };
    await walk(256,350);await walk(256,380);await walk(256,405);
    await drive('inner','内气闸',408.7,414.43);
    await drive('outer','外气闸',414.29,422.14);
    expect(out.outerClosed.pose.north).toBeGreaterThan(422);
    await page.screenshot({path:join(dir!,'D07-service-port-resealed-fixture.png')});
    if(process.env.UW4_D09_CLOSED_BERTH_FIXTURE==='on'){
      // Isolated guest has NO original earned orbital permission. This must
      // mount the exact berth and allow the ordinary physical approach, but
      // it must not offer admission to the closed hatch or make up a loadout.
      await expect.poll(async()=>{const p=await read();return !!(p?.d09Enabled&&p.d09Slot?.state==='mounted');},{timeout:90000}).toBe(true);
      await walk(260,422);await walk(274,422);await walk(274,430);await walk(274,434.12);await face(0);
      await expect.poll(async()=>(await read())?.d09?.phase,{timeout:10000}).toBe('closed');
      out.d09Approach=await read();expect(out.d09Approach.d09.offer).toBeNull();expect(out.d09Approach.d09Slot.roots).toBe(22);
      await page.screenshot({path:join(dir!,'D09-expedition-closed-berth-fixture.png')});
      await page.keyboard.press('e');await page.waitForTimeout(500);expect((await read())?.d09?.step).toBe(0);
      out.d09Closed=await read();
    }

  }

  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=await read().catch(()=>null);await writeFile(join(dir!,'d07-service-native-fixture.json'),JSON.stringify(out,null,2));}
});