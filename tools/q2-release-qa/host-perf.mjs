// Q2 real-host perf capture on the one formal 4.0 entry (v4-slice.html).
//
// Reads the host's own FrameSampler through window.__uw4Perf and its own rAF loop for a
// per-frame series, so nothing here measures a proxy: draws, triangles and frame time come
// from the same sampler the host reports. Use against tools/start-j-a02-v4-slice.ts.
//
// Usage:
//   node tools/q2-release-qa/host-perf.mjs --url http://127.0.0.1:8787/ [--out dir]
//     [--prewarm covered] [--backend webgl2] [--steady-ms 60000] [--turns 120]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const flag = name => args.includes('--' + name);

const baseUrl = arg('url', 'http://127.0.0.1:8787/');
const steadyMs = Number(arg('steady-ms', '60000'));
const turns = Number(arg('turns', '120'));
const label = arg('label', 'host');
const out = resolve(arg('out', resolve('artifacts/q2-host-perf', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });

const query = new URLSearchParams();
if (arg('prewarm')) query.set('prewarm', arg('prewarm'));
if (arg('backend')) query.set('backend', arg('backend'));
if (flag('prepare')) query.set('prepare', arg('prepare-value', '1'));
const target = baseUrl + (query.toString() ? '?' + query.toString() : '');

/** Per-frame series captured from the page's own rAF. */
const captureScript = `
window.__q2frames = [];
(() => {
  const push = (t) => {
    window.__q2frames.push(t);
    if (window.__q2frames.length > 200000) window.__q2frames.splice(0, 50000);
    requestAnimationFrame(push);
  };
  requestAnimationFrame(push);
})();
`;

const browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
const report = {
  scope: 'one formal 4.0 entry (v4-slice.html) via tools/start-j-a02-v4-slice.ts',
  label, url: target, localTimeUtc: new Date().toISOString(), steadyMs, turns,
  note: 'frame series from page rAF; draws/triangles from the host FrameSampler. OS/driver caches uncontrolled.',
  phases: [], errors: [],
};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  report.httpErrors = [];
  page.on('response', r => { if (r.status() >= 400 && report.httpErrors.length < 20) report.httpErrors.push({ status: r.status(), url: r.url() }); });

  const started = Date.now();
  await page.goto(target);
  await page.addInitScript(captureScript).catch(() => {});
  await page.evaluate(captureScript);

  // Wait for the host to publish its state, then for the loading cover to clear.
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 180000 });
  const readyAt = Date.now();
  await page.waitForFunction(() => {
    const cover = document.getElementById('loading-cover') || document.querySelector('.loading-cover');
    return !cover || cover.hidden || getComputedStyle(cover).display === 'none';
  }, undefined, { timeout: 180000 }).catch(() => { report.errors.push('loading cover did not clear'); });
  const coverClearedAt = Date.now();
  // The loading cover clears before the first chunk is mounted: measuring from the cover alone
  // records an empty scene as if it were gameplay. Wait for real mounted content, and keep the
  // cover-to-first-content delay as its own number because that gap is visible to the player.
  await page.waitForFunction(() => {
    try { return (window.__uw4Perf.summary().world?.mounted ?? 0) > 0; } catch { return false; }
  }, undefined, { timeout: 180000 }).catch(() => { report.errors.push('no chunk mounted within 180s'); });
  const firstMountedAt = Date.now();
  await page.waitForFunction(() => {
    try { const w = window.__uw4Perf.summary().world; return w && w.mounted >= 3 && w.sceneEntities > 0; } catch { return false; }
  }, undefined, { timeout: 180000 }).catch(() => { report.errors.push('scene did not reach 3 mounted chunks'); });
  const contentSettledAt = Date.now();
  await page.waitForFunction(() => {
    try { return window.__uw4Slice?.sim?.pose?.grounded === true; } catch { return false; }
  }, undefined, { timeout: 60000 }).catch(() => { report.errors.push('pose never became grounded'); });
  const firstPlayableAt = Date.now();

  const summarizeSeries = async (phaseLabel, ms) => {
    const samples = await page.evaluate(async (duration) => {
      const mark = () => window.__q2frames.length;
      const from = mark();
      const t0 = performance.now();
      await new Promise(r => setTimeout(r, duration));
      const frames = window.__q2frames.slice(from);
      const gaps = [];
      for (let i = 1; i < frames.length; i++) gaps.push(frames[i] - frames[i - 1]);
      return { frames: frames.length, gaps, elapsed: performance.now() - t0 };
    }, ms);
    const sorted = [...samples.gaps].sort((a, b) => a - b);
    const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null;
    const sum = sorted.reduce((a, b) => a + b, 0);
    return {
      phase: phaseLabel, frames: samples.frames, elapsedMs: samples.elapsed,
      fps: sum > 0 ? 1000 * samples.frames / sum : null,
      p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: sorted.at(-1) ?? null,
      over25: sorted.filter(v => v > 25).length, over50: sorted.filter(v => v > 50).length,
      over100: sorted.filter(v => v > 100).length,
    };
  };

  report.startupMs = readyAt - started;
  report.coverClearedMs = coverClearedAt - started;
  report.firstMountedMs = firstMountedAt - started;
  report.contentSettledMs = contentSettledAt - started;
  report.coverToContentMs = contentSettledAt - coverClearedAt;
  report.firstPlayableMs = firstPlayableAt - started;
  // The host publishes its covered-prewarm terminal state. Wait for it rather than sampling
  // mid-run, and record 0-step failures separately (they are not an optimisation).
  await page.waitForFunction(() => {
    try {
      const st = window.__uw4Slice?.startupPrewarm;
      return !st || st.status === 'ready' || st.status === 'failed';
    } catch { return true; }
  }, undefined, { timeout: 120000 }).catch(() => { report.errors.push('startupPrewarm did not reach a terminal state'); });
  report.startupPrewarm = await page.evaluate(() => {
    try {
      const st = window.__uw4Slice?.startupPrewarm;
      return st ? { status: st.status, steps: st.steps, wallMs: st.wallMs, error: st.error ?? null } : null;
    } catch (e) { return { error: String(e) }; }
  });

  // Host-reported sampler summary (draws, triangles, streaming, residency).
  report.samplerAfterStartup = await page.evaluate(() => {
    try { return window.__uw4Perf.summary(); } catch (e) { return { error: String(e) }; }
  });

  report.phases.push(await summarizeSeries('steady-60s', steadyMs));

  // Real first turn: drag-look through the ordinary desktop input (no pointer lock
  // in this host, no debug teleport). Drive until the player yaw actually covers a
  // full 360°, sample every frame of that window, and record the measured yaw.
  await page.evaluate(() => window.__uw4Perf.reset?.());
  const turnStart = await page.evaluate(() => ({ yaw: window.__uw4Slice.sim.pose.yaw, frames: window.__q2frames.length }));
  let yaw = turnStart.yaw, drags = 0;
  const normalize = (v) => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  let covered = 0, last = yaw;
  while (covered < Math.PI * 2 - 0.02 && drags < 4) {
    await page.mouse.move(200, 360);
    await page.mouse.down();
    for (let i = 1; i <= 25; i++) {
      await page.mouse.move(200 + i * 20, 360);
      await page.waitForTimeout(1000 / 60);
    }
    await page.mouse.up();
    drags++;
    yaw = await page.evaluate(() => window.__uw4Slice.sim.pose.yaw);
    covered += normalize(yaw - last);
    last = yaw;
    await page.waitForTimeout(120);
  }
  const turnFrames = await page.evaluate((from) => {
    const frames = window.__q2frames.slice(from);
    const gaps = [];
    for (let i = 1; i < frames.length; i++) gaps.push(frames[i] - frames[i - 1]);
    return gaps;
  }, turnStart.frames);
  const turnSorted = [...turnFrames].sort((a, b) => a - b);
  const turnPct = (p) => turnSorted.length ? turnSorted[Math.min(turnSorted.length - 1, Math.ceil(turnSorted.length * p) - 1)] : null;
  const turnSum = turnSorted.reduce((a, b) => a + b, 0);
  report.turn = { startYaw: turnStart.yaw, endYaw: yaw, coveredDegrees: covered * 180 / Math.PI, drags, frames: turnFrames.length };
  report.phases.push({
    phase: 'first-360', frames: turnFrames.length, elapsedMs: turnSum,
    fps: turnSum > 0 ? 1000 * turnFrames.length / turnSum : null,
    p50: turnPct(0.5), p95: turnPct(0.95), p99: turnPct(0.99), max: turnSorted.at(-1) ?? null,
    over25: turnSorted.filter(v => v > 25).length, over50: turnSorted.filter(v => v > 50).length,
    over100: turnSorted.filter(v => v > 100).length,
  });
  report.phases.push(await summarizeSeries('after-turn', 3000));

  report.samplerFinal = await page.evaluate(() => {
    try { return window.__uw4Perf.summary(); } catch (e) { return { error: String(e) }; }
  });
} catch (error) {
  report.fatal = String(error);
} finally {
  await browser.close();
  writeFileSync(resolve(out, 'host-perf.json'), JSON.stringify(report, null, 2));
  const s = report.phases.find(p => p.phase === 'steady-60s');
  console.log('startup', report.startupMs, 'ms; cover', report.coverClearedMs, 'ms');
  if (s) console.log(`steady: fps ${s.fps?.toFixed(2)} p50 ${s.p50?.toFixed(1)} p95 ${s.p95?.toFixed(1)} p99 ${s.p99?.toFixed(1)} max ${s.max?.toFixed(1)} >25 ${s.over25} >50 ${s.over50} >100 ${s.over100}`);
  if (report.errors.length) console.log('errors:', report.errors.slice(0, 5));
  if (report.fatal) console.log('FATAL', report.fatal);
  console.log('Evidence', out);
}
