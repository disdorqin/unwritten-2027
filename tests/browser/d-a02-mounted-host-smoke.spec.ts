/** Actual original mounted Node authority + 4.0 PlayCanvas host. No seeded
 * identities, pose mutations, fake policy or production grants. Narrow
 * ordinary walking/touch safety gate; not cross-domain or real phone proof. */
import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {readFile} from 'node:fs/promises';
import {originalTourClockSource} from '../../src/shared/world-v4/original-tour-package';
test('D-A02 original mounted policy: two live visitors, keyboard/touch and input safety',async({browser})=>{
 test.setTimeout(120000);
 const a=await browser.newContext(),b=await browser.newContext({hasTouch:true,viewport:{width:1000,height:700}});
 const pa=await a.newPage(),pb=await b.newPage();
 const errors:string[]=[],httpErrors:string[]=[],pilotFrames:string[]=[],interactionFrames:string[]=[];
 for(const p of [pa,pb]){
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('websocket',ws=>ws.on('framesent',f=>{if(typeof f.payload!=='string')return;try{const m=JSON.parse(f.payload);if(/"kind":"(?:flight|sky-wing|space-mission)-action"/.test(f.payload))pilotFrames.push(f.payload);if(m.type==='event'||m.type==='world-domain-transfer'||m.type==='space-mission-depart')interactionFrames.push(f.payload);}catch{}}));
  p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+r.url())});
 }
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const info=(p:typeof pa)=>p.evaluate(()=>{
  const s=(window as any).__uw4Slice;
  if(!s?.presence)return null;
  const f=s.sim.pose,d=s.presence.currentDomain;
  return {id:s.presence.id,status:s.presence.currentStatus,transport:s.presence.transportKind,clientLed:s.presence.clientLedGuestMotion,
    domain:d,revision:s.presence.domainRevisionValue,restored:s.presence.restoredWorldFoot,pose:{...f},backend:s.host.backend,
    ready:s.loader.hasTraversableChunkAt(d,f.east,f.north,f.height+.12)&&!!s.support.query({east:f.east,north:f.north,heightH:f.height+.12,maxDrop:.24,domainId:d}),
    remotes:s.presence.remoteActors().map((v:any)=>({...v})),active:s.input.state.active,
    locked:s.presence.legacyTransportLocked,world:s.loader.report().runtime,
    environment:s.townEnvironment,weather:s.presence.townEnvironment?.weather,night:s.presence.townEnvironment?.night,
    zodiac:s.presence.zodiacActivity,zodiacDropMarkers:s.host.app.root.findByName('server-zodiac-dropped-stones')?.children.length??0,
    fog:{type:s.host.app.scene.fog.type,start:s.host.app.scene.fog.start,end:s.host.app.scene.fog.end}};
 });
 let evidence:any={};
 try{
  await pa.goto('/?name=D原权威甲',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await info(pa);return !!(x?.ready&&x.status==='connected'&&x.restored&&x.pose.grounded)},{timeout:50000}).toBe(true);
  await pb.goto('/?name=D原权威乙',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await info(pb);return !!(x?.ready&&x.status==='connected'&&x.remotes.length===1&&x.restored)},{timeout:50000}).toBe(true);
  await expect.poll(async()=>{const x=await info(pa),y=await info(pb);return !!(x?.environment&&y?.environment&&x.weather?.startedAt===y.weather?.startedAt&&x.environment.weather===x.weather.weather&&y.environment.weather===y.weather.weather)},{timeout:18000}).toBe(true);
  await expect.poll(async()=>{const x=await info(pa),y=await info(pb);return !!(x?.zodiac&&y?.zodiac&&x.zodiac.domainId==='town'&&y.zodiac.domainId==='town'&&x.zodiac.domainRevision===0&&y.zodiac.domainRevision===0&&x.zodiac.ringCount===y.zodiac.ringCount)},{timeout:18000}).toBe(true);
  if(process.env.UW4_ORIGINAL_TOUR==='on'){
   const clock=originalTourClockSource(await readFile('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'));
   const art=()=>pa.evaluate(()=>{const s=(window as any).__uw4Slice,engine=s?.host.app.root.findByName('tour-train-engine')?.parent;
    if(!engine||s.loader.getSlot('uw.f1.original-tour.track')?.state!=='mounted')return null;
    const p=engine.getPosition(),body=s.support.bodyBlocked({domainId:'town',east:p.x,north:-p.z,standH:p.y+.5,radius:.27,bodyHeight:1.8});
    return {east:p.x,north:-p.z,height:p.y,body,now:Date.now(),supported:s.presence.tourSupported};
   });
   await expect.poll(async()=>{const v=await art();if(!v?.supported||!v.body)return false;const p=clock.clockAt(v.now).vehicles[0]!;return Math.hypot(p.east-v.east,p.north-v.north,p.height-v.height)<5;},{timeout:20000}).toBe(true);
   evidence.originalRailArt=await art();
  }
  const aa=(await info(pa))!,bb=(await info(pb))!;
  expect(aa.zodiacDropMarkers).toBe(0);expect(bb.zodiacDropMarkers).toBe(0);
  expect(aa.fog.type).toBe('linear');expect(bb.fog.type).toBe('linear');
  expect(aa.fog.end).toBeGreaterThan(aa.fog.start);expect(bb.fog.end).toBeGreaterThan(bb.fog.start);
  expect(Math.abs(aa.environment.fogFar-aa.fog.end)).toBeLessThan(.001);expect(Math.abs(bb.environment.fogFar-bb.fog.end)).toBeLessThan(.001);
  evidence.before={aa,bb};expect(aa.clientLed&&bb.clientLed).toBe(true);
  expect(aa.domain).toBe('town');expect(bb.domain).toBe('town');expect(aa.id).not.toBe(bb.id);
  expect(aa.revision).toBe(0);expect(bb.revision).toBe(0);
  expect(aa.locked||bb.locked).toBe(false);
  await expect(pa.locator('#legacy-pilot-controls')).toBeHidden();
  await expect(pb.locator('#legacy-pilot-controls')).toBeHidden();
  await expect(pa.locator('#space-mission-status')).toBeHidden();
  await expect(pb.locator('#space-mission-status')).toBeHidden();
  await pa.locator('#app-canvas').click({position:{x:600,y:300}});
  await expect.poll(async()=>(await info(pa))?.active).toBe(true);
  const emptyBefore=(await info(pa))!;
  await pa.keyboard.press('e');await pa.waitForTimeout(250);
  const emptyAfter=(await info(pa))!;
  evidence.emptyGroundE={before:emptyBefore.pose,after:emptyAfter.pose,label:await pa.locator('#scene-interact').textContent(),visible:await pa.locator('#scene-interact').isVisible()};
  expect(Math.hypot(emptyAfter.pose.east-emptyBefore.pose.east,emptyAfter.pose.north-emptyBefore.pose.north)).toBeLessThan(.01);
  expect(interactionFrames).toEqual([]);
  await pa.keyboard.press('Digit3');expect(pilotFrames).toEqual([]);
  // Select a short real traversable segment at the server-issued checkpoint.
  // Use actual support and body clearance, never mutate pose to reach it.
  const direction=await pa.evaluate(()=>{
   const s=(window as any).__uw4Slice,p=s.sim.pose,d=s.presence.currentDomain;
   for(const [key,angle] of [['d',Math.PI/2],['a',-Math.PI/2],['w',0],['s',Math.PI]] as const){
    const heading=p.yaw+angle;let ok=true;
    for(let t=.15;t<=3;t+=.15){
     const east=p.east+Math.sin(heading)*t,north=p.north+Math.cos(heading)*t;
     const hit=s.support.query({east,north,heightH:p.height+.43,maxDrop:.89,domainId:d});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:d})){ok=false;break;}
    }
    if(ok)return key;
   }
   return null;
  });
  expect(direction).not.toBeNull();
  // Use the documented drag-look fallback; this isolated test must never
  // request Pointer Lock or change the user's system mouse state.
  await pa.locator('#app-canvas').click({position:{x:600,y:300}});
  await expect.poll(async()=>(await info(pa))?.active).toBe(true);
  expect(await pa.evaluate(()=>!!document.pointerLockElement)).toBe(false);
  const beforeLook=(await info(pa))!.pose;
  await pa.mouse.move(720,360);await pa.mouse.down();await pa.mouse.move(750,350);await pa.mouse.up();
  await expect.poll(async()=>{const p=(await info(pa))!.pose;return Math.hypot(Math.atan2(Math.sin(p.yaw-beforeLook.yaw),Math.cos(p.yaw-beforeLook.yaw)),p.pitch-beforeLook.pitch);},{timeout:5000}).toBeGreaterThan(.02);
  evidence.dragLook={before:beforeLook,after:(await info(pa))!.pose};
  // Real movement with pointer lock still disabled. Recalculate an unobstructed direction
  // after the mouse has changed the view, not from the old heading.
  const walkDirection=await pa.evaluate(()=>{
   const s=(window as any).__uw4Slice,p=s.sim.pose;
   for(const [key,offset] of [['d',Math.PI/2],['a',-Math.PI/2],['w',0],['s',Math.PI]] as const){
    const yaw=p.yaw+offset;let ok=true;
    for(let t=.15;t<=3;t+=.15){const east=p.east+Math.sin(yaw)*t,north=p.north+Math.cos(yaw)*t;
     const hit=s.support.query({east,north,heightH:p.height+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'})){ok=false;break;}}
    if(ok)return key;
   }return null;
  });expect(walkDirection).not.toBeNull();
  await pa.keyboard.down(walkDirection!);await pa.waitForTimeout(650);await pa.keyboard.up(walkDirection!);
  expect(await pa.evaluate(()=>!!document.pointerLockElement)).toBe(false);
  const walked=(await info(pa))!;evidence.walked=walked;
  expect(Math.hypot(walked.pose.east-aa.pose.east,walked.pose.north-aa.pose.north)).toBeGreaterThan(.6);
  await expect.poll(async()=>{const x=await info(pb);const r=x?.remotes.find((r:any)=>r.id===aa.id);return !!r&&Math.hypot(r.east-aa.pose.east,r.north-aa.pose.north)>.3},{timeout:12000}).toBe(true);
  await pa.keyboard.press('Escape');await expect.poll(async()=>(await info(pa))?.active).toBe(false);
  await expect.poll(()=>pa.evaluate(()=>!!document.pointerLockElement)).toBe(false);
  // Escape must not be immediately reactivated by the global resume handler.
  await pa.keyboard.press('Shift');await expect.poll(async()=>(await info(pa))?.active).toBe(false);
  await pa.locator('#app-canvas').click({position:{x:600,y:300}});await expect.poll(async()=>(await info(pa))?.active).toBe(true);
  // Existing touch jump button, real touch event, no forced coordinates.
  await pb.bringToFront();const ground=(await info(pb))!.pose.height;
  evidence.touchBefore=await info(pb);
  const jump=await pb.locator('#touch-jump').boundingBox();expect(jump).not.toBeNull();
  await pb.touchscreen.tap(jump!.x+jump!.width/2,jump!.y+jump!.height/2);
  await expect.poll(async()=>(await info(pb))?.active).toBe(true);
  await expect.poll(async()=>(await info(pb))?.pose.height??-999,{timeout:5000}).toBeGreaterThan(ground+.5);
  evidence.touchAir=await info(pb);
  await expect.poll(async()=>(await info(pb))?.pose.grounded,{timeout:7000}).toBe(true);
  evidence.after={aa:await info(pa),bb:await info(pb),direction,ground};
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);expect(pilotFrames).toEqual([]);expect(interactionFrames).toEqual([]);
 }finally{
  evidence.final={aa:await info(pa).catch(()=>null),bb:await info(pb).catch(()=>null)};
  await writeFile(resolve(out,'d-a02-mounted-host-smoke.json'),JSON.stringify({evidence,errors,httpErrors,pilotFrames},null,2));
  console.log('D_A02_MOUNTED_HOST '+JSON.stringify({evidence,errors,httpErrors,pilotFrames,interactionFrames}));
  await a.close();await b.close();
 }
});
