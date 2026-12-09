// Probe the five conditions the walk sim uses to deny movement, one metre at a time inside the
// crater. Distinguishes a real physical blockage from a bad automated walk path.
// Locate why movement inside the crater is blocked: probe each of the five denial conditions
// the walk sim uses, one metre at a time along the blocked direction.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
const root = process.cwd(), port = 8406;
const ledger = resolve(root, '.qa-run/bd-' + Date.now()); mkdirSync(ledger, { recursive: true });
const env = { ...process.env, PRESENCE_PORT: String(port), PRESENCE_PERSISTENT_GUESTS: 'on', PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: resolve(root, 'dist/client'), PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger, JA02_TAG: 'block' };
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
let browser;
try {
  const dl = Date.now() + 180000;
  while (Date.now() < dl) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 400)); }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  await page.goto(`http://127.0.0.1:${port}/?name=Q2-BlockDiag`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { try { const x = window.__uw4Slice; return x && x.loader.hasTraversableChunkAt(x.presence.currentDomain, x.sim.pose.east, x.sim.pose.north, x.sim.pose.height + 0.12); } catch { return false; } }, undefined, { timeout: 180000 });
  // Route to the seam, then cross, same as the perf run.
  const route = await page.evaluate(() => {
    const s = window.__uw4Slice, origin = s.sim.pose, goal = { east: 8, north: 180 };
    const dist = (a, b) => Math.hypot(a.east - b.east, a.north - b.north);
    const seg = (a, b) => { let h = a.height; const n = Math.max(1, Math.ceil(dist(a, b) / 0.35));
      for (let i = 1; i <= n; i++) { const east = a.east + (b.east - a.east) * i / n, north = a.north + (b.north - a.north) * i / n;
        const hit = s.support.query({ east, north, heightH: h + 0.43, maxDrop: 0.89, domainId: 'town' });
        if (!hit || s.support.bodyBlocked({ east, north, standH: hit.topH, supportHeight: hit.topH, radius: 0.38, domainId: 'town' })) return; h = hit.topH; }
      return { east: b.east, north: b.north, height: h }; };
    const step = 3, key = (i, j) => i + ',' + j, start = { i: 0, j: 0, p: origin, g: 0, f: dist(origin, goal), prev: null };
    const nodes = new Map([['0,0', start]]), open = new Set(['0,0']), closed = new Set();
    let end, finish;
    while (open.size && closed.size < 15000) { let best = '', cost = Infinity;
      for (const k of open) { const q = nodes.get(k); if (q.f < cost) { cost = q.f; best = k; } }
      const cur = nodes.get(best); open.delete(best); closed.add(best);
      if (dist(cur.p, goal) < 9) { const p = seg(cur.p, goal); if (p) { end = best; finish = p; break; } }
      for (const d of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
        const i = cur.i + d[0], j = cur.j + d[1], k = key(i, j), east = origin.east + i * step, north = origin.north + j * step;
        if (closed.has(k) || east < 4 || east > 260 || north < 110 || north > 255) continue;
        const g = cur.g + step * Math.hypot(d[0], d[1]), known = nodes.get(k);
        if (g >= (known ? known.g : Infinity)) continue;
        const p = seg(cur.p, { east, north }); if (!p) continue;
        nodes.set(k, { i, j, p, g, f: g + dist(p, goal) * 1.05, prev: best }); open.add(k);
      } }
    if (!end) return [];
    const rev = [finish]; for (let k = end; k; k = nodes.get(k).prev) rev.push(nodes.get(k).p);
    const full = rev.reverse(), outp = [full[0]]; let i = 0;
    while (i < full.length - 1) { let j = Math.min(full.length - 1, i + 8); while (j > i + 1 && !seg(full[i], full[j])) j--; outp.push(full[j]); i = j; }
    return outp;
  });
  const read = () => page.evaluate(() => { const s = window.__uw4Slice, p = s.sim.pose; return { east: p.east, north: p.north, height: p.height, yaw: p.yaw, grounded: p.grounded, domain: s.presence.currentDomain }; });
  const face = async (yaw) => { await page.locator('#app-canvas').click({ position: { x: 512, y: 320 } });
    for (let i = 0; i < 12; i++) { const p = await read(); let d = yaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 0.004) return;
      const dx = Math.max(-490, Math.min(490, Math.round(-d / 0.002)));
      await page.mouse.move(512, 320); await page.mouse.down(); await page.mouse.move(512 + dx, 320, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(65); } };
  const walkTo = async (e, n, tol = 0.3, tries = 22) => {
    for (let i = 0; i < tries; i++) { const p = await read(); if (Math.hypot(e - p.east, n - p.north) < tol) return true;
      await face(Math.atan2(e - p.east, n - p.north)); await page.keyboard.down('w');
      await page.waitForTimeout(Math.max(20, Math.min(2000, Math.hypot(e - p.east, n - p.north) / 7.5 * 850)));
      await page.keyboard.up('w'); await page.waitForTimeout(80); }
    return false; };
  for (const p of route.slice(1)) await walkTo(p.east, p.north, 0.22);
  await walkTo(0.6, 180, 0.15);
  await face(-Math.PI / 2);
  await page.keyboard.down('w');
  for (let i = 0; i < 80; i++) { if ((await read()).domain === 'west') break; await page.waitForTimeout(200); }
  await page.keyboard.up('w');
  await page.waitForTimeout(1200);
  const at = await read();
  // Probe the five denial conditions one metre at a time westward from where we stand.
  const probes = await page.evaluate(({ from, domain }) => {
    const s = window.__uw4Slice, sup = s.support, out = [];
    const sim = s.sim;
    for (let d = 0; d <= 30; d += 1) {
      const east = from.east - d, north = from.north, height = from.height;
      const surface = sup.surfaceAt ? sup.surfaceAt(east, north, domain) : null;
      const hit = sup.query({ east, north, heightH: height + 0.43, maxDrop: 4.43, domainId: domain });
      const landing = hit ? hit.topH : undefined;
      const blockedCur = sup.bodyBlocked({ east, north, radius: 0.38, standH: height, supportHeight: landing, domainId: domain });
      const blockedLand = landing !== undefined && sup.bodyBlocked({ east, north, radius: 0.38, standH: landing, supportHeight: landing, domainId: domain });
      let slope = null;
      try { slope = sup.allowsGroundStep(domain, { east: from.east, north: from.north, height }, { east, north, height: landing ?? height }); } catch {}
      out.push({ d, east: +east.toFixed(2), landing: landing ?? null, blockedCur, blockedLand, slopeAllowed: slope,
        queryNull: hit === null });
    }
    return out;
  }, { from: at, domain: at.domain });
  writeFileSync(resolve(root, '.qa-run/block-diag.json'), JSON.stringify({ at, route: route.length, probes }, null, 2));
  console.log('at', JSON.stringify(at));
  for (const p of probes) console.log(JSON.stringify(p));
} finally { try { await browser?.close(); } catch {} server.kill(); try { rmSync(ledger, { recursive: true, force: true }); } catch {} }
