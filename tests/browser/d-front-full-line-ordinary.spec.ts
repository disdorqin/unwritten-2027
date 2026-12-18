import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('ordinary guest boards the repaired front ropeway at the middle platform and rides to a real next station',async({page,context})=>{
 test.setTimeout(450000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const url=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_MOUNTAIN_REPAIR_RESUME_COOKIE!;
 expect(url.hostname).toBe('127.0.0.1');expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:url.origin,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'fresh isolated visitor at a previously certified H140 middle foot, with the unchanged reel and four-weight shared state from a genuine prior play',errors:[],http:[],rideCommands:[]};
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const app=s.host.app,sun=app.root.findByName('original-town-directional-key');
  return {lit:!!sun?.enabled,light:sun?.light?.intensity,weather:s.townEnvironment?.phase,p:s.sim.pose,domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,gate:s.startupViewGate,ready:s.worldGroundReady,
   line:s.presence.getCableLineState(1),ride:s.presence.cableRideState,car:s.presence.occupiedCableCabin,eyeY:s.camera.getPosition().y,offer:s.presence.cableDockOffer,station:s.presence.cableStationScene,log:s.log};
 });
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 page.on('websocket',ws=>ws.on('framereceived',f=>{if(typeof f.payload!=='string')return;try{
  const m=JSON.parse(f.payload);
  if(m.type==='cable-ride-result'||m.type==='world-domain-transfer-result')out.rideCommands.push(m);
 }catch{}}));
 const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a)),cx=640,cy=400;
 async function face(yaw:number){
  for(let i=0;i<12;i++){
   const d=angle(yaw-(await read())!.p.yaw);if(Math.abs(d)<.016)return;
   await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+Math.max(-420,Math.min(420,Math.round(-d/.002))),cy,{steps:4});await page.mouse.up();
  }
  throw Error('could not aim ordinary dock camera');
 }
 async function walk(east:number,north:number){
  for(let i=0;i<40;i++){
   const p=(await read())!.p,e=east-p.east,n=north-p.north,len=Math.hypot(e,n);
   if(len<.16)return;
   await face(Math.atan2(e,n));await page.keyboard.press('w',{delay:Math.min(220,Math.max(11,Math.round((len-.10)*105)))});
  }
  throw Error('ordinary dock approach stopped '+JSON.stringify({east,north,p:(await read())!.p}));
 }
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return !!(s?.domain==='town'&&s.ready&&s.gate==='released'&&s.p.grounded);},{timeout:65000}).toBe(true);
  out.start=await read();expect(out.start.line).toMatchObject({stage:'full-line',version:30,weightMounted:[true,true,true,true]});
  expect(out.start.p.height).toBe(140);
  await page.locator('#app-canvas').click({position:{x:cx,y:cy}});
  // They are the surveyed, mounted fixture's actual cabin-zero approach
  // and board points. The other cabin can never claim this station anchor.
  await walk(438.45,517.9);await walk(438.45,520);
  out.platform=await read();expect(Math.abs(out.platform.p.height-140)).toBeLessThan(.12);
  const button=page.locator('#scene-interact');
  out.stationSamples=[];
  await expect.poll(async()=>{
   const w=await read();if(w?.station){out.stationSamples.push({t:Date.now(),cabins:w.station.cabins});if(out.stationSamples.length>24)out.stationSamples.shift();}
   return w?.offer?.action==='board'&&w.offer.line===1&&w.offer.cabin===0;
  },{timeout:175000,intervals:[250,500,1000]}).toBe(true);
  await expect(button).toContainText('登乘1号车厢');
  out.boardOffer=await read();expect(out.boardOffer.offer).toMatchObject({action:'board',line:1,cabin:0});
  await page.screenshot({path:resolve(dir,'front-full-line-board-offer.png')});await page.keyboard.press('e');
  await expect.poll(async()=>{const r=(await read())?.ride;return r?.ride?.line===1&&r.ride.cabin===0&&r.locked;},{timeout:9000}).toBe(true);
  out.boarded=await read();
  await expect.poll(async()=>{const x=await read();return !!(x?.car&&x.car.rideId===out.boarded.ride.ride.rideId&&
   Math.abs(x.car.height-140)>4&&Math.abs(x.eyeY-(x.car.height+1.6))<.45);},{timeout:50000}).toBe(true);
  await expect.poll(async()=>{const s=await read();return !!(s?.lit&&s.light>.1&&s.weather);},{timeout:5500}).toBe(true);
  out.moving=await read();await page.screenshot({path:resolve(dir,'front-full-line-moving.png')});
  await expect(button).not.toContainText('到站下车');
  await expect(button).toContainText('到站下车',{timeout:175000});
  out.exitOffer=await read();
  expect(out.exitOffer.offer).toMatchObject({action:'exit',line:1,cabin:0});
  expect(Math.abs(out.exitOffer.offer.anchor.height-140)).toBeGreaterThan(5);
  await page.keyboard.press('e');
  await expect.poll(async()=>{const s=await read();return !!(s?.ready&&s.p.grounded&&!s.ride.ride&&!s.ride.locked&&
    Math.abs(s.p.height-out.exitOffer.offer.anchor.height)<.18&&Math.hypot(s.p.east-out.exitOffer.offer.anchor.east,s.p.north-out.exitOffer.offer.anchor.north)<.8);},{timeout:35000}).toBe(true);
  out.arrived=await read();expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
  await page.screenshot({path:resolve(dir,'front-full-line-arrived.png')});
  const returnHeight=out.arrived.p.height,returnDirection=Math.sign(140-returnHeight);
  expect([26,347]).toContain(returnHeight);
  const offerFor=(action:string)=>async()=>{const x=await read();return x?.offer?.action===action&&x?.offer?.line===1&&x?.offer?.cabin===0;};
  // The original arrival apron is also the original departure apron. Leave
  // both actions to the server; a natural first trip can leave either
  // end station, so the actual dock determines the return direction.
  await expect.poll(offerFor('board'),{timeout:145000}).toBe(true);
  await expect(button).toContainText('登乘1号车厢');
  await page.keyboard.press('e');
  await expect.poll(async()=>{const r=(await read())?.ride;return r?.ride?.line===1&&r.ride.cabin===0&&r.locked;},{timeout:9000}).toBe(true);
  out.returnBoard=await read();
  await expect.poll(async()=>{const s=await read();return !!(s?.lit&&s.car&&s.car.rideId===out.returnBoard.ride.ride.rideId&&
   returnDirection*(s.car.height-returnHeight)>4&&Math.abs(s.eyeY-(s.car.height+1.6))<.45);},{timeout:75000}).toBe(true);
  out.returnMoving=await read();await page.screenshot({path:resolve(dir,'front-full-line-return-moving.png')});
  await expect.poll(offerFor('exit'),{timeout:140000}).toBe(true);
  await expect(button).toContainText('到站下车');
  out.returnExit=await read();expect(out.returnExit.offer.anchor.height).toBeCloseTo(140,1);
  await page.keyboard.press('e');
  await expect.poll(async()=>{const s=await read();return !!(s?.ready&&s.p.grounded&&!s.ride.ride&&!s.ride.locked&&Math.abs(s.p.height-140)<.18);},{timeout:35000}).toBe(true);
  out.returned=await read();expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
  await page.screenshot({path:resolve(dir,'front-full-line-returned.png')});
 }finally{
  out.final=await read().catch(()=>null);await writeFile(resolve(dir,'front-full-line-ordinary.json'),JSON.stringify(out,null,2));
 }
});
