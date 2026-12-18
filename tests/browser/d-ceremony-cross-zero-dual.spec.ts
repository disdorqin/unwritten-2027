import {expect,test,type Page} from '@playwright/test';
import {BLEND_ADDITIVE} from 'playcanvas';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('independent ordinary WS and POLL guests see the complete authored show at the server boundary',async({browser})=>{
 test.setTimeout(185000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const contexts=await Promise.all([
  browser.newContext({viewport:{width:1280,height:800},timezoneId:'Asia/Shanghai'}),
  browser.newContext({viewport:{width:1280,height:800},timezoneId:'America/Los_Angeles'}),
 ]);
 const pages=await Promise.all(contexts.map(c=>c.newPage()));
 const log:any={scope:'real formal loopback host, two real guests and private advancing server test clock; no production override',clients:[],errors:[],consoleErrors:[],http404:[]};
 const read=(page:Page)=>page.evaluate(()=>{
  const w=window as any,s=w.__uw4Slice,clock=s?.presence.townEnvironment;
  const root=document.querySelector('[data-luna-ceremony]'),count=root?.querySelector('[data-luna-cue=countdown]'),banner=root?.querySelector('[data-luna-cue=new-year]');
  return {time:clock?.epochMs,id:s?.presence.id,transport:s?.presence.transportKind,release:s?.startupViewGate,domain:s?.presence.currentDomain,
   vis:document.visibilityState,count:count?.textContent,banner:banner?.textContent,bannerWidth:banner?.getBoundingClientRect().width,shown:banner instanceof HTMLElement&&!banner.hidden&&!!banner.textContent?.trim(),
   traces:w.__ceremonyObserved??[],bursts:w.__ceremonyBursts??{},audio:w.__ceremonyAudio??[],spriteProbe:w.__ceremonySpriteProbe};
 });
 try{
  for(const p of pages){
   p.on('pageerror',e=>log.errors.push(String(e)));
   p.on('console',m=>{if(m.type()==='error')log.consoleErrors.push({text:m.text(),location:m.location()});});
   p.on('response',r=>{if(r.status()===404)log.http404.push({url:r.url(),status:r.status()});});
   await p.addInitScript(()=>{
    const w=window as any,rows:unknown[]=[],bursts:Record<string,number>={},scheduled:number[]=[],perf:unknown[]=[];
    w.__ceremonyObserved=rows;w.__ceremonyBursts=bursts;w.__ceremonyAudio=scheduled;w.__ceremonySpriteProbe=null;w.__lunaPerf=perf;
    const zero=Date.parse('2027-01-01T00:00:00+08:00');
    const Audio=w.AudioContext;
    if(Audio){
     const create=Audio.prototype.createOscillator;
     Audio.prototype.createOscillator=function(this:AudioContext){
      const osc=create.call(this),start=osc.start;
      osc.start=function(this:OscillatorNode,...args:Parameters<OscillatorNode['start']>){
       const epoch=w.__uw4Slice?.presence.townEnvironment?.epochMs;
       if(Number.isFinite(epoch)&&scheduled.length<1800)scheduled.push(epoch-zero);
       return start.apply(this,args);
      };
      return osc;
     };
    }
    let perfFrame=0;
    function observeRender(){
     const app=w.__uw4Slice?.host.app,t=w.__uw4Slice?.presence.townEnvironment?.epochMs;
     const renderer=app?.root?.findByName?.('luna-ceremony-fireworks');
     const indices=renderer?.render?.meshInstances?.[0]?.mesh?.primitive?.[0]?.count??0;
     if(indices>384&&!w.__ceremonySpriteProbe){
      const mesh=renderer.render.meshInstances[0].mesh,color=new Float32Array(8),style=new Float32Array(8);
      mesh.getColors(color);mesh.getVertexStream('ATTR1',style);
      w.__ceremonySpriteProbe={color:Array.from(color),style:Array.from(style)};
     }
     if(indices>384&&Number.isFinite(t)&&t>=zero&&t<zero+45000){
      const sec=String(Math.floor((t-zero)/1000));
      bursts[sec]=Math.max(bursts[sec]??0,indices/6);
     }
     if(Number.isFinite(t)&&t>=zero+14000&&t<zero+42000&&++perfFrame%6===0&&perf.length<1400){
      const stats=app?.stats,frame=stats?.frame;
      if(frame)perf.push({relativeMs:t-zero,fps:frame.fps,frameMs:frame.ms,dtMs:frame.dt*1000,
       renderMs:frame.renderTime,drawCalls:stats.drawCalls?.total,sprites:indices/6});
     }
     requestAnimationFrame(observeRender); // server-time replay can outlast wall-clock estimates
    }
    observeRender();
    let old='';
    new MutationObserver(()=>{
     const screen=document.querySelector('[data-luna-ceremony]');if(!screen)return;
     const count=screen.querySelector('[data-luna-cue=countdown]')?.textContent??'',banner=screen.querySelector<HTMLElement>('[data-luna-cue=new-year]')??undefined;
     const shown=!!banner&&!banner.hidden&&!!banner.textContent,sample=JSON.stringify({count,shown});
     if(old===sample)return;old=sample;
     if(rows.length<100)rows.push({count,shown,authoritative:(window as any).__uw4Slice?.presence.townEnvironment?.epochMs});
    }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
   });
  }
  await pages[1]!.routeWebSocket(/\/presence$/,ws=>ws.close());
  await Promise.all(pages.map((p,i)=>p.goto('/?name=Rehearsal-'+(i+1)+'&backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'})));
  await Promise.all(pages.map((p,i)=>expect.poll(async()=>{const a=await read(p);return a.release==='released'&&a.domain==='town'&&a.transport===(i?'poll':'ws');},{timeout:45000}).toBe(true)));
  expect(await Promise.all(pages.map(p=>p.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone))))
   .toEqual(['Asia/Shanghai','America/Los_Angeles']);
  const before=await Promise.all(pages.map(read));log.before=before;
  expect(before[0]!.id).not.toBe(before[1]!.id);
  expect(before.map(x=>x.bannerWidth)).toEqual([0,0]); // no empty banner chrome outside its cue
  expect(before.every(x=>x.vis==='visible'&&x.time<Date.parse('2026-12-31T23:59:50+08:00'))).toBe(true);
  for(const p of pages){
   await p.locator('#app-canvas').click({position:{x:380,y:250}});
   await p.mouse.move(380,230);await p.mouse.down();await p.mouse.move(380,465,{steps:7});await p.mouse.up();
  }
  await Promise.all(pages.map(async(p,i)=>{
   const banner=p.getByText('新年快乐 · 雪镇开镇',{exact:true});
   await expect(banner).toBeVisible({timeout:105000});
   log.clients[i]=await read(p);
   await p.screenshot({path:resolve(dir,'ceremony-zero-'+i+'.png')});
  }));
  const midnight=Date.parse('2027-01-01T00:00:00+08:00');
  for(const c of log.clients){
   const visible=c.traces.filter((x:any)=>x.shown);
   expect(visible.length).toBe(1);expect(visible[0].authoritative).toBeGreaterThanOrEqual(midnight);
   expect(visible[0].authoritative-midnight).toBeLessThan(1200);
   expect(c.traces.some((x:any)=>/^[1-9]|10$/.test(x.count.trim()))).toBe(true);
  }
  expect(Math.abs(log.clients[0].time-log.clients[1].time)).toBeLessThan(1800);
  await Promise.all(pages.map(async(p,i)=>{
   await expect.poll(async()=>Object.values((await read(p)).bursts).some(v=>Number(v)>64),{timeout:18000}).toBe(true);
   // The 15.5 s frame is the four-layer climax: fountains, roof fans, high
   // flowers and delayed mountain willows are simultaneously alive.
   await expect.poll(async()=>(await read(p)).time,{timeout:28000}).toBeGreaterThan(midnight+15_500);
  }));
  // A same-run alpha ablation: both independent guests have the same score,
  // camera, viewport and server epoch. Client 0 temporarily restores only the
  // old ONE+ONE blend factor; client 1 remains on SRC_ALPHA+ONE.
  await pages[0]!.evaluate((legacyBlend)=>{
   const app=(window as any).__uw4Slice.host.app,renderer=app.root.findByName('luna-ceremony-fireworks');
   const material=renderer.render.meshInstances[0].material;
   (window as any).__lunaBlendBaseline={blend:material.blendType,epoch:(window as any).__uw4Slice.presence.townEnvironment.epochMs};
   material.blendType=legacyBlend;material.update();
  },BLEND_ADDITIVE);
  const paired=await Promise.all(pages.map(read));
  expect(Math.abs(paired[0]!.time-paired[1]!.time)).toBeLessThan(1000);
  await Promise.all(pages.map(async(p,i)=>{
   const peak=await read(p),viewport=await p.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
   log.peakCaptures??=[];log.peakCaptures[i]={epochMs:peak.time,transport:peak.transport,viewport,
    activeBurstSeconds:Object.keys(peak.bursts).length,fireworkIndices:peak.bursts,
    blend:i===0?'legacy ONE+ONE ablation':'production SRC_ALPHA+ONE'};
   await p.screenshot({path:resolve(dir,i===0?'ceremony-fireworks-alpha-before.png':'ceremony-fireworks-alpha-after.png')});
   await p.screenshot({path:resolve(dir,'ceremony-fireworks-'+i+'.png')});
  }));
  const panorama=pages[1]!;
  const baseView=await panorama.evaluate(()=>{
   const pose=(window as any).__uw4Slice.sim.pose;return {yaw:pose.yaw,pitch:0};
  });
  const setCameraView=async(pitch:number,yaw:number)=>{
   await panorama.evaluate((view)=>{
    const sim=(window as any).__uw4Slice.sim;sim.restoreHeading(view.yaw);
   // Use the real walk-sim camera pitch path with zero displacement. Four
   // panorama views stay at natural eye-level; only the separate upward shot
   // deliberately asks the visitor to look up.
    sim.update(0,{forward:0,right:0,lookDx:0,lookDy:view.pitch/.002,jumpPressed:false,sprintHeld:false});
   },{pitch,yaw});
   await panorama.waitForTimeout(80);
  };
  for(let direction=0;direction<4;direction++){
   const yaw=baseView.yaw+Math.PI/2*direction;
   await setCameraView(baseView.pitch,yaw);
   const euler=await panorama.evaluate(()=>{
    const camera=(window as any).__uw4Slice.camera;
    const e=camera.getEulerAngles();return {x:e.x,y:e.y,z:e.z,position:camera.getPosition().clone(),
     epoch:(window as any).__uw4Slice.presence.townEnvironment.epochMs};
   });
   log.panorama??=[];log.panorama.push({direction:['front','right','rear','left'][direction],requestedYaw:yaw,...euler});
   await panorama.screenshot({path:resolve(dir,`ceremony-direction-${direction}.png`)});
  }
  await setCameraView(68*Math.PI/180,baseView.yaw);
  log.upwardView=await read(panorama);
  await panorama.screenshot({path:resolve(dir,'ceremony-upward.png')});
  await Promise.all(pages.map(async(p,i)=>{
   await expect.poll(async()=>(await read(p)).time,{timeout:56000}).toBeGreaterThan(midnight+42000);
   const s=await read(p);log.fullShow??=[];log.fullShow[i]=s;
   log.performance??=[];log.performance[i]=await p.evaluate(()=>{
    const rows=((window as any).__lunaPerf as Array<{relativeMs:number;fps:number;frameMs:number;dtMs:number;renderMs:number;drawCalls:number;sprites:number}>);
    const summarize=(values:number[])=>{
     const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
     if(!sorted.length)return {count:0,p50:null,p95:null};
     return {count:sorted.length,p50:sorted[Math.floor((sorted.length-1)*.5)],p95:sorted[Math.floor((sorted.length-1)*.95)]};
    };
    const peak=rows.filter(r=>r.relativeMs>=15000&&r.relativeMs<24000),tail=rows.filter(r=>r.relativeMs>=28000&&r.relativeMs<35000),idle=rows.filter(r=>r.relativeMs>=36000);
    const pack=(samples:typeof rows)=>({frames:samples.length,fps:summarize(samples.map(r=>r.fps)),
     frameMs:summarize(samples.map(r=>r.frameMs)),dtMs:summarize(samples.map(r=>r.dtMs)),
     renderMs:summarize(samples.map(r=>r.renderMs)),drawCalls:summarize(samples.map(r=>r.drawCalls)),
     visibleSprites:summarize(samples.map(r=>r.sprites))});
    return {peak:pack(peak),afterglow:pack(tail),idleAfterScore:pack(idle)};
   });
   const start=s.traces.find((x:any)=>x.shown);
   const close=s.traces.find((x:any)=>!x.shown&&x.authoritative>start.authoritative);
   expect(s.banner).toBe('');expect(s.shown).toBe(false);expect(s.bannerWidth).toBe(0);
   expect(close.authoritative-start.authoritative).toBeGreaterThanOrEqual(8500);
   expect(close.authoritative-start.authoritative).toBeLessThan(10000);
   if(i===0)await p.screenshot({path:resolve(dir,'ceremony-after-close.png')});
   expect(Object.keys(s.bursts).length).toBeGreaterThan(8);
   expect(Object.keys(s.bursts).some(k=>Number(k)>=14)).toBe(true);
   expect(s.audio.some((n:number)=>n<0)).toBe(true);
   expect(s.audio.some((n:number)=>n>=0)).toBe(true);
  }));
  expect(log.errors).toEqual([]);
  expect(log.consoleErrors.filter((x:any)=>/shader program|shader compilation/i.test(x.text))).toEqual([]);
 }finally{
  log.end=await Promise.all(pages.map(p=>read(p).catch(()=>null)));
  await writeFile(resolve(dir,'ceremony-cross-zero-dual.json'),JSON.stringify(log,null,2));
  await Promise.all(contexts.map(c=>c.close()));
 }
});
