import {expect,test} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalPumpSockets} from '../../src/client/engine/world/original-pump-interaction';

test('a visitor operates, releases and jams the original real pump; water opens the passage from its certified work face',async({page,context})=>{
 test.setTimeout(95000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'isolated prior-admitted pump bench; no items, pump progress or reduced water preseeded',errors:[],http:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  return {p:s.presence.undergroundPump,pose:s.sim.pose,ready:s.worldGroundReady,gate:s.startupViewGate,status:s.presence.currentStatus,
   active:s.input.state.active,log:s.log,hold:document.getElementById('shaft-winch')?.textContent};
 });
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.gate==='released'&&x.pose.grounded&&x.p?.river.level==='high');},{timeout:45000}).toBe(true);
  out.before=await read();expect(out.before.p.pumpedMs).toBe(0);
  await page.locator('#app-canvas').click({position:{x:480,y:310}});
  await expect(page.locator('#shaft-winch')).toHaveText(/排水机/);
  await page.keyboard.down('e');
  try{
   await expect.poll(async()=>{const x=await read();return !!(x?.p?.own&&x.p.pumpedMs>=900&&x.p.water<1);},{timeout:13000}).toBe(true);
   out.working=await read();
   await page.screenshot({path:resolve(dir,'original-river-pump-working.png')});
  }finally{await page.keyboard.up('e');}
  await expect.poll(async()=>(await read())?.p?.own,{timeout:3500}).toBe(false);
  out.released=await read();
  const settled=out.released.p.pumpedMs;await page.waitForTimeout(1400);
  expect((await read())?.p?.pumpedMs).toBe(settled);

  // New milestone, not a substitute for the later authoritative repair loop.
  // Run a second hold from the already-proved released state until the
  // unmodified production rules open the passage and then jam the pump.
  expect(out.released.p.passageOpen).toBe(false);
  await page.keyboard.down('e');
  try{
   await expect.poll(async()=>{
    const x=await read();return x?.p?.passageOpen===true&&x.p.water<=.55;
   },{timeout:10000}).toBe(true);
   out.passage=await read();
   await expect.poll(async()=>(await read())?.p?.stage,{timeout:12000}).toBe('jammed');
   out.jammed=await read();
   expect(out.jammed.p.pumpedMs).toBe(5200);
   expect(out.jammed.p.repairedJams).toBe(0);
   expect(out.jammed.p.own).toBe(false);
   await page.screenshot({path:resolve(dir,'original-river-pump-jammed.png')});
  }finally{await page.keyboard.up('e');}

  // Reach the authored repair face on foot. The test queries already mounted
  // collision for a short route but performs no teleport or direct action.
  const cap=originalPumpSockets['open-cover'];
  const waypoints=await page.evaluate(target=>{
   const s=(window as any).__uw4Slice,start=s.sim.pose,step=.27,domainId=s.presence.currentDomain;
   type P={east:number;north:number;height:number};
   const distance=(a:P,b:Pick<P,'east'|'north'>)=>Math.hypot(a.east-b.east,a.north-b.north);
   const stepPose=(a:P,b:Pick<P,'east'|'north'>):P|undefined=>{
    // Use the same capsule sampling/slope/ledge rules as the real controller,
    // without touching its player pose or issuing any gameplay action.
    const probe=new s.sim.constructor(a,s.support);probe.setDomainId(domainId);
    for(let i=0;i<Math.ceil(distance(a,b)/.125)+5;i++){
     const p=probe.pose,d=distance(p,b);if(d<.005)return {...b,height:p.height};
     const amp=Math.sqrt(Math.min(1,d/.125));
     const q=probe.update(1/60,{right:(b.east-p.east)/d*amp,forward:(b.north-p.north)/d*amp,
      lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     if(!q.grounded||probe.blockedCount)return;
    }
   };
   const seen=new Set(['0:0']),queue=[{a:0,b:0,p:start as P,route:[] as P[]}];
   for(let k=0;k<queue.length&&k<1600;k++){
    const item=queue[k]!;
    if(distance(item.p,target)<.65&&Math.abs(item.p.height-target.height)<.43){
     const full=[start,...item.route],cut:P[]=[];
     for(let i=0;i<full.length-1;){
      let j=full.length-1;while(j>i+1&&!stepPose(full[i]!,full[j]!))j--;
      cut.push(full[j]!);i=j;
     }
     return cut;
    }
    for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]] as const){
     const u=item.a+a,v=item.b+b,p={east:start.east+u*step,north:start.north+v*step},key=u+':'+v;
     if(seen.has(key)||Math.abs(u)>21||Math.abs(v)>21)continue;
     const next=stepPose(item.p,p);if(!next)continue;
     seen.add(key);queue.push({a:u,b:v,p:next,route:[...item.route,next]});
    }
   }
   return [];
  },cap.foot);
  out.capRoute=waypoints;expect(waypoints.length,'authored repair walkway').toBeGreaterThan(0);
  const viewport=page.viewportSize()!;
  const cx=Math.floor(viewport.width/2),cy=Math.floor(viewport.height/2);
  async function face(yaw:number){
   for(let i=0;i<9;i++){
    const pose=(await read())!.pose,err=Math.atan2(Math.sin(yaw-pose.yaw),Math.cos(yaw-pose.yaw));
    if(Math.abs(err)<.025)return;
    await page.mouse.move(cx,cy);await page.mouse.down();
    await page.mouse.move(cx+Math.max(-350,Math.min(350,Math.round(-err/.002))),cy,{steps:4});await page.mouse.up();
   }
   throw Error('ordinary repair look failed');
  }
  out.capWalk=[];
  for(const goal of waypoints){
   const end=Date.now()+10000;
   for(;;){
    const pose=(await read())!.pose,e=goal.east-pose.east,n=goal.north-pose.north,d=Math.hypot(e,n);
    if(d<.12){out.capWalk.push(pose);break;}
    if(Date.now()>end)throw Error('repair walk blocked: '+JSON.stringify({goal,pose}));
    await face(Math.atan2(e,n));await page.keyboard.down('w');
    try{
     // Stop on observed movement rather than crossing a narrow corner in
     // one coarse key pulse; do not make a low-FPS frame a fake obstruction.
     let best=d;const until=Date.now()+140;
     do{
      await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
      const p=(await read())!.pose,left=Math.hypot(goal.east-p.east,goal.north-p.north);
      if(left<.12||left>best+.04)break;
      best=Math.min(best,left);
     }while(Date.now()<until);
    }finally{await page.keyboard.up('w');}
   }
  }
  const pose=(await read())!.pose;
  await face(Math.atan2(cap.aim.east-pose.east,cap.aim.north-pose.north));
  await expect(page.locator('#scene-interact')).toHaveText(/拆开维护盖/,{timeout:4500});
  await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.p?.stage,{timeout:5000}).toBe('cover-open');
  out.cover=await read();
  expect(out.cover.p.heldPickaxe).toBe(false);
  expect(out.cover.p.repairHits).toBe(0); // no grants or testing shortcuts
  await page.screenshot({path:resolve(dir,'original-river-pump-cover-open.png')});
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=await read().catch(()=>null);await writeFile(resolve(dir,'original-river-pump.json'),JSON.stringify(out,null,2));}
});
