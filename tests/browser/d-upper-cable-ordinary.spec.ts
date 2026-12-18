import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {townDayMs} from '../../src/shared/town-night-window';
import {summitReleaseApproaches} from '../../src/shared/za22-summit-presence-domain';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';

test('honest upper cable traveller boards at the summit and exits at the cloud deck',async({page,context})=>{
 const roundTrip=process.env.UW4_UPPER_ROPEWAY_ROUNDTRIP==='1',ascent=process.env.UW4_UPPER_ROPEWAY_ASCENT==='1';
 const from=ascent?347:800,to=ascent?800:347;
 test.setTimeout(roundTrip?1080000:600000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!),base=new URL(process.env.JA02_BASE_URL!);
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;
 expect(base.hostname).toBe('127.0.0.1');expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:base.origin,httpOnly:true,sameSite:'Lax'}]);
 const ev:any={scope:'fresh ordinary guest at the prior proven station foot with the exact full-line repair; original calendar and no simulated action',roundTrip,ascent,errors:[],http:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+new URL(r.url()).pathname);});
 const read=()=>page.evaluate((from)=>{
  const s=(window as any).__uw4Slice;if(!s)return;
  return {p:s.sim.pose,domain:s.presence.currentDomain,ready:s.worldGroundReady,gate:s.startupViewGate,
   line:s.presence.getCableLineState(2),scene:s.presence.cableStationScene,offer:s.presence.cableDockOffer,
   ride:s.presence.cableRideState,car:s.presence.occupiedCableCabin,eyeY:s.camera.getPosition().y,
   docks:s.host.app.root.findByName('original-upper-dock-frame:'+(from===347?'cloud-deck-0':'summit-0'))?.children.length,log:s.log.slice(-6)};
 },from);
 const aim=async(yaw:number)=>{
  for(let i=0;i<11;i++){
   const delta=yaw-(await read())!.p.yaw,d=Math.atan2(Math.sin(delta),Math.cos(delta));
   if(Math.abs(d)<.017)return;
   await page.mouse.move(640,400);await page.mouse.down();
   await page.mouse.move(640+Math.max(-420,Math.min(420,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();
  }
  throw Error('upper cable approach heading did not settle');
 };
 const go=async(t:{east:number;north:number})=>{
  for(let i=0;i<40;i++){
   const p=(await read())!.p,e=t.east-p.east,n=t.north-p.north,d=Math.hypot(e,n);
   if(d<.18)return;
   await aim(Math.atan2(e,n));await page.keyboard.press('w',{delay:Math.max(16,Math.min(230,Math.round((d-.09)*120)))});
  }
  throw Error('original deck approach stopped: '+JSON.stringify({t,at:(await read())?.p}));
 };
 await mkdir(dir,{recursive:true});
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return s?.domain==='summit'&&s.ready&&s.gate==='released'&&s.docks>0&&
   s.scene?.line===2&&s.scene.cabins.some((c:any)=>Math.abs(c.height-from)<.2);},{timeout:85000}).toBe(true);
  ev.start=await read();expect(ev.start.line).toMatchObject({stage:'full-line',version:30,weightMounted:[true,true,true,true]});
  const cabin=ev.start.scene.cabins.find((c:any)=>Math.abs(c.height-from)<.2).cabin as 0|1;
  const point=ascent?{east:cabin===0?286.56:283.44,north:cabin===0?688:676,height:347}:summitReleaseApproaches[cabin];
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  const path=await planOriginalPumpWalk(page,point,.22,.29,ascent?75:57,ascent?23000:17000);
  ev.approach=path;
  if(path.length)for(const goal of path)await go(goal);
  else await go(point);
  const action=page.locator('#scene-interact');
  await expect(action).toContainText('登乘'+(cabin+1)+'号车厢',{timeout:185000});
  ev.boardOffer=await read();expect(ev.boardOffer.offer).toMatchObject({line:2,cabin,action:'board'});
  await page.keyboard.press('e');
  await expect.poll(async()=>{const r=(await read())?.ride;return r?.ride?.line===2&&r.ride.cabin===cabin&&r.locked;},{timeout:10000}).toBe(true);
  ev.boarded=await read();
  await expect.poll(async()=>{const s=await read();return !!s?.car&&s.car.rideId===ev.boarded.ride.ride.rideId&&(ascent?s.car.height>from+5:s.car.height<from-5)&&Math.abs(s.eyeY-(s.car.height+1.6))<.45;},{timeout:85000}).toBe(true);
  ev.moving=await read();await page.screenshot({path:resolve(dir,'upper-ropeway-ordinary-moving.png')});
  await expect(action).toContainText('到站下车',{timeout:325000});
  ev.exitOffer=await read();expect(ev.exitOffer.offer).toMatchObject({line:2,cabin,action:'exit'});
  expect(ev.exitOffer.offer.anchor.height).toBeCloseTo(to,1);
  await page.keyboard.press('e');
  await expect.poll(async()=>{const s=await read();return s?.domain==='summit'&&s.ready&&!s.ride.locked&&s.p.grounded&&Math.abs(s.p.height-to)<.18;},{timeout:45000}).toBe(true);
  ev.landed=await read();await page.screenshot({path:resolve(dir,'upper-ropeway-ordinary-landed.png')});
  if(roundTrip){
   // The public exit anchor is the board anchor for the same cabin. Keep the
   // same browser, principal, itinerary and wall-clock schedule on the return.
   await expect(action).toContainText('登乘'+(cabin+1)+'号车厢',{timeout:townDayMs+10000});
   ev.returnOffer=await read();expect(ev.returnOffer.offer).toMatchObject({line:2,cabin,action:'board'});
   await page.keyboard.press('e');
   await expect.poll(async()=>{const r=(await read())?.ride;return r?.ride?.line===2&&r.ride.cabin===cabin&&r.locked;},{timeout:10000}).toBe(true);
   ev.returnBoarded=await read();expect(ev.returnBoarded.ride.ride.rideId).not.toBe(ev.boarded.ride.ride.rideId);
   await expect.poll(async()=>{const s=await read();return !!s?.car&&s.car.rideId===ev.returnBoarded.ride.ride.rideId&&s.car.height>352&&Math.abs(s.eyeY-(s.car.height+1.6))<.45;},{timeout:95000}).toBe(true);
   ev.returnMoving=await read();await page.screenshot({path:resolve(dir,'upper-ropeway-ordinary-return-moving.png')});
   await expect(action).toContainText('到站下车',{timeout:325000});
   ev.returnExitOffer=await read();expect(ev.returnExitOffer.offer).toMatchObject({line:2,cabin,action:'exit'});
   expect(ev.returnExitOffer.offer.anchor.height).toBeCloseTo(800,1);
   await page.keyboard.press('e');
   await expect.poll(async()=>{const s=await read();return s?.domain==='summit'&&s.ready&&!s.ride.locked&&s.p.grounded&&Math.abs(s.p.height-800)<.18;},{timeout:45000}).toBe(true);
   ev.returnLanded=await read();await page.screenshot({path:resolve(dir,'upper-ropeway-ordinary-return-landed.png')});
  }
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }finally{ev.final=await read().catch(()=>null);await writeFile(resolve(dir,'upper-ropeway-ordinary.json'),JSON.stringify(ev,null,2));}
});
