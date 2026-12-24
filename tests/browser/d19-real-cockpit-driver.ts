/** Continue a SAME LIVE AUTHENTICATED guest already through the real D07
 * canonical+service chain. No fixture inventory, pose writes or permission
 * creation; input is ordinary trusted keyboard/mouse only. */
import {expect,type Page} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
export function observeD19Real(page:Page){
 const evidence:{[key:string]:any}={scope:'same-live-guest ordinary browser after actual D07 receipts; isolated authorized fixture only; no natural orbit claim',errors:[],badHTTP:[],sent:[],received:[],motion:[]};
 const packet=(payload:string|Buffer)=>{if(typeof payload!=='string')return;try{return JSON.parse(payload);}catch{return;}};
 page.on('websocket',ws=>{
  ws.on('framesent',frame=>{const p=packet(frame.payload);if(p?.kind?.startsWith('d19-')||p?.kind?.startsWith('space-mission-')||p?.kind==='d09-fleet-action')evidence.sent.push(p);});
  ws.on('framereceived',frame=>{const p=packet(frame.payload);if(p?.type==='world-domain-foot'||p?.kind?.startsWith('space-mission-')||p?.kind==='d09-fleet-runtime')evidence.received.push(p);});
 });
 page.on('pageerror',e=>evidence.errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.badHTTP.push({status:r.status(),url:r.url()});});
 return evidence;
}
export async function driveD19Real(page:Page,dir:string,evidence=observeD19Real(page)){
 await mkdir(dir,{recursive:true});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;const slot=s.loader.getSlot('original-weiyang-d09-expedition'),m=slot?.mounted;
  const root=(name:string)=>m?.roots.find((r:any)=>r.name===name);
  const position=(name:string)=>{const p=root(name)?.getLocalPosition();return p?{x:p.x,y:p.y,z:p.z}:null;};
  return {pose:{...s.sim.pose},active:s.input.state.active,ground:s.worldGroundReady,domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,
   gate:s.presence.d09Fleet,slot:slot?{state:slot.state,roots:m?.roots.length,blocked:slot.blocked,landingReady:s.loader.readD19LandingMount(slot.chunk.chunkId)}:null,
   launch:s.presence.spaceMissionPrelaunchView,flight:s.presence.spaceMissionView,seated:s.presence.spaceMissionSeated,seatable:s.presence.spaceMissionSeatable,departable:s.presence.spaceMissionDepartable,
   deck:position('port-dock-expedition'),gear:position('d19-expedition-stowed-gear'),leaf:position('port-expedition-cabin-17'),cockpit:position('port-expedition-cabin-12'),
   surfaces:s.support.diagnostics.analyticSurfaces,scene:s.x01Scene,sceneText:document.getElementById('scene-interact')?.textContent,blocked:s.sim.blockedCount};
 });
 const btn=page.locator('#scene-interact');
 const center=()=>{const v=page.viewportSize()!;return {x:Math.floor(v.width/2),y:Math.floor(v.height/2)};};
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:center()});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 const face=async(yaw:number)=>{
  await activate();const c=center();
  for(let i=0;i<12;i++){const p=(await read())!.pose,e=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));if(Math.abs(e)<.025)return;
   await page.mouse.move(c.x,c.y);await page.mouse.down();await page.mouse.move(c.x+Math.max(-400,Math.min(400,Math.round(-e/.002))),c.y,{steps:4});await page.mouse.up();
  }throw Error('D19 ordinary camera did not settle');
 };
 const walk=async(east:number,north:number,tolerance=.075,offer?:'open'|'close')=>{
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
   const r=(await read())!,p=r.pose,dx=east-p.east,dn=north-p.north,d=Math.hypot(dx,dn);
   if(d<=tolerance)return;
   if(offer&&r.gate?.gate?.offer===offer)return;
   await face(Math.atan2(dx,dn));await page.keyboard.down('w');
   try{
    let best=d;const stop=Date.now()+Math.max(16,Math.min(650,d*115));
    do{
     await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));
     const q=(await read())!,remaining=Math.hypot(east-q.pose.east,north-q.pose.north);
     if(remaining<=tolerance||remaining>best+.035||offer&&q.gate?.gate?.offer===offer)break;
     best=Math.min(best,remaining);
    }while(Date.now()<stop);
   }finally{await page.keyboard.up('w');}
  }throw Error('D19 ordinary walk stalled '+JSON.stringify(await read()));
 };
 const wait=async(predicate:(s:any)=>boolean,timeout=12000)=>expect.poll(async()=>predicate(await read()),{timeout}).toBe(true);
 try{
  await wait(s=>s?.ground&&s.domain==='weiyang-hub'&&s.status==='connected'&&s.pose.grounded&&Math.abs(s.pose.north-422)<.45,30000);
  evidence.start=await read();
  if(Math.abs(evidence.start.pose.east-274)>.09)await walk(274,422);
  await wait(s=>s?.gate?.ready&&s.gate.ship==='expedition'&&s.gate.landing===true&&s.slot?.state==='mounted'&&s.slot.roots===25&&s.slot.landingReady,120000);
  evidence.mounted=await read();
  await walk(274,431);await walk(275.02,432.8);await walk(275.02,434.5);await walk(274,435);
  // Real full-capsule source intersection of revised bypass and unmodified
  // original .45m hatch actuator zone; no moving the gate or enlarging range.
  await walk(274.14,434.49,.04);await face(0);
  await wait(s=>s.gate?.gate?.offer==='open');await expect(btn).toContainText('开启舱门');
  evidence.approach=await read();await page.keyboard.press('e');await wait(s=>s.gate?.gate?.phase==='open'&&s.gate.gate.step===20,18000);
  await walk(274,435);await walk(274,437.6);await face(Math.PI);
  await wait(s=>s.gate?.gate?.offer==='close');await page.keyboard.press('e');await wait(s=>s.gate?.gate?.phase==='closed'&&s.gate.gate.step===0,18000);
  evidence.closed=await read();await walk(274,448.05);await walk(274.92,448.05);await walk(274.92,448.53,.07);
  await wait(s=>s.seatable,18000);await expect(btn).toContainText('就座驾驶位');evidence.seatOffer=await read();await page.keyboard.press('e');
  await wait(s=>s.seated&&s.departable,18000);await expect(btn).toContainText('远征出发');evidence.seated=await read();
  await page.screenshot({path:join(dir,'D19-actual-seat.png')});await activate();
  await page.keyboard.press('e');await wait(s=>!!s.launch,12000);evidence.launch=await read();
  const deadline=Date.now()+75000;
  for(;;){
   const r=await read();if(!r)throw Error('D19 actual scene unavailable');
   if(r.flight&&r.flight.hostTick-r.flight.missionTick===1800&&r.scene?.lease){evidence.handoff=r;break;}
   if(r.launch)evidence.motion.push({frame:r.launch,deck:r.deck,gear:r.gear,leaf:r.leaf,cockpit:r.cockpit,roots:r.slot?.roots,surfaces:r.surfaces});
   if(Date.now()>deadline)throw Error('D19 actual timed handoff missing');
   await page.waitForTimeout(150);
  }
  const samples=evidence.motion.filter((x:any)=>x.gear&&x.deck&&x.cockpit&&x.leaf);
  expect(samples.length).toBeGreaterThan(5);expect(samples.at(-1).frame.tick).toBeGreaterThan(1740);
  const start=evidence.mounted;for(const x of samples){expect(Math.abs(x.deck.y-start.deck.y)).toBeLessThan(.05);}
  expect(samples.some((x:any)=>x.cockpit.y-start.cockpit.y>420&&x.leaf.y-start.leaf.y>420)).toBe(true);
  expect(evidence.sent.map((p:any)=>p.kind)).toEqual(expect.arrayContaining(['d19-threshold-ready','d19-landing-ready','space-mission-seat','space-mission-depart']));
  expect(evidence.errors).toEqual([]);expect(evidence.badHTTP).toEqual([]);
  await page.screenshot({path:join(dir,'D22-actual-handoff.png')});
  return evidence;
 }finally{evidence.final=await read().catch(()=>null);await writeFile(join(dir,'d19-real-driver.json'),JSON.stringify(evidence,null,2));}
}
