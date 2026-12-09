/** Same actual mounted Node + sole PC host, independent fresh contexts.
 * No synthetic pose, no hidden authority mutation. Compare explicit baseline,
 * ordinary desktop startup and the opt-in touch-device covered path. */
import {test,expect,type Page} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const read=(p:Page)=>p.evaluate(()=>{
 const s=(window as any).__uw4Slice;if(!s)return null;
 const f=s.sim.pose,d=s.presence.currentDomain,r=s.startupPrewarm;
 return {pose:{...f},domain:d,revision:s.presence.domainRevisionValue,id:s.presence.id,
  status:s.presence.currentStatus,active:s.input.state.active,backend:s.host.backend,
  cover:!document.getElementById('loading-cover')!.hidden,autoRender:s.host.app.autoRender,
  ready:s.loader.hasTraversableChunkAt(d,f.east,f.north,f.height+.12),
  startup:r?{status:r.status,steps:r.steps,wallMs:r.wallMs,error:r.error,groups:r.result?.prewarm.groups,
   drain:r.result?.finalDrain.status,realReady:r.result?.finalFrame.q2?.realReady}:undefined,
  renderReady:s.shaderWarmup?.q2?.realReady,stats:(window as any).__uw4Perf?.summary()};
});
test('DF4 covered native prewarm: real loading lock, native drain, old controls and unmodified spawn',async({browser})=>{
 test.setTimeout(300000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!),evidence:any={rows:[],errors:[],http:[]};await mkdir(dir,{recursive:true});
 try{
  for(const kind of ['baseline','default-desktop','covered']){
   const ctx=await browser.newContext({viewport:{width:1920,height:1080},hasTouch:kind==='covered'});
   const p=await ctx.newPage(),started=Date.now();
   p.on('pageerror',e=>evidence.errors.push(kind+' '+String(e)));
   p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(kind+' '+r.status()+' '+r.url())});
   const row:any={kind};evidence.rows.push(row);
   try{
    await p.goto('/?name=DF4-'+kind+(kind==='covered'?'&prewarm=covered':kind==='baseline'?'&prewarm=off':''),{waitUntil:'domcontentloaded'});
    if(kind!=='baseline'){
     await expect(p.locator('#loading-cover')).toBeVisible();
     await expect.poll(async()=>{const x=await read(p);return !!(x?.startup?.status==='preparing'&&x.cover&&!x.active);},{timeout:40000}).toBe(true);
     row.cover=await read(p);
     await p.keyboard.press('Space');await p.keyboard.press('KeyW');await p.keyboard.press('KeyE');
     const locked=await read(p);
     if(locked?.cover){expect(locked.active).toBe(false);expect(locked.pose).toEqual(row.cover.pose);}
     await expect.poll(async()=>(await read(p))?.startup?.status,{timeout:40000}).toBe('ready');
     await expect(p.locator('#loading-cover')).toBeHidden();
    }
    await expect.poll(async()=>{const x=await read(p);return !!(x?.ready&&x.status==='connected'&&x.pose.grounded&&x.renderReady&&!x.cover);},{timeout:60000}).toBe(true);
    row.readyMs=Date.now()-started;row.ready=await read(p);
    expect(row.ready.autoRender).toBe(true);expect(row.ready.domain).toBe('town');expect(row.ready.revision).toBe(0);
    if(kind!=='baseline'){
     expect(row.ready.startup.realReady).toBe(true);expect(row.ready.startup.drain).toBe('drained');
     expect(row.ready.startup.steps).toBeGreaterThan(0);expect(row.ready.active).toBe(false);
    }
    // First active turn: same real mouse gesture and viewport in both arms.
    await p.locator('#app-canvas').click({position:{x:960,y:540}});
    await p.evaluate(()=> (window as any).__uw4Perf.reset());
    const yaw=row.ready.pose.yaw;
    await p.mouse.move(960,540);await p.mouse.down();await p.mouse.move(600,540,{steps:3});await p.mouse.up();
    await expect.poll(async()=>Math.abs((await read(p))!.pose.yaw-yaw)).toBeGreaterThan(.1);
    await p.waitForTimeout(1000);row.firstTurn=await read(p);
    const ground=row.firstTurn.pose.height;
    await p.keyboard.press('Space');
    await expect.poll(async()=>(await read(p))!.pose.height,{timeout:5000}).toBeGreaterThan(ground+.4);
    await expect.poll(async()=>(await read(p))!.pose.grounded,{timeout:5000}).toBe(true);
    row.landed=await read(p);
    expect(Math.abs(row.landed.pose.height-ground)).toBeLessThan(.08);
    await p.keyboard.press('Escape');await expect.poll(async()=>(await read(p))!.active).toBe(false);
    expect(row.landed.id).toBe(row.ready.id);expect(row.landed.revision).toBe(0);
   }finally{row.final=await read(p).catch(()=>null);await ctx.close();}
  }
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await writeFile(resolve(dir,'d-covered-prewarm-host.json'),JSON.stringify(evidence,null,2));console.log('D_COVERED_PREWARM '+JSON.stringify(evidence.rows.map((r:any)=>({kind:r.kind,readyMs:r.readyMs,startup:r.ready?.startup,firstTurn:r.firstTurn?.stats?.frameMs,final:r.final?.startup}))));}
});
