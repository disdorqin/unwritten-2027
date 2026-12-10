// Measure inside the crater: walk there with real keys, then sample the scenes the order names
// (rim, descent, floor, facing town, quick turn).
//
// The route uses the same A* over the host's own support index that D's west-walk spec uses,
// because a straight line is not walkable and that is not the same as unreachable. Input is real
// keys and real drag-look; nothing sets a pose.
//
// Usage: node tools/q2-release-qa/host-crater-perf.mjs [--port 8403] [--steady-ms 20000]
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import {observeCraterMainThread} from './crater-main-thread.mjs';

import {observeAssetStages,pairAssetStages} from './asset-stage-clock.mjs';
import {startupWaterfall,installStartupClock} from './startup-waterfall.mjs';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const port = Number(arg('port', '8403'));
const steadyMs = Number(arg('steady-ms', '20000'));
const targetEast = Number(arg('target-east', '8'));
const targetNorth = Number(arg('target-north', '159'));
const rangeEast = Number(arg('range-east', '260'));
const rangeNorth = Number(arg('range-north', '255'));
const out = resolve(arg('out', resolve('artifacts/q2-crater-perf', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });

const root = process.cwd();
const ledger = resolve(root, '.qa-run/cr-' + Date.now());
mkdirSync(ledger, { recursive: true });
const env = { ...process.env, PRESENCE_PORT: String(port), PRESENCE_PERSISTENT_GUESTS: 'on',
  PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: process.env.PRESENCE_LOCAL_WEB_DIR || resolve(root, 'dist/client'),
  PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger, JA02_TAG: 'crater-perf' };
const serverLog = [];
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
server.stdout.on('data', d => serverLog.push(String(d)));
server.stderr.on('data', d => serverLog.push(String(d)));

const report = { scope: 'crater, real keyboard route, formal v4-slice entry', runs: [], errors: [] };
let browser;
try {
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 400)); }
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH,headless:true} : {channel:'chrome',headless:true});
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) report.errors.push(m.text().slice(0, 200)); });

  await page.addInitScript(installStartupClock);
  await page.goto(`http://127.0.0.1:${port}/?name=Q2-Crater-Perf`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 180000 });
  await page.waitForFunction(() => {
    try { const x = window.__uw4Slice; return x.loader.hasTraversableChunkAt(x.presence.currentDomain, x.sim.pose.east, x.sim.pose.north, x.sim.pose.height + 0.12) && x.presence.currentStatus === 'connected'; } catch { return false; }
  }, undefined, { timeout: 180000 });
  await page.waitForFunction(()=>!!window.__f5FirstWorld,undefined,{timeout:180000});
  const startup=await page.evaluate(()=>({first:window.__f5FirstWorld,rows:performance.getEntriesByType('resource').map(e=>e.toJSON())}));
  report.coldFirstWorld={...startup.first,resources:startupWaterfall(startup.rows,startup.first.at)};
  report.startupPrewarm = await page.evaluate(() => { const s = window.__uw4Slice?.startupPrewarm; return s ? { status: s.status, steps: s.steps, wallMs: s.wallMs } : null; });

  const read = () => page.evaluate(() => {
    const s = window.__uw4Slice; const p = s.sim.pose;
    return { pose: { east: p.east, north: p.north, height: p.height, yaw: p.yaw, grounded: p.grounded },
      domain: s.presence.currentDomain, blocked: s.sim.blockedCount,
      mounted: s.loader.report().chunks.filter(c => c.state === 'mounted').length,
      westMounted: s.loader.report().chunks.filter(c => c.domainId === 'west' && c.state === 'mounted').length };
  });

  const face = async (yaw) => {
    await page.locator('#app-canvas').click({ position: { x: 640, y: 400 } });
    for (let i = 0; i < 12; i++) {
      const p = (await read()).pose;
      let d = yaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < 0.004) return;
      const dx = Math.max(-490, Math.min(490, Math.round(-d / 0.002)));
      await page.mouse.move(640, 400); await page.mouse.down();
      await page.mouse.move(640 + dx, 400, { steps: 4 }); await page.mouse.up();
      await page.waitForTimeout(65);
    }
  };
  const walkTo = async (east, north, tol = 0.28, tries = 30, sprint = false) => {
    let last = null, stalls = 0;
    for (let i = 0; i < tries; i++) {
      const p = (await read()).pose;
      const d = Math.hypot(east - p.east, north - p.north);
      if (d < tol) return;
      // Detect a stall (no movement since the previous step) and sidestep instead of pushing into
      // the same wall again. Alternates sides so it can escape either edge of a block band.
      if (last && Math.hypot(p.east - last.east, p.north - last.north) < 0.02) {
        stalls++;
        if (stalls >= 2) {
          const side = stalls % 4 < 2 ? 1 : -1;
          // Sidestep along north (yaw 0 = +north), alternating side on repeated stalls.
          await face(side > 0 ? 0 : Math.PI);
          await page.keyboard.down('w'); await page.waitForTimeout(700); await page.keyboard.up('w');
          await page.waitForTimeout(80);
          last = (await read()).pose; stalls = 0; continue;
        }
      } else stalls = 0;
      last = p;
      await face(Math.atan2(east - p.east, north - p.north));
      if (sprint) await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      await page.waitForTimeout(Math.max(20, Math.min(2600, d / (sprint ? 11.3 : 7.5) * (sprint ? 950 : 850))));
      await page.keyboard.up('w');
      if (sprint) await page.keyboard.up('Shift');
      await page.waitForTimeout(sprint ? 30 : 80);
    }
    const at = (await read()).pose;
    throw new Error('route timeout to ' + east + ',' + north + ' at ' + JSON.stringify(at));
  };
  const cross = async (target, heading) => {
    await face(heading);
    await page.keyboard.down('w');
    try {
      for (let i = 0; i < 80; i++) { if ((await read()).domain === target) break; await page.waitForTimeout(200); }
    } finally { await page.keyboard.up('w'); }
  };

  // A* over the host's support index, same shape as the west-walk spec.
  const route = await page.evaluate(({ TARGET_E, TARGET_N, RANGE_E, RANGE_N }) => {
    const s = window.__uw4Slice, origin = s.sim.pose, goal = { east: TARGET_E, north: TARGET_N };
    const dist = (a, b) => Math.hypot(a.east - b.east, a.north - b.north);
    const seg = (a, b) => {
      let h = a.height; const n = Math.max(1, Math.ceil(dist(a, b) / 0.35));
      for (let i = 1; i <= n; i++) {
        const east = a.east + (b.east - a.east) * i / n, north = a.north + (b.north - a.north) * i / n;
        const hit = s.support.query({ east, north, heightH: h + 0.43, maxDrop: 0.89, domainId: 'town' });
        if (!hit || s.support.bodyBlocked({ east, north, standH: hit.topH, supportHeight: hit.topH, radius: 0.38, domainId: 'town' })) return;
        h = hit.topH;
      }
      return { east: b.east, north: b.north, height: h };
    };
    const step = 3, key = (i, j) => i + ',' + j;
    const start = { i: 0, j: 0, p: origin, g: 0, f: dist(origin, goal), prev: null };
    const nodes = new Map([['0,0', start]]);
    const open = new Set(['0,0']), closed = new Set();
    let end = undefined, finish = undefined;
    while (open.size && closed.size < 15000) {
      let best = '', cost = Infinity;
      for (const k of open) { const q = nodes.get(k); if (q.f < cost) { cost = q.f; best = k; } }
      const cur = nodes.get(best); open.delete(best); closed.add(best);
      if (dist(cur.p, goal) < 9) { const p = seg(cur.p, goal); if (p) { end = best; finish = p; break; } }
      for (const d of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
        const i = cur.i + d[0], j = cur.j + d[1], k = key(i, j);
        const east = origin.east + i * step, north = origin.north + j * step;
        if (closed.has(k) || east < 4 || east > RANGE_E || north < 110 || north > RANGE_N) continue;
        const g = cur.g + step * Math.hypot(d[0], d[1]);
        const known = nodes.get(k);
        if (g >= (known ? known.g : Infinity)) continue;
        const p = seg(cur.p, { east: east, north: north }); if (!p) continue;
        nodes.set(k, { i: i, j: j, p: p, g: g, f: g + dist(p, goal) * 1.05, prev: best }); open.add(k);
      }
    }
    if (!end || !finish) return [];
    const rev = [finish];
    for (let k = end; k !== null && k !== undefined; k = nodes.get(k).prev) rev.push(nodes.get(k).p);
    const full = rev.reverse(), outp = [full[0]];
    let i = 0;
    while (i < full.length - 1) { let j = Math.min(full.length - 1, i + 8); while (j > i + 1 && !seg(full[i], full[j])) j--; outp.push(full[j]); i = j; }
    return outp;
  }, { TARGET_E: targetEast, TARGET_N: targetNorth, RANGE_E: rangeEast, RANGE_N: rangeNorth });
  report.route = route;
  if (!route.length) throw new Error('no walkable route to the crater seam');

  for (const p of route.slice(1)) await walkTo(p.east, p.north, 0.2);
  await walkTo(0.6,targetNorth,0.15);
  report.atSeam = await read();
  await cross('west', -Math.PI / 2);
  await page.waitForTimeout(1500);
  report.entered = await read();
  if(report.entered.domain!=='west'||report.entered.westMounted<1)throw Error('west crossing not confirmed after the ordinary approach');

  const sample = async (name, ms, turn) => {
    // Collect whole rAF intervals only. Input is sent through the same trusted
    // drag path as normal traversal; a synthetic mousemove can leave yaw unchanged.
    await page.waitForFunction(()=>document.getElementById('loading-cover')?.hidden===true&&window.__uw4Slice?.sim.pose.grounded);
    if(turn)await page.locator('#app-canvas').click({position:{x:640,y:400}});
    await page.waitForFunction(()=>window.__uw4Slice.input.state.active);
    const initial = await read();
    await page.evaluate(observeCraterMainThread);
    await page.evaluate(observeAssetStages);
    const collecting = page.evaluate(duration => new Promise(resolve => {
      const gaps=[],slowFrames=[], yaw=()=>window.__uw4Slice.sim.pose.yaw;
      let start,last,priorYaw=yaw(),swept=0;
      const tick=now=>{
        if(start===undefined){start=last=now;priorYaw=yaw();window.__q2SampleReady=true;}
        else{
          const ms=now-last,y=yaw(),d=y-priorYaw;
          swept+=Math.atan2(Math.sin(d),Math.cos(d));priorYaw=y;gaps.push(ms);
          if(ms>25)slowFrames.push({from:last,to:now,ms});
          last=now;
        }
        if(now-start<duration){requestAnimationFrame(tick);return}
        window.__q2SampleReady=false;
        // Attribute overlapping synchronous driver-call wall time after the
        // measured window. This is not a GPU timer or proof of GPU causality.
        const calls=window.__q2drv??[];
        for(const f of slowFrames){
          f.driverCpuMs={};
          for(const c of calls){
            const overlap=Math.min(c.end,f.to)-Math.max(c.t,f.from);
            if(overlap>0)f.driverCpuMs[c.k]=(f.driverCpuMs[c.k]??0)+overlap;
          }
        }
        resolve({gaps,slowFrames,swept});
      };requestAnimationFrame(tick);
    }),ms);
    if(turn){
      await page.waitForFunction(()=>window.__q2SampleReady===true);
      for(let i=0;i<10;i++){
        await page.mouse.move(400,400);await page.mouse.down();
        try{await page.mouse.move(760,400,{steps:8})}finally{await page.mouse.up()}
      }
    }
    const {gaps:series,slowFrames,swept}=await collecting;
    const mainThread=await page.evaluate(frames=>window.__q2MainThread.finish(frames),slowFrames);
    const clock=await page.evaluate(()=>window.__f5AssetClock.finish());
    const {rows,...coverage}=clock;
    const assets={...coverage,frames:pairAssetStages(clock,slowFrames,mainThread.origin)};
    const sorted = [...series].sort((a, b) => a - b);
    const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null;
    const sum = sorted.reduce((a, b) => a + b, 0);
    const s = await page.evaluate(() => { try { const x = window.__uw4Perf.summary(); return { draws: x.draws, mounted: x.world?.mounted, tri: x.triangles, residency: x.residency }; } catch { return null; } });
    const final=await read();
    const valid=initial.domain==='west'&&final.domain==='west'&&initial.westMounted>0&&final.westMounted>0&&s?.draws>0&&(!turn||Math.abs(swept)>=2*Math.PI);
    return { name, valid:valid&&(!name.includes('steady')||initial.westMounted===final.westMounted), westAtStart:initial.westMounted,westAtEnd:final.westMounted,signedYawSweep:swept, slowFrames:slowFrames.filter(f=>f.ms>100),mainThread,assets, frames: series.length, fps: sum > 0 ? 1000 * series.length / sum : null,
      p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: sorted.at(-1) ?? null,
      over25: sorted.filter(v => v > 25).length, over50: sorted.filter(v => v > 50).length, over100: sorted.filter(v => v > 100).length, sampler: s };
  };

  // Read-only driver attribution. Wraps the device's own entry points; never changes behaviour.
  await page.evaluate(() => {
    const app = window.__uw4Slice?.host?.app;
    const dev = app?.graphicsDevice;
    const w = window;
    w.__q2drv = [];
    const now = () => performance.now();
    const wrap = (obj, key, label) => {
      if (!obj || typeof obj[key] !== 'function') return;
      const orig = obj[key];
      obj[key] = function (...a) { const t = now(); try { return orig.apply(this, a); } finally { w.__q2drv.push({ k: label, t, end:now() }); } };
    };
    for (const k of ['createShaderModule', 'createRenderPipeline', 'createRenderPipelineAsync']) wrap(dev?.wgpu, k, k);
    for (const k of ['writeBuffer', 'writeTexture', 'copyExternalImageToTexture']) wrap(dev?.wgpu?.queue, k, k);
    for (const k of ['bufferData', 'texImage2D', 'texSubImage2D', 'compileShader', 'linkProgram']) wrap(dev?.gl, k, k);
  });
  report.runs.push(await sample('arrival-first-turn', 4000, true));
  report.runs.push(await sample('rim-steady', steadyMs, false));
  // Descend: walk into the crater and sample the floor.
  try{
    await walkTo(-9,180,0.3);report.approachPose=await read();
    report.runs.push(await sample('west-approach-steady',Math.max(8000,steadyMs/2),false));
    report.runs.push(await sample('west-approach-turn',4000,true));
  }catch(e){report.approachBlocked=String(e)}
  // Descend along the crater axis in stages. draws are the signal that the view is actually full;
  // a steady sample over an empty view proves nothing about the crater.
  report.descent = [];
  // Real crater footways, copied from tools/voxel-tavern/town-blockout/town-a-r30-west-landscape.ts.
  // These are the authored paths to the workshops, so no external spiral data is needed.
  const rimFootway=[[-40,159],[-60.5,142.5],[-66,139.5],[-68.5,137],[-75,137],[-75.5,137.5],[-68.5,157.5],[-67,159]];
  const smelterFootway=[[-43,159],[-67,136],[-91,129],[-106.94,125.4],[-117,124],[-122,116],[-125,112.65],[-144,105]];
  const coldFurnaceFootway=[[-144,105],[-151.5,112.5],[-158.5,112.5],[-171,121],[-172,125.5]];
  report.workshops=[];
  const walkFootway=async(name,points)=>{
    for(const [e,n] of points){
      try{ await walkTo(e,n,0.5,16,false); }
      catch(err){ report.workshops.push({name,at:[e,n],reached:false,reason:String(err).slice(0,90)}); return false; }
    }
    return true;
  };
  // Seam to the rim footway, then the smelter, then the cold furnace: workshop depth.
  try{ await walkTo(-9,159,0.5,20); }catch(e){ report.workshops.push({at:[-9,159],reached:false,reason:String(e).slice(0,90)}); }
  if(await walkFootway('rim',rimFootway)){
    report.runs.push(await sample('rim-footway',6000,false));
  }
  if(await walkFootway('smelter',smelterFootway)){
    const at=await read();
    report.workshops.push({name:'smelter',reached:true,pose:at.pose,domain:at.domain});
    report.runs.push(await sample('smelter-steady',9000,false));
    report.runs.push(await sample('smelter-turn',4000,true));
  }
  if(await walkFootway('coldFurnace',coldFurnaceFootway)){
    const at=await read();
    report.workshops.push({name:'coldFurnace',reached:true,pose:at.pose,domain:at.domain});
    report.runs.push(await sample('furnace-steady',6000,false));
  }
  report.workshopFinal=await read();
  // Route around the -17..-19 block band: step aside, cross, step back to the axis.
  report.detour = [];
  for (const leg of [[-12, 169], [-12, 186], [-24, 186], [-30, 180]]) {
    try { await walkTo(leg[0], leg[1], 1.2, 20); report.detour.push({ leg, ok: true }); }
    catch (e) { report.detour.push({ leg, ok: false, reason: String(e).slice(0, 90) }); }
  }
  for (const east of [-40, -55, -70]) {
    try { await walkTo(east, 180, 1.2, 20); } catch (e) { report.descent.push({ east, reached: false, reason: String(e).slice(0, 120) }); continue; }
    const at = await read();
    const s2 = await sample('descent-' + east, 6000, false);
    report.descent.push({ east, reached: true, pose: at.pose, domain: at.domain, draws: s2.sampler?.draws, max: s2.max, p95: s2.p95, over25: s2.over25, over100: s2.over100 });
    report.runs.push(s2);
  }
  report.driver = await page.evaluate(() => {
    const d = window.__q2drv ?? [];
    const byKind = {};
    for (const e of d) byKind[e.k] = (byKind[e.k] ?? 0) + 1;
    return { total: d.length, byKind, firstAt: d[0]?.t ?? null, lastAt: d.at(-1)?.t ?? null };
  });
  report.final = await read();
  report.finalSampler = await page.evaluate(() => { try { const x = window.__uw4Perf.summary(); return { draws: x.draws, tri: x.triangles, mounted: x.world?.mounted, residency: x.residency }; } catch { return null; } });
} catch (error) {
  report.fatal = String(error);
  report.serverTail = serverLog.join('').slice(-500);
} finally {
  try { await browser?.close(); } catch {}
  server.kill();
  try { rmSync(ledger, { recursive: true, force: true }); } catch {}
  writeFileSync(resolve(out, 'crater-perf.json'), JSON.stringify(report, null, 2));
  for (const r of report.runs) console.log(`${r.name.padEnd(20)} fps ${r.fps?.toFixed(2)} p95 ${r.p95?.toFixed(1)} p99 ${r.p99?.toFixed(1)} max ${r.max?.toFixed(1)} >25 ${r.over25} >50 ${r.over50} >100 ${r.over100} draws ${r.sampler?.draws ?? '?'}`);
  if (report.entered) console.log('entered', JSON.stringify(report.entered));
  if (report.final) console.log('final', JSON.stringify(report.final));
  if(report.fatal||report.runs.some(r=>!r.valid))process.exitCode=1;
  if (report.fatal) console.log('FATAL', report.fatal, report.serverTail ?? '');
  if (report.errors.length) console.log('errors', report.errors.slice(0, 3));
  console.log('Evidence', out);
}
