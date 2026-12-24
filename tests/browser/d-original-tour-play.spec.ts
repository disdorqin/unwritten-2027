/** Ordinary fresh guest, original platform stairs, real wall clock and keyboard.
 * No injected foot, server grants, artificial timetable or direct action call. */
import {test,expect} from '@playwright/test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalTourClockSource} from '../../src/shared/world-v4/original-tour-package';
import {POLL_URL} from '../../tools/voxel-tavern/town-blockout/town-presence-poll';
import {readCandidateFoot} from '../../src/presence/candidate-motion-wire';
// Only an ordinary route guide, never an interactive platform or landing.
function crossedGuide(a:{east:number;north:number},b:{east:number;north:number},e:number,n:number,r:number){
 const dx=b.east-a.east,dy=b.north-a.north,len=dx*dx+dy*dy;
 if(!Number.isFinite(len)||len<=1e-9||len>.81*.81)return false;
 const t=((e-a.east)*dx+(n-a.north)*dy)/len;
 return t>0&&t<1&&Math.hypot(a.east+t*dx-e,a.north+t*dy-n)<r;
}
// Count engine updates, not Playwright polls. A hard real deadline still detects a frozen renderer.
function classifyStationProgress(stall:{frames:number;since:number},before:number,after:number,moved:number,now:number){
 if(!Number.isFinite(before)||!Number.isFinite(after)||after<before)throw Error('invalid engine frame counter');
 if(moved>=.005)return {frames:0,since:0};
 if(after===before)return stall;
 return {frames:stall.frames+after-before,since:stall.since||now};
}
test('natural original train timetable accepts protected board, ride and exit',async({page,context})=>{
 test.setTimeout(1100000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!),source=originalTourClockSource(await readFile('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'));
 await mkdir(out,{recursive:true});const evidence:any={legs:[],errors:[],http:[],actions:[],runtime:[],authority:[],acceptedFeet:[]};
 const save=()=>writeFile(resolve(out,'d-original-tour-play.json'),JSON.stringify(evidence,null,2));
 const returnCookie=process.env.UW4_RAIL_RETURN_COOKIE;
 if(returnCookie){
  const url=new URL(process.env.JA02_BASE_URL!);
  expect(url.hostname).toBe('127.0.0.1');expect(returnCookie).toMatch(/^unwritten_(?:v4_preview_)?guest_v1=/);
  const [name,value]=returnCookie.split('=');await context.addCookies([{name:name!,value:value!,domain:url.hostname,path:'/',httpOnly:true,secure:true,sameSite:'Strict'}]);
  evidence.scope='single isolated guest from previously accepted Memorial landing; natural wall time, no train/inventory seeded';
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  const mode=await page.request.get('/vertical-slice/original-tour-mode.json');
  expect(mode.ok()).toBe(true);expect(await mode.json()).toEqual({enabled:true});
 }
 const connected=(s:string|undefined)=>s==='connected'||s==='polling';
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url())});
 const action=(payload:string,transport:'ws'|'poll')=>{
  if(!payload.includes('"tour-rail-action"'))return;
  try{const m=JSON.parse(payload);if(m.kind==='tour-rail-action'&&['board','exit'].includes(m.action))
   evidence.actions.push({action:m.action,transport});
  }catch{/* unrelated request data is never included */}
 };
 page.on('request',request=>{
  if(request.method()!=='POST'||new URL(request.url()).pathname!==POLL_URL)return;
  try{for(const frame of request.postDataJSON()?.events??[])if(frame.t==='text'&&typeof frame.d==='string')action(frame.d,'poll');}catch{/* transport will report genuine errors */}
 });
 page.on('websocket',ws=>{
  ws.on('framesent',f=>{if(typeof f.payload==='string')action(f.payload,'ws');});
  ws.on('framereceived',f=>{if(typeof f.payload!=='string'){const p=readCandidateFoot(f.payload);if(p)evidence.acceptedFeet.push({revision:p.revision,seq:p.record.seq,east:p.record.east/100,north:p.record.north/100,height:p.record.height/100});return;}try{const m=JSON.parse(f.payload);if(m.type==='tour-rail-runtime')evidence.runtime.push(m);if(['tour-rail-result','tour-rail-dock','world-domain-motion-status','world-domain-foot','world-domain-motion-correction'].includes(m.type))evidence.authority.push(m);}catch{}});
 });
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s?.presence)return null;const p=s.sim.pose,d=s.presence.currentDomain;
  const view=s.presence.originalTourPassengerView,eye=s.camera.getPosition(),f=s.camera.forward;
  const coach=s.loader.getSlot('uw.f1.original-tour.track')?.mounted?.roots
    .find((n:any)=>n.name==='uw.town.town-rail.town-tour-railway.01.i01')?.findByName('tour-train-under-seat')?.parent;
  const placed=coach?.getPosition();
  return {frame:s.host.app.frame,drawnEye:s.originalTourDrawnEye??null,coachPivot:placed?{east:placed.x,north:-placed.z,height:placed.y}:null,pose:p,domain:d,revision:s.presence.domainRevisionValue,status:s.presence.currentStatus,guestMode:s.presence.guestMode,
    restored:s.presence.restoredWorldFoot,locked:s.presence.legacyTransportLocked,offer:s.presence.tourOffer??null,seat:s.presence.occupiedTourSeat??null,
    stoppedAt:s.presence.tourDockOffer?.station?.id??null,rideId:view?.rideId??null,coach:coach?.enabled===true,
    camera:{east:eye.x,north:-eye.z,height:eye.y,yaw:Math.atan2(f.x,-f.z)},release:s.startupViewGate,
    clock:s.presence.cableServerNow(),blocked:s.sim.blockedCount,ready:!!s.support.query({east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24,domainId:d})&&s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),cover:!document.getElementById('loading-cover')!.hidden,log:s.log};
 });
 const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 async function face(yaw:number){
  for(let i=0;i<10;i++){
   const p=(await read())!.pose,d=angle(yaw-p.yaw);if(Math.abs(d)<.012)return;
   const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
   await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(65);
  }
 }
 async function walk(east:number,north:number,guide=false,tolerance=.20){
  const deadline=Date.now()+95000;let stall={frames:0,since:0};
  while(Date.now()<deadline){
   const p=(await read())!.pose,d=Math.hypot(east-p.east,north-p.north);if(d<tolerance)return;
   await face(Math.atan2(east-p.east,north-p.north));
   // Drive from observed player motion, not nominal 60fps. One skipped paint
   // is not a wall. Stop on target, overshoot, or repeated real blocked frames.
   const before=(await read())!,end=Date.now()+2800;let best=d,after=before,crossed=false;
   await page.keyboard.down('w');
   try{do {
    await page.waitForTimeout(Math.max(12,Math.min(80,best*30)));
    const prev=after;after=(await read())!;
    crossed=guide&&prev.pose.grounded&&after.pose.grounded&&prev.ready&&after.ready&&prev.domain===after.domain&&prev.revision===after.revision&&before.blocked===after.blocked&&after.frame>prev.frame&&Math.abs(after.pose.height-prev.pose.height)<=.43&&crossedGuide(prev.pose,after.pose,east,north,tolerance);
    if(crossed)break;
    const left=Math.hypot(east-after.pose.east,north-after.pose.north);
    if(left<tolerance||left>best+.08)break;best=Math.min(best,left);
   }while(Date.now()<end);}finally{await page.keyboard.up('w');}
   evidence.legs.push({target:[east,north],at:after.pose,blocked:after.blocked});
   if(crossed)return;
   const moved=Math.hypot(after.pose.east-p.east,after.pose.north-p.north);
   stall=classifyStationProgress(stall,before.frame,after.frame,moved,Date.now());
   if(stall.frames>=12&&Date.now()-stall.since>=4500)throw Error('ordinary approach stuck after rendered frames '+JSON.stringify({at:after.pose,frames:stall.frames,blocked:after.blocked}));
  }throw Error('ordinary station approach exhausted');
 }
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.goto(returnCookie?'/?backend=webgl2&prewarm=covered&name=F7-Original-Rail-Guest':'/?name=F7-Original-Rail-Guest',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.pose.grounded&&!p.cover&&p.status==='connected'&&p.guestMode==='persistent');},{timeout:50000}).toBe(true);
  evidence.start=await read();
  if(returnCookie){
   expect(evidence.start.restored).toMatchObject({east:338.25,north:242.5,height:25.76});
   expect(evidence.start.rideId).toBeNull();expect(evidence.start.locked).toBe(false);
   const guest=async()=>(await context.cookies()).find(c=>c.name===(process.env.UW4_PREVIEW_GUEST_COOKIE==='on'?'unwritten_v4_preview_guest_v1':'unwritten_guest_v1'))?.value;
   const identity=await guest();expect(!!identity).toBe(true);
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   const cycle=source.clockAt(Date.now()).cycleSeconds,button=page.locator('#scene-interact');
   const checkpoint=async(stage:string)=>{
    evidence.returnStage=stage;await save();
    console.log('ORIGINAL_RAIL_RETURN_STAGE '+JSON.stringify({stage,actions:evidence.actions,errors:evidence.errors.length,http:evidence.http.length}));
   };
   await checkpoint('authentic memorial foot, awaiting natural train');
   await expect.poll(async()=>{const p=await read();return p?.offer==='board'&&source.clockAt(p.clock).currentStop?.id==='memorial';},
    {timeout:(cycle+18)*1000,intervals:[130,220,330]}).toBe(true);
   await expect(button).toContainText('E · 乘巡游列车');
   await page.keyboard.press('e');
   await expect.poll(async()=>{const p=await read();return !!(p?.seat&&p.rideId&&p.locked);},{timeout:8000}).toBe(true);
   evidence.board=await read();
   expect(evidence.authority.some((m:any)=>m.type==='tour-rail-result'&&m.action==='board'&&m.accepted===true)).toBe(true);
   const first=evidence.board.seat,ticket=evidence.board.rideId;
   await expect.poll(async()=>{const p=await read();return !!(p?.seat&&p.coach&&Math.hypot(p.seat.east-first.east,p.seat.north-first.north)>8);},{timeout:35000}).toBe(true);
   await checkpoint('ordinary accepted board and moving original coach');
   // The socket can advance while no frame is drawn. Compare the camera
   // to the actual placed coach, never to an asynchronously newer packet.
   const correctEye=async()=>{const p=await read();return !!(p?.seat&&p.coach&&p.coachPivot&&p.drawnEye&&p.release==='released'&&!p.cover&&
    Math.hypot(p.camera.east-p.coachPivot.east,p.camera.north-p.coachPivot.north,p.camera.height-p.coachPivot.height-2.46)<.02);};
   await expect.poll(correctEye,{timeout:8500}).toBe(true);
   const walkingFoot=(await read())!.pose;
   await page.screenshot({path:resolve(out,'original-rail-return-interior.png')});
   async function drag(a:number,b:number){
    await page.mouse.move(a,400);await page.mouse.down();
    try{await page.mouse.move(b,400,{steps:5});}finally{await page.mouse.up();}
   }
   const offset=async()=>{const p=await read();return p&&p.rideId===ticket&&p.drawnEye?angle(p.camera.yaw-p.drawnEye.yaw):NaN;};
   await drag(640,800);
   await expect.poll(offset,{timeout:6500}).toBeLessThan(-.16);
   evidence.lookRight=await read();
   await page.screenshot({path:resolve(out,'original-rail-return-look-right.png')});
   await drag(800,465);
   await expect.poll(offset,{timeout:6500}).toBeGreaterThan(.16);
   evidence.lookLeft=await read();
   await page.screenshot({path:resolve(out,'original-rail-return-look-left.png')});
   expect(evidence.lookLeft.pose).toMatchObject({east:walkingFoot.east,north:walkingFoot.north,height:walkingFoot.height});
   expect(evidence.lookLeft.rideId).toBe(ticket);
   await checkpoint('real left/right drag, car eye and walk foot verified');
   // Same browser, same cookie and real running ticket. No synthetic scene or clock.
   await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>await correctEye()&&(await read())?.rideId===ticket,{timeout:65000}).toBe(true);
   evidence.sameGuestAboard=(await guest())===identity;expect(evidence.sameGuestAboard).toBe(true);
   evidence.aboardRestored=await read();
   await page.screenshot({path:resolve(out,'original-rail-return-aboard-restored.png')});
   await checkpoint('same accepted ticket after covered reload');
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   await expect.poll(async()=>{const p=await read();return !!(p?.seat&&p.rideId===ticket&&p.offer==='exit'&&p.stoppedAt==='plaza'&&Math.hypot(p.seat.east-271.5,p.seat.north-180)<8);},
    {timeout:(cycle+18)*1000,intervals:[130,220,330]}).toBe(true);
   await expect(button).toContainText('广场站');
   await page.keyboard.press('e');
   await expect.poll(async()=>{const p=await read();return !!(p&&connected(p.status)&&p.ready&&!p.locked&&p.pose.grounded&&
    Math.hypot(p.pose.east-271.5,p.pose.north-180)<4&&Math.abs(p.pose.height-15.91)<.06);},{timeout:18000}).toBe(true);
   evidence.returned=await read();
   expect(evidence.authority.some((m:any)=>m.type==='tour-rail-result'&&m.action==='exit'&&m.accepted===true)).toBe(true);
   expect(evidence.actions.map((a:any)=>a.action)).toEqual(['board','exit']);
   await page.screenshot({path:resolve(out,'original-rail-plaza-returned.png')});
   await checkpoint('ordinary server accepted plaza landing');
   const landed=evidence.returned.pose;
   await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>{const p=await read();return !!(p?.ready&&!p.cover&&!p.locked&&!p.rideId&&connected(p.status)&&p.pose.grounded&&p.restored&&
    Math.hypot(p.restored.east-landed.east,p.restored.north-landed.north)<.15&&Math.abs(p.restored.height-15.91)<.06);},{timeout:60000}).toBe(true);
   evidence.returnedRestored=await read();evidence.sameGuestAfterReturn=(await guest())===identity;expect(evidence.sameGuestAfterReturn).toBe(true);
   await page.screenshot({path:resolve(out,'original-rail-plaza-same-guest-restored.png')});
   expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
   await checkpoint('same isolated guest accepted plaza restore');
   return;
  }
  expect(evidence.start.restored).toMatchObject({east:223,north:180,height:12});expect(evidence.start.revision).toBe(0);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  // Search actual mounted S, not authored target guesses. Fine sampling
  // respects individual platform treads and capsule clearance.
  const plan=await page.evaluate(()=>{
   const s=(window as any).__uw4Slice,start=s.sim.pose,goal={east:271.5,north:180,height:15.91};
   type P={east:number;north:number;height:number};const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
   function seg(a:P,b:P):P|undefined{
    // Use the engine's exact walk rules for pathfinding only. Real movement
    // below still comes exclusively from trusted keys and original Presence.
    const probe=new s.sim.constructor(a,s.support);probe.setDomainId('town');
    for(let i=0;i<Math.ceil(dist(a,b)/.125)+5;i++){
     const p: P=probe.pose,remaining=dist(p,b);
     if(remaining<.001)return {...b,height:p.height};
     const amp=Math.sqrt(Math.min(1,remaining/.125));
     const q=probe.update(1/60,{forward:(b.north-p.north)/remaining*amp,right:(b.east-p.east)/remaining*amp,
      lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     if(!q.grounded||probe.blockedCount)return;
    }
   }
   const step=.75,origin={...start},key=(i:number,j:number,h:number)=>i+','+j+','+Math.round(h*2);
   const initial={i:0,j:0,p:origin as P,g:0,f:dist(origin,goal),prev:null as string|null};
   const id=key(0,0,origin.height),nodes=new Map([[id,initial]]),open=new Set([id]),closed=new Set<string>();
   let finish:P|undefined,end:string|undefined;
   while(open.size&&closed.size<10000){
    let best='',cost=Infinity;for(const k of open){const v=nodes.get(k)!;if(v.f<cost){cost=v.f;best=k;}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(cur.p,goal)<6){const p=seg(cur.p,goal);if(p&&Math.abs(p.height-goal.height)<.06){finish=p;end=best;break;}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,east=origin.east+i*step,north=origin.north+j*step;
     if(east<208||east>285||north<155||north>205)continue;
     const p=seg(cur.p,{east,north,height:cur.p.height});if(!p)continue;
     const k=key(i,j,p.height),g=cur.g+step*Math.hypot(di,dj);
     if(closed.has(k)||g>=(nodes.get(k)?.g??Infinity))continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.1+Math.abs(p.height-goal.height),prev:best});open.add(k);
    }
   }
   if(!end||!finish){
    const stairs=Array.from({length:42},(_,i)=>{
      const east=262+i*.25,north=172.25,h=10.0985+Math.max(0,east-262.5)*.755;
      const q={east,north,domainId:'town',heightH:h+.43,maxDrop:.89};
      const hit=s.support.query(q),body={east,north,domainId:'town',standH:hit?.topH??h,radius:.27,supportHeight:hit?.topH};
      return {east,hit,blocked:s.support.bodyBlockingColliders(body).map((c:any)=>({id:c.id,top:c.topH,bottom:c.bottomH})).slice(0,5),gate:s.support.bodyBlockingTraversalGates(body).map((c:any)=>c.id)};
    });
    return {expanded:closed.size,route:[],goal,stairs,closest:[...nodes.values()].sort((a,b)=>dist(a.p,goal)-dist(b.p,goal)).slice(0,8).map(x=>x.p)};
   }
   const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),route:P[]=[full[0]!];let i=0;
   while(i<full.length-1){const stair=full[i]!.east>259&&full[i]!.east<272&&full[i]!.north<177;
    let j=Math.min(full.length-1,i+(stair?1:6));while(j>i+1){const p=seg(full[i]!,full[j]!);if(p&&Math.abs(p.height-full[j]!.height)<.05)break;j--;}route.push(full[j]!);i=j;}
   return {expanded:closed.size,route,goal};
  });
  evidence.plan=plan;await save();expect(plan.route.length,'native station support route').toBeGreaterThan(1);
  for(const [i,p] of plan.route.slice(1).entries()){
   const stair=p.east>259&&p.east<272&&p.north<177;
   await walk(p.east,p.north,!stair&&i<plan.route.length-2,stair?.105:.20);
  }
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.pose.grounded&&Math.hypot(p.pose.east-271.5,p.pose.north-180)<.5&&Math.abs(p.pose.height-15.91)<.06);},{timeout:5000}).toBe(true);
  evidence.atStation=await read();await save();
  await expect.poll(()=>evidence.acceptedFeet.some((p:any)=>p.revision===0&&Math.hypot(p.east-evidence.atStation.pose.east,p.north-evidence.atStation.pose.north)<.28&&Math.abs(p.height-15.91)<.06),{timeout:5000}).toBe(true);
  evidence.acceptedStation=evidence.acceptedFeet.filter((p:any)=>Math.hypot(p.east-271.5,p.north-180)<.5&&Math.abs(p.height-15.91)<.06).at(-1);
  await save();
  if(process.env.UW4_RAIL_APPROACH_ONLY==='1'){
    await page.reload({waitUntil:'domcontentloaded'});
    await expect.poll(async()=>{const p=await read();return !!(p?.ready&&!p.cover&&p.status==='connected'&&p.restored&&Math.hypot(p.restored.east-271.5,p.restored.north-180)<.5&&Math.abs(p.restored.height-15.91)<.06);},{timeout:50000}).toBe(true);
    evidence.restoredStation=await read();expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);return;
  }
  const next=source.clockAt(Date.now()).timetable('plaza');evidence.waitSeconds=next.seconds;
  // Keep natural wall time. Do not alter the shared timetable to hide a failure.
  await expect.poll(async()=>(await read())?.offer,{timeout:(source.clockAt(Date.now()).cycleSeconds+15)*1000,intervals:[150,250,500]}).toBe('board');
  await page.keyboard.press('e');
  await expect.poll(async()=>!!(await read())?.seat,{timeout:6000}).toBe(true);evidence.board=await read();await save();
  const startSeat=evidence.board.seat;
  await expect.poll(async()=>{const p=await read();return !!(p?.locked&&p.seat&&Math.hypot(p.seat.east-startSeat.east,p.seat.north-startSeat.north)>8);},{timeout:30000}).toBe(true);
  evidence.moving=await read();await page.keyboard.press('e');await page.waitForTimeout(300);expect((await read())?.locked).toBe(true);expect((await read())?.seat).toBeTruthy();evidence.movingExitDenied=await read();await save();
  await expect.poll(async()=>(await read())?.offer,{timeout:35000,intervals:[150,250]}).toBe('exit');
  await page.keyboard.press('e');
  await expect.poll(async()=>{const p=await read();return !!(p&&connected(p.status)&&!p.locked&&p.ready&&p.pose.grounded&&Math.hypot(p.pose.east-336,p.pose.north-242.5)<3&&Math.abs(p.pose.height-25.76)<.06);},{timeout:15000}).toBe(true);
  evidence.landed=await read();expect(evidence.actions.map((x:any)=>x.action)).toEqual(['board','exit']);
  const guest=async()=>(await context.cookies()).find(c=>c.name===(process.env.UW4_PREVIEW_GUEST_COOKIE==='on'?'unwritten_v4_preview_guest_v1':'unwritten_guest_v1'))?.value;
  const landed=evidence.landed,identity=await guest();expect(!!identity).toBe(true);
  await page.screenshot({path:resolve(out,'original-rail-mountain-arrival.png')});
  await page.reload({waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&!p.cover&&connected(p.status)&&p.restored&&Math.hypot(p.restored.east-landed.pose.east,p.restored.north-landed.pose.north)<.35&&Math.abs(p.restored.height-25.76)<.06);},{timeout:50000}).toBe(true);
  evidence.reconnected=await read();evidence.sameGuestAfterReload=(await guest())===identity;expect(evidence.sameGuestAfterReload).toBe(true);await save();
  // A page reload deliberately releases native input. The actual guest
  // takes it back through the canvas before issuing the return action.
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  const cycle=source.clockAt(Date.now()).cycleSeconds;
  await expect.poll(async()=>(await read())?.offer,{timeout:(cycle+15)*1000,intervals:[150,300]}).toBe('board');
  await page.keyboard.press('e');await expect.poll(async()=>!!(await read())?.seat,{timeout:8000}).toBe(true);
  evidence.returnBoarded=await read();await save();
  const seat=evidence.returnBoarded.seat;
  await expect.poll(async()=>{const p=await read();return !!(p?.locked&&p.seat&&Math.hypot(p.seat.east-seat.east,p.seat.north-seat.north)>8);},{timeout:35000}).toBe(true);
  evidence.returnMoving=await read();
  await expect.poll(async()=>{const p=await read();return !!(p?.seat&&p.offer==='exit'&&Math.hypot(p.seat.east-271.5,p.seat.north-180)<8);},{timeout:(cycle+15)*1000,intervals:[150,300]}).toBe(true);
  await page.keyboard.press('e');
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&!p.locked&&p.pose.grounded&&Math.hypot(p.pose.east-271.5,p.pose.north-180)<4&&Math.abs(p.pose.height-15.91)<.06);},{timeout:15000}).toBe(true);
  evidence.returned=await read();evidence.sameGuestAfterReturn=(await guest())===identity;
  expect(evidence.sameGuestAfterReturn).toBe(true);expect(evidence.actions.map((x:any)=>x.action)).toEqual(['board','exit','board','exit']);
  await page.screenshot({path:resolve(out,'original-rail-plaza-returned.png')});
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await page.keyboard.up('w').catch(()=>{});evidence.final=await read().catch(()=>null);evidence.resources=await page.evaluate(()=>performance.getEntriesByType("resource").map(e=>({path:new URL(e.name).pathname,duration:e.duration}))).catch(()=>null);evidence.stageHistory=await page.evaluate(()=>(window as any).__uw4Slice?.containers?.assetStageHistory??null).catch(()=>null);await save();console.log('F7_ORIGINAL_TOUR_PLAY '+JSON.stringify({start:evidence.start,plan:evidence.plan,atStation:evidence.atStation,waitSeconds:evidence.waitSeconds,board:evidence.board,moving:evidence.moving,landed:evidence.landed,final:evidence.final,errors:evidence.errors,http:evidence.http,legs:evidence.legs.slice(-8)}));}
});
