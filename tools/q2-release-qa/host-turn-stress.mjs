// Q2 real-host turn stress on the formal v4-slice entry.
//
// The first-turn stall fix is only proven for the isolated harness so far. This drives real
// mouse turns in the actual host and reports per-turn long frames, using the host's own
// FrameSampler for draws so we know the scene was actually mounted.
//
// Usage: node tools/q2-release-qa/host-turn-stress.mjs --url http://127.0.0.1:<port>/ [--out dir]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const baseUrl = arg('url', 'http://127.0.0.1:8191/');
const extraQuery = arg('query', '');
const sweeps = Number(arg('sweeps', '4'));
const out = resolve(arg('out', resolve('artifacts/q2-host-turn', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
const report = { scope: 'formal v4-slice entry, real mouse turns', baseUrl, sweeps, runs: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) report.errors.push(m.text().slice(0, 200)); });
  await page.goto(baseUrl + (extraQuery ? '?' + extraQuery : ''));
  await page.waitForFunction(() => window.__uw4Perf, undefined, { timeout: 120000 });
  // Mounted content, not just a cleared cover.
  await page.waitForFunction(() => {
    try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; }
  }, undefined, { timeout: 180000 });
  // Wait for the covered prewarm to reach a terminal state. Sampling while it still runs would
  // mix its own work into the first-turn window and blame the turn for it.
  await page.waitForFunction(() => {
    try {
      const st = window.__uw4Slice?.startupPrewarm;
      return !st || st.status === 'ready' || st.status === 'failed';
    } catch { return true; }
  }, undefined, { timeout: 180000 });
  report.startupPrewarm = await page.evaluate(() => {
    try { const st = window.__uw4Slice?.startupPrewarm; return st ? { status: st.status, steps: st.steps, wallMs: st.wallMs, error: st.error } : null; } catch { return null; }
  });

  // The v4-slice desktop input is pointer-lock OFF: PlayCanvas uses pointer capture,
  // and the host only resumes input after a real pointerdown on the canvas. A synthetic
  // mousemove inside the page is not delivered to that source, so the previous version
  // of this harness measured idle frames. Activate with a real gesture and verify it.
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.up();
  report.inputActive = await page.evaluate(() => !!window.__uw4Slice?.input?.state?.active);
  if (!report.inputActive) report.errors.push('input did not activate after a real pointerdown');
  await page.evaluate(() => {
    window.__q2turnFrames = [];
    const tick = () => { window.__q2turnFrames.push(performance.now()); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });

  const normalize = (v) => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const sample = async (label, turnDuring) => {
    const fromFrames = await page.evaluate(() => window.__q2turnFrames.length);
    const startYaw = await page.evaluate(() => window.__uw4Slice.sim.pose.yaw);
    let endYaw = startYaw;
    if (turnDuring) {
      // Real drag through the ordinary desktop source: pointerdown -> pointermove -> pointerup.
      await page.mouse.move(200, 360);
      await page.mouse.down();
      for (let i = 1; i <= 25; i++) {
        await page.mouse.move(200 + i * 20, 360);
        await page.waitForTimeout(1000 / 60);
      }
      await page.mouse.up();
      endYaw = await page.evaluate(() => window.__uw4Slice.sim.pose.yaw);
    }
    await page.waitForTimeout(3200);
    const series = await page.evaluate((from) => {
      const frames = window.__q2turnFrames.slice(from);
      const gaps = [];
      for (let i = 1; i < frames.length; i++) gaps.push(frames[i] - frames[i - 1]);
      return gaps;
    }, fromFrames);
    const sorted = [...series].sort((a, b) => a - b);
    const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null;
    const sum = sorted.reduce((a, b) => a + b, 0);
    const coveredDegrees = normalize(endYaw - startYaw) * 180 / Math.PI;
    if (turnDuring && coveredDegrees < 90) report.errors.push(label + ': real turn covered only ' + coveredDegrees.toFixed(1) + '°');
    return {
      label, frames: series.length, fps: sum > 0 ? 1000 * series.length / sum : null,
      p50: pct(0.5), p95: pct(0.95), max: sorted.at(-1) ?? null,
      over25: sorted.filter(v => v > 25).length, over50: sorted.filter(v => v > 50).length, over100: sorted.filter(v => v > 100).length,
      coveredDegrees: turnDuring ? coveredDegrees : null, rotated: turnDuring ? coveredDegrees >= 90 : null,
    };
  };

  // First turn is the expensive one: it is the first time the new view set is drawn.
  report.runs.push(await sample('first-turn', true));
  for (let i = 2; i <= sweeps; i++) report.runs.push(await sample('turn-' + i, true));
  report.runs.push(await sample('still', false));
  report.sampler = await page.evaluate(() => { try { const s = window.__uw4Perf.summary(); return { draws: s.draws, mounted: s.world?.mounted, entities: s.world?.sceneEntities, backend: s.backend }; } catch (e) { return { error: String(e) }; } });
} catch (error) {
  report.fatal = String(error);
} finally {
  await browser.close();
  writeFileSync(resolve(out, 'turn-stress.json'), JSON.stringify(report, null, 2));
  console.log('sampler', JSON.stringify(report.sampler));
  for (const r of report.runs) console.log(`${r.label.padEnd(12)} fps ${r.fps?.toFixed(2)} p50 ${r.p50?.toFixed(1)} p95 ${r.p95?.toFixed(1)} max ${r.max?.toFixed(1)} >25 ${r.over25} >50 ${r.over50} >100 ${r.over100}`);
  if (report.fatal) console.log('FATAL', report.fatal);
  if (report.errors.length) console.log('errors', report.errors.slice(0, 3));
  console.log('Evidence', out);
}
