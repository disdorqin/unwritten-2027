// Q2 mobile engineering check on the formal v4-slice entry.
//
// Emulates a touch phone at 390x844 (and landscape 844x390), checks the real
// touch controls, taps to resume input, and measures the *displayed* rAF frame
// series (not logic update rate). No real device: this is emulation only, and
// the report says so. Background/visibility is simulated through CDP lifecycle
// where supported and marked simulated, never claimed as a device observation.
//
// Usage: node tools/q2-release-qa/host-mobile-check.mjs --url http://127.0.0.1:8090/ [--out dir]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const url = arg('url', 'http://127.0.0.1:8090/');
const out = resolve(arg('out', resolve('artifacts/q2-mobile', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
const report = { scope: 'v4-slice touch emulation (no real device)', url, runs: [], errors: [] };
const measure = async (page, label, ms) => {
  const s = await page.evaluate(async (duration) => {
    const frames = []; let last = performance.now(); const end = last + duration;
    await new Promise((done) => { const tick = () => { const now = performance.now(); frames.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
    return frames;
  }, ms);
  const sorted = [...s].sort((a, b) => a - b);
  const pct = (p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const row = { label, frames: sorted.length, fps: sum > 0 ? 1000 * sorted.length / sum : null, p50: pct(.5), p95: pct(.95), p99: pct(.99), max: sorted.at(-1) ?? null, over25: sorted.filter((v) => v > 25).length, over50: sorted.filter((v) => v > 50).length };
  return row;
};
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36' });
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(String(e).slice(0, 200)));
  await page.goto(url);
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 120000 });
  await page.waitForFunction(() => { try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; } }, undefined, { timeout: 180000 });
  await page.waitForFunction(() => { try { return window.__uw4Slice?.sim?.pose?.grounded === true; } catch { return false; } }, undefined, { timeout: 60000 }).catch(() => report.errors.push('pose never grounded'));
  // Real touch tap to resume input (the host uses a user gesture, not pointer lock).
  await page.touchscreen.tap(195, 420);
  report.inputActive = await page.evaluate(() => !!window.__uw4Slice?.input?.state?.active);
  report.state = await page.evaluate(() => { try { const s = window.__uw4Perf.summary(); return { backend: s.backend, mobileQuality: s.mobileQuality, q2: s.q2, draws: s.draws, vramEstimatedBytes: s.vramEstimatedBytes }; } catch (e) { return { error: String(e) }; } });
  report.controls = await page.evaluate(() => {
    const box = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { visible: r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none', w: r.width, h: r.height, x: r.x, y: r.y }; };
    return { jump: box('touch-jump'), interact: box('scene-interact'), fullscreen: box('game-fullscreen') };
  });
  report.runs.push(await measure(page, 'portrait-10s', 10000));
  // Touch jump: real tap on the jump button, read the host state.
  const jump = await page.locator('#touch-jump').boundingBox();
  const jumpBefore = await page.evaluate(() => window.__uw4Slice.sim.pose.height);
  if (jump) { await page.touchscreen.tap(jump.x + jump.width / 2, jump.y + jump.height / 2); }
  const jumpObserved = await page.evaluate(async () => {
    let jumped = false, maxHeight = window.__uw4Slice.sim.pose.height;
    const end = performance.now() + 600;
    await new Promise((done) => {
      const tick = () => {
        const s = window.__uw4Slice.input.state;
        if (s.jump || s.touchJump) jumped = true;
        maxHeight = Math.max(maxHeight, window.__uw4Slice.sim.pose.height);
        if (performance.now() < end) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    return { jumped, maxHeight };
  });
  report.jumpObserved = { ...jumpObserved, startHeight: jumpBefore, heightDelta: jumpObserved.maxHeight - jumpBefore };
  // Landscape.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  report.landscapeControls = await page.evaluate(() => { const j = document.getElementById('touch-jump')?.getBoundingClientRect(); const f = document.getElementById('game-fullscreen')?.getBoundingClientRect(); return { jump: j ? { x: j.x, y: j.y, w: j.width, h: j.height } : null, fullscreen: f ? { x: f.x, y: f.y, w: f.width, h: f.height } : null }; });
  report.runs.push(await measure(page, 'landscape-5s', 5000));
  // Fullscreen attempt through the real button.
  const full = await page.locator('#game-fullscreen').boundingBox();
  if (full) await page.touchscreen.tap(full.x + full.width / 2, full.y + full.height / 2);
  await page.waitForTimeout(300);
  report.fullscreen = await page.evaluate(() => ({ element: !!document.fullscreenElement, pressed: document.getElementById('game-fullscreen')?.getAttribute('aria-pressed') ?? null }));
  // Simulated background via CDP lifecycle; marked simulated.
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await page.waitForTimeout(600);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    report.background = { simulated: true, lifecycle: 'frozen->active', resumed: true };
  } catch (e) { report.background = { simulated: true, error: String(e).slice(0, 120) }; }
  report.runs.push(await measure(page, 'after-background-3s', 3000));
  await context.close();
} catch (error) { report.fatal = String(error); }
finally {
  await browser.close();
  writeFileSync(resolve(out, 'mobile-check.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ out, inputActive: report.inputActive, state: report.state, runs: report.runs, fullscreen: report.fullscreen, jump: report.jumpObserved, errors: report.errors.slice(0, 3), fatal: report.fatal }, null, 1));
}
