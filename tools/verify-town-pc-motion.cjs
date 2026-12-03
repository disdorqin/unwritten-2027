#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const { writeFile } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');

const clock = () => performance.timeOrigin + performance.now();
const dist = (a,b) => Math.hypot(a.east-b.east,a.north-b.north);
const spawn = { east:223, north:180, height:12 };
function pose(buf) {
  if (!Buffer.isBuffer(buf) || buf.length !== 12 || buf.readUInt16LE(0) !== 0) return;
  return { east:buf.readUInt16LE(2)/100, north:buf.readUInt16LE(4)/100,
    height:buf.readUInt16LE(6)/100, yaw:buf.readUInt16LE(8), seq:buf.readUInt16LE(10) };
}
function summarize({label, start, end, base, rows, wire, stall, moving}) {
  const incoming = wire.filter(x=>x.t>=start && x.t<=end && x.direction==='in');
  const sent = wire.filter(x=>x.t>=start && x.t<=end && x.direction==='out');
  const corrections = incoming.filter(x=>x.kind==='world-domain-motion-correction');
  const lastGround = incoming.filter(x=>x.kind==='world-domain-foot' && x.domain==='town' && x.revision===0).at(-1);
  const peak = Math.max(...rows.map(x=>x.y-base.y).filter(Number.isFinite));
  const airSent = sent.filter(x=>x.pose.height>base.ground+.1);
  const flightFrames = rows.filter(x=>x.air).length;
  const final = rows.at(-1);
  assert.equal(corrections.length,0,label+': authority corrected the player');
  assert.ok(peak >= (stall ? .55 : .95) && peak <= 1.50,label+': missing/invalid jump rise '+peak);
  assert.ok(flightFrames>=2 && airSent.length,label+': no observed UI and wire airborne samples');
  assert.ok(final && !final.air && Math.abs(final.ground-base.ground)<=.12 &&
    Math.abs(final.y-base.y)<=.20,label+': did not settle on the flat launch floor');
  assert.ok(lastGround && Math.abs(lastGround.foot.height-base.ground)<=.12 &&
    dist(lastGround.foot,final)<=.20,label+': no matching accepted landing');
  const travel=dist(final,base);
  assert.ok(moving ? travel>=.30 && travel<=3 : travel<=.15,label+': unexpected horizontal travel '+travel);
  if (stall) {
    const pre=airSent.filter(x=>x.t<stall.start).at(-1), post=sent.find(x=>x.t>=stall.end);
    assert.ok(pre && stall.end-stall.start>=stall.ms-5,label+': stall did not freeze an already published jump');
    assert.ok(post && Math.abs(post.pose.height-base.ground)<=.12,label+': first resumed outgoing pose was airborne');
    assert.ok(dist(pre.pose,post.pose)<=.15,label+': horizontal movement accrued during pause');
  }
  return {label, peak, travel, flightFrames, wireAirSamples:airSent.length,
    acceptedFoot:lastGround.foot, maxFrameMs:Math.max(...rows.map(x=>x.frameMs||0)),
    corrections:corrections.length, ...(stall?{stall}: {})};
}
function selfTest() {
  const p=Buffer.alloc(12);
  for(const [i,n] of [[2,22300],[4,18000],[6,1200],[8,19],[10,42]])p.writeUInt16LE(n,i);
  assert.deepEqual(pose(p),{...spawn,yaw:19,seq:42});
  assert.equal(pose(Buffer.alloc(11)),undefined);
  const base={...spawn,y:13.65,ground:12,air:false};
  const inb={t:5000,direction:'in',kind:'world-domain-foot',domain:'town',revision:0,foot:spawn};
  const air={t:500,direction:'out',pose:{...spawn,height:12.9}};
  const landed={t:4900,direction:'out',pose:spawn};
  const rows=[{...base,y:14.8,air:true},{...base,y:14.5,air:true},base];
  const a={label:'contract',start:0,end:5100,base,rows,wire:[air,landed,inb],
    stall:{start:600,end:4800,ms:4200}};
  assert.equal(summarize(a).corrections,0);
  assert.throws(()=>summarize({...a,wire:[...a.wire,{...inb,kind:'world-domain-motion-correction'}]}),/corrected/);
  assert.throws(()=>summarize({...a,wire:[{...air,t:4900},landed,inb]}),/already published/);
  assert.throws(()=>summarize({...a,wire:[air,{...landed,pose:air.pose},inb]}),/was airborne/);
  console.log('PC motion trace contract PASS (synthetic, no browser gameplay)');
}
async function main() {
  const [raw,sha,output='pc-motion-trace.json']=process.argv.slice(2);
  if (raw==='--self-test') return selfTest();
  assert.ok(raw && /^[a-f0-9]{40}$/.test(sha??''),'Usage: node tools/verify-town-pc-motion.cjs http://127.0.0.1:PORT/ FULL_SHA [trace.json]');
  const origin=new URL(raw);
  assert.ok(origin.protocol==='http:' && origin.hostname==='127.0.0.1' &&
    !origin.username && !origin.password && origin.pathname==='/' && !origin.search && !origin.hash,
  'Use only a prepared isolated loopback town server, never a production URL');
  const stallMs=Number(process.env.TOWN_MOTION_STALL_MS??4200);
  assert.ok(Number.isInteger(stallMs) && stallMs>=1200 && stallMs<=5000,'Test stall must be 1200–5000 ms');
  const result={sha, server:origin.origin, status:'FAIL', cases:[], rows:[], wire:[], faults:[], markers:[]};
  let browser, ctx, page;
  try {
    const health=await fetch(new URL('/healthz',origin),{signal:AbortSignal.timeout(10000)});
    assert.equal(health.status,200);
    assert.equal((await health.text()).trim(),'town-preview '+sha);
    const {chromium}=require('playwright');
    browser=await chromium.launch({ headless:true, executablePath:process.env.CHROMIUM_PATH });
    ctx=await browser.newContext({ viewport:{width:1280,height:720}, deviceScaleFactor:1, locale:'zh-CN' });
    await ctx.addInitScript(()=>{
      const samples=[];
      window.__motionPC={samples, current:null, arm:null, stall:null};
      document.addEventListener('town-frame-profile',e=>{
        const d=e.detail, f=d.ridge?.foot;
        if (!Array.isArray(f) || !f.every(Number.isFinite) || !Number.isFinite(d.cameraY)) return;
        const t=performance.timeOrigin+performance.now();
        const air=(document.querySelector('#position')?.textContent??'').includes('腾空');
        const row={t,east:f[0],north:f[1],ground:f[2],y:d.cameraY,frameMs:d.frameMs,air};
        const m=window.__motionPC;
        m.current=row;
        if (samples.length<50000) samples.push(row);
        if (m.arm && air && row.y-m.arm.baseY>=.78) {
          const {ms}=m.arm; m.arm=null;
          setTimeout(()=>{
            const start=performance.timeOrigin+performance.now();
            const until=performance.now()+ms;
            while (performance.now()<until) { /* Intentional visible-page scheduler stall, not a pose or network hook. */ }
            m.stall={start,end:performance.timeOrigin+performance.now(),ms};
          },0);
        }
      },true);
    });
    page=await ctx.newPage();
    page.on('pageerror',e=>result.faults.push({t:clock(),type:'pageerror',message:e.message}));
    page.on('response',r=>{
      const u=new URL(r.url());
      if (u.origin===origin.origin && r.status()>=400)
        result.faults.push({t:clock(),type:'http',status:r.status(),path:u.pathname});
    });
    let guest;
    page.on('websocket',ws=>{
      const u=new URL(ws.url());
      if (u.host!==origin.host || u.pathname!=='/presence') return;
      ws.on('framesent',({payload})=>{
        const p=pose(payload);
        if(p) result.wire.push({t:clock(),direction:'out',pose:p});
      });
      ws.on('framereceived',({payload})=>{
        if(typeof payload!=='string') return;
        let m; try{m=JSON.parse(payload);}catch{return;}
        const t=clock();
        if(m.type==='join' && m.self) {
          guest={persistent:m.persistentGuest, domain:m.worldDomain, revision:m.worldRevision};
          result.wire.push({t,direction:'in',kind:'self-join',...guest});
        }
        if(m.type==='world-domain-motion-correction'||m.type==='world-domain-foot'){
          const {east,north,height,yaw}=m.foot??{};
          result.wire.push({t,direction:'in',kind:m.type,domain:m.domain,revision:m.revision,
            version:m.version,foot:{east,north,height,yaw}});
        }
      });
    });
    await page.goto(new URL('/town-blockout.html?profile',origin).href,{waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden ||
      document.querySelector('#town-entry-error')?.hidden===false,null,{timeout:120000});
    assert.ok(await page.locator('#town-entry-error').evaluate(e=>e.hidden),'Game failed to start');
    await page.waitForFunction(()=>window.__motionPC.samples.length>=6 &&
      document.querySelector('#town-release-status')?.textContent.includes('版本一致'),null,{timeout:45000});
    assert.deepEqual(guest,{persistent:true,domain:'town',revision:0},'Not the ordinary persistent guest WS path');
    result.version=await page.locator('#town-release-status').textContent();
    assert.match(result.version,new RegExp('客户端 '+sha.slice(0,8)+' · 服务器 '+sha.slice(0,8)+' · 版本一致'));
    const active=()=>page.evaluate(()=>window.__motionPC.current);
    const stable=()=>page.waitForFunction(()=>window.__motionPC.current?.air===false &&
      !document.querySelector('#touch-jump')?.disabled,null,{timeout:30000});
    const mark=label=>{const t=clock();result.markers.push({label,t});return t;};
    await page.locator('#scene canvas').focus();
    await stable();
    const initial=await active();
    assert.ok(dist(initial,spawn)<=.20 && Math.abs(initial.ground-spawn.height)<=.12,
      'Unexpected spawn: '+JSON.stringify(initial));
    for (const [label,moving,stall] of [
      ['space-one',false,false],['space-two',false,false],
      ['w-plus-space',true,false],['space-with-controlled-stall',false,true],
    ]) {
      await stable();
      const base=await active(), start=mark(label+':begin');
      if(stall) await page.evaluate(({baseY,ms})=>{window.__motionPC.arm={baseY,ms};},
        {baseY:base.y,ms:stallMs});
      if(moving) await page.keyboard.down('KeyW');
      try {
        await page.keyboard.press('Space');
        await page.waitForFunction(t=>window.__motionPC.samples.some(x=>x.t>=t && x.air),start,{timeout:20000});
        if(moving) await page.waitForFunction(({t,base})=>window.__motionPC.samples.some(x=>
          x.t>=t && x.air && Math.hypot(x.east-base.east,x.north-base.north)>=.35),
          {t:start,base},{timeout:8000});
        if(stall) await page.waitForFunction(()=>window.__motionPC.stall!==null,null,{timeout:20000});
      } finally { if(moving) await page.keyboard.up('KeyW'); }
      await stable();
      const endFloor=await active();
      // Allow real WS grounded ACK to arrive; frame-based input is otherwise independent of FPS.
      await page.waitForTimeout(700);
      const end=mark(label+':end');
      const collected=await page.evaluate(({start,end})=>({rows:window.__motionPC.samples.filter(x=>x.t>=start&&x.t<=end),
        stall:window.__motionPC.stall}),{start,end});
      result.rows.push(...collected.rows);
      result.cases.push(summarize({label,start,end,base,rows:collected.rows,
        wire:result.wire,stall:stall?collected.stall:undefined,moving}));
      assert.ok(!endFloor.air,label+': still airborne');
    }
    assert.equal(result.faults.filter(x=>x.type==='pageerror').length,0);
    result.status='PASS';
  } catch(e) { result.failure=e.stack??String(e); throw e; }
  finally {
    if (result.status === 'FAIL' && page) {
      const tail=await page.evaluate(()=>window.__motionPC?.samples?.slice(-300)).catch(()=>undefined);
      if (tail) result.failureTail=tail;
    }
    await ctx?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({status:result.status,cases:result.cases,evidence:output},null,2));
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
