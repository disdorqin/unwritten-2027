// Q2 real-walk probe on the formal v4-slice entry: ordinary spawn, real keys,
// real drag look, no teleport and no camera/pose assignment. Reports the actual
// trajectory, frame series per second and the exact pose where a route blocks.
//
// Usage: node tools/q2-release-qa/host-walk-route.mjs --url http://127.0.0.1:8090/ --route west-shaft|mountain-gate [--max-seconds 90]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const url = arg('url', 'http://127.0.0.1:8090/');
const routeName = arg('route', 'west-shaft');
const maxSeconds = Number(arg('max-seconds', '90'));
const out = resolve(arg('out', resolve('artifacts/q2-walk', routeName + '-' + new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });
const routes = {
  // Ordinary spawn is (223,180). Targets are the original anchors from Q1's
  // public route/entry captures; they are destinations, not teleports.
  'west-shaft': [{ id: 'crater-west-shaft', east: -120, north: 185, note: 'original west shaft (underground local H-24; surface probe)' }],
  'west-crater-lip': [{ id: 'crater-lip', east: -71.5335, north: 159, note: 'original crater rim trail start (H10.78)' }],
  'mountain-gate': [{ id: 'front-ridge-registration', east: 300, north: 668, note: 'world = summit anchor [300,676,0] + hiking start (0,-8)' }],
};
const route = routes[routeName];
if (!route) throw Error('unknown route ' + routeName);
const browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
const report = { scope: 'v4-slice formal entry, ordinary spawn, real keyboard + drag look, no teleport', url, route: routeName, targets: route, seconds: [], errors: [], blocked: false };
const normalize = (v) => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
const wrap = (v) => { const a = normalize(v); return a > Math.PI ? a - Math.PI * 2 : a; };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => report.errors.push(String(e).slice(0, 200)));
  await page.goto(url + '?prewarm=off');
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 120000 });
  await page.waitForFunction(() => { try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; } }, undefined, { timeout: 180000 });
  await page.waitForFunction(() => window.__uw4Slice.sim.pose.grounded === true, undefined, { timeout: 60000 });
  // Real gesture activates the ordinary desktop input (pointer-lock OFF).
  await page.mouse.move(640, 360); await page.mouse.down(); await page.mouse.up();
  report.inputActive = await page.evaluate(() => !!window.__uw4Slice.input.state.active);
  const pose = () => page.evaluate(() => ({ ...window.__uw4Slice.sim.pose, domain: window.__uw4Slice.presence?.currentDomain ?? null }));
  const start = await pose();
  report.start = start;
  await page.keyboard.down('KeyW');
  const began = Date.now(), history = [];
  let target = route[0];
  while (Date.now() - began < maxSeconds * 1000) {
    const now = await pose();
    const dx = target.east - now.east, dn = target.north - now.north, distance = Math.hypot(dx, dn);
    const desired = Math.atan2(dx, dn);
    const delta = wrap(desired - now.yaw);
    if (Math.abs(delta) > 0.06) {
      const px = Math.max(-400, Math.min(400, -delta / 0.0137));
      await page.mouse.move(200, 360); await page.mouse.down();
      for (let i = 1; i <= 8; i++) { await page.mouse.move(200 + (px * i) / 8, 360); await page.waitForTimeout(16); }
      await page.mouse.up();
    }
    history.push({ t: Math.round((Date.now() - began) / 100) / 10, east: +now.east.toFixed(2), north: +now.north.toFixed(2), height: +now.height.toFixed(2), yaw: +now.yaw.toFixed(3), distance: +distance.toFixed(2), domain: now.domain, grounded: now.grounded });
    if (distance < 4) { report.reached = true; break; }
    if (history.length > 30) {
      const old = history[history.length - 30];
      if (Math.hypot(now.east - old.east, now.north - old.north) < 0.4) { report.blocked = true; report.blockedAt = history.at(-1); break; }
    }
    await page.waitForTimeout(200);
  }
  await page.keyboard.up('KeyW');
  report.end = await pose();
  report.elapsedSeconds = Math.round((Date.now() - began) / 100) / 10;
  report.seconds = history.filter((_, i) => i % 5 === 0);
  report.sampler = await page.evaluate(() => { try { const s = window.__uw4Perf.summary(); return { draws: s.draws, mounted: s.world?.mounted, backend: s.backend, frameMs: s.frameMs, q2: s.q2?.frame }; } catch (e) { return { error: String(e) }; } });
} catch (error) { report.fatal = String(error); }
finally {
  await browser.close();
  writeFileSync(resolve(out, 'walk.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ out, start: report.start, end: report.end, reached: !!report.reached, blocked: report.blocked, blockedAt: report.blockedAt ?? null, seconds: report.elapsedSeconds, samples: report.seconds.length, errors: report.errors.slice(0, 3), fatal: report.fatal }, null, 1));
}
