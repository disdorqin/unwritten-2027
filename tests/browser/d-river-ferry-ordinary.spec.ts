import {readCandidateFoot} from '../../src/presence/candidate-motion-wire';
import {secondMinePresenceOrigin} from '../../src/shared/underground-second-mine-presence-domain';
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {secondMineRegisteredFeet,secondMineToLocal,secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import {originalFerryChunk} from '../../src/client/engine/world/original-ferry-interaction';

test('an isolated ordinary visitor takes the original ferry to both piers',async({page,context})=>{
 const walkFromShaft=process.env.UW4_FERRY_WALK_FROM_SHAFT==='1';
 test.setTimeout(walkFromShaft?360000:120000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const poll=process.env.UW4_FERRY_TEST_POLL==='1';
 if(poll)await page.routeWebSocket(/\/presence$/,ws=>ws.close());
 const out:any={scope:'isolated near-bank checkpoint with prior shaft admission; no inventory or boat state preloaded; not a natural descent proof',events:[],errors:[],http:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(chunk=>{
  const s=(window as any).__uw4Slice;
  if(!s)return null;
  return {ferry:s.presence.undergroundFerry,pump:s.presence.undergroundPump,owner:s.loader.getSlot(chunk)?.state,
   art:s.loader.getSlot(chunk)?.mounted?.roots.map((e:any)=>({enabled:e.enabled,draws:e.findComponents('render').length,lights:e.findComponents('light').map((l:any)=>({name:l.entity.name,enabled:l.enabled,range:l.range,intensity:l.intensity}))})),
   pose:s.sim.pose,rev:s.presence.domainRevisionValue,domain:s.presence.currentDomain,
   covered:!document.getElementById('loading-cover')?.hidden,ready:s.worldGroundReady,
   locked:s.presence.legacyTransportLocked,arrival:s.presence.protectedArrival?.receipt,
   log:s.log,status:s.presence.currentStatus,transport:s.presence.transportKind};
 },originalFerryChunk);
 out.wire=[];
 const appliedFeet:any[]=[];
 page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
  if(typeof payload!=='string'){
   const a=readCandidateFoot(new Uint8Array(payload));if(!a)return;
   appliedFeet.push({east:secondMinePresenceOrigin.east+a.record.east/100,north:secondMinePresenceOrigin.north+a.record.north/100,height:secondMinePresenceOrigin.height+a.record.height/100});
   if(appliedFeet.length>12)appliedFeet.shift();return;
  }
  if(!payload.includes('world-domain-foot'))return;
  try{const m=JSON.parse(payload);if(m.type==='world-domain-foot'&&m.domain==='underground/mine-2'&&m.foot){
   appliedFeet.push(m.foot);if(appliedFeet.length>12)appliedFeet.shift();
  }}catch{/* unrelated frames */}
 }));
 const towardPier=async()=>{
  const target=secondMineToWorld({east:0,north:125.25,height:0});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&!x.covered&&x.domain==='underground/mine-2'&&x.pose.grounded&&x.status==='connected');},{timeout:45000}).toBe(true);
  out.shaftStart=await read();
  expect(secondMineToLocal(out.shaftStart.pose).north).toBeCloseTo(2,1);
  await page.setViewportSize({width:1280,height:800});
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  const face=async(yaw:number)=>{
   for(let i=0;i<10;i++){
    const p=(await read())!.pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));
    if(Math.abs(d)<.004)return;
    await page.mouse.move(640,400);await page.mouse.down();
    await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();
   }
   throw Error('lower gallery native look did not settle');
  };
  out.gallery=[];
  for(const k of [15,27,52,76,96,111,125.0]){
   const p=(await read())!.pose;
   await face(Math.atan2(target.east-p.east,target.north-p.north));
   await page.keyboard.down('w');
   try{await expect.poll(async()=>{const q=(await read())?.pose;return q?secondMineToLocal(q).north:-Infinity;},{timeout:48000,intervals:[80]}).toBeGreaterThanOrEqual(k);}
   catch(err){
    out.galleryFailure=await page.evaluate(()=>{
     const s=(window as any).__uw4Slice,p=s.sim.pose;
     const domainId=s.presence.currentDomain;
     const forward={east:p.east+Math.sin(p.yaw)*.15,north:p.north+Math.cos(p.yaw)*.15,height:p.height};
     const sim=new s.sim.constructor(p,s.support);sim.setDomainId(domainId);
     const probe=sim.update(1/60,{forward:1,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     return {p,groundTrace:s.groundTrace?.slice(-5),footTrace:s.motionTrace?.slice(-8),owner:s.support.getScope?.(p),report:s.loader.report().chunks.filter((x:any)=>x.domainId===domainId),
      blocked:s.sim.blockedCount,probe,probeBlocked:sim.blockedCount,forward,forwardSupport:s.support.query({domainId,...forward,heightH:p.height+.05,maxDrop:.15}),
      input:s.input.state,gate:s.startupViewGate,pending:s.domainWorksets.pending,recovering:s.presence.legacyTransportLocked};
    });
    out.galleryFailure.lastAccepted=appliedFeet.at(-1);
    await page.screenshot({path:resolve(dir,'second-shaft-walk-blocker.png')});
    throw err;
   }finally{await page.keyboard.up('w');}
   const x=(await read())!;out.gallery.push({north:k,foot:x.pose,server:appliedFeet.at(-1)});
   expect(x.pose.grounded).toBe(true);
  }
  await expect.poll(()=>appliedFeet.some(p=>Math.hypot(p.east-secondMineRegisteredFeet.nearPier.east,p.north-secondMineRegisteredFeet.nearPier.north,p.height-secondMineRegisteredFeet.nearPier.height)<1.30),{timeout:7000}).toBe(true);
  out.lastGalleryAuthority=appliedFeet.at(-1);
  await page.screenshot({path:resolve(dir,'second-shaft-walk-to-pier.png')});
 };
 page.on('websocket',socket=>{
  socket.on('framesent',({payload})=>{if(typeof payload==='string'&&payload.includes('"action":"ferry"')){try{const raw=JSON.parse(payload);const m=raw.intent??raw.value??raw.request??raw;out.wire.push({kind:raw.kind,action:m.action,operation:m.operation});}catch{}}});
 });
 const interaction=page.locator('#scene-interact');
 const click=async(label:RegExp)=>{
  await expect(interaction).toContainText(label,{timeout:16000});
  if(poll)await page.waitForFunction(()=>!(window as any).__uw4Slice?.presence.poll?.inFlight);
  await interaction.click();out.events.push({label:label.source,...await read()});
 };
 const round=async(to:'far'|'near',nextRevision:number)=>{
  await click(/登上暗河渡船/);
  await expect.poll(async()=>!!(await read())?.ferry?.owned,{timeout:15000}).toBe(true);
  await click(/准备撑篙/);await click(/撑篙启航/);
  await expect.poll(async()=>(await read())?.ferry?.state,{timeout:8000}).toBe('traveling-to-'+to);
  if(to==='far')await page.screenshot({path:resolve(dir,'original-dark-river-ferry.png')});
  await click(/准备靠岸/);
  await expect.poll(async()=>(await read())?.arrival?.kind,{timeout:12000}).toBe('ferry');
  await click(/确认受理抵达/);
  await expect.poll(async()=>{const x=await read();return !!(x&&x.rev===nextRevision&&x.ready&&!x.locked&&x.pose.grounded);},{timeout:18000}).toBe(true);
  const state=(await read())!;out[to]=state;
  expect(state.domain).toBe('underground/mine-2');
  expect(secondMineToLocal(state.pose).north).toBeCloseTo(to==='far'?148:126,1);
 };
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  if(walkFromShaft){expect(poll).toBe(false);out.scope='isolated admitted lower-shaft checkpoint, then ordinary walking and ferry';await towardPier();}
  await expect.poll(async()=>{const x=await read();return !!(x&&x.ready&&x.owner==='mounted'&&!x.covered&&x.status===(poll?'polling':'connected'));},{timeout:45000}).toBe(true);
  out.start=await read();expect(out.start.transport).toBe(poll?'poll':'ws');expect(out.start.ferry.state).toBe('near-docked');expect(out.start.art[0].draws).toBeGreaterThan(0);
  expect(out.start.art[0].lights).toEqual([expect.objectContaining({name:'single-pole-ferry/only-real-light',enabled:true,range:9})]);
  await round('far',2);await round('near',3);
  if(!poll)expect(out.wire.map((m:{operation:string})=>m.operation)).toEqual(['board','pole','travel','disembark','board','pole','travel','disembark']);
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{
  out.final=await read().catch(()=>null);
  await writeFile(resolve(dir,'original-dark-river-ferry.json'),JSON.stringify(out,null,2));
  console.log('RIVER_FERRY '+JSON.stringify({stage:out.final?.ferry,log:out.final?.log,events:out.events.length,errors:out.errors,http:out.http}));
 }
});
