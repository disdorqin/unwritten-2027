// Orchestrate one real-host measurement: spawn the formal J-A02 v4-slice server, wait for
// health, drive a real browser, then shut everything down.
//
// The server needs an isolated ledger and an isolated port, and a leftover instance holds a
// lock file that makes the next start fail. Owning the whole lifecycle here avoids that class
// of problem and keeps one measurement self-contained.
//
// Usage: node tools/q2-release-qa/host-measure.mjs --port 8301 --label x [--prewarm covered]
//   [--steady-ms 20000] [--sweeps 4] [--out dir]
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const port = Number(arg('port', '8301'));
const label = arg('label', 'host');
const prewarm = arg('prewarm', '');
const steadyMs = Number(arg('steady-ms', '20000'));
const sweeps = Number(arg('sweeps', '4'));
const out = resolve(arg('out', resolve('artifacts/q2-host-measure', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });

const root = process.cwd();
const ledger = resolve(root, '.qa-run/ledger-' + Date.now());
mkdirSync(ledger, { recursive: true });

const env = {
  ...process.env,
  PRESENCE_PORT: String(port),
  PRESENCE_PERSISTENT_GUESTS: 'on',
  PRESENCE_UNIFIED_DOMAINS: 'on',
  PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: resolve(root, 'dist/client'),
  PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger,
  JA02_TAG: 'q2-measure',
};
const serverLog = [];
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
server.stdout.on('data', d => serverLog.push(String(d)));
server.stderr.on('data', d => serverLog.push(String(d)));

const report = { scope: 'formal v4-slice entry, self-orchestrated', label, port, prewarm, steadyMs, sweeps, runs: [], errors: [] };
const waitHealth = async () => {
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    try { const r = await fetch(`http://127.0.0.1:${port}/healthz`); if (r.ok) return true; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
};

let browser;
try {
  if (!await waitHealth()) throw new Error('server did not become healthy: ' + serverLog.join('').slice(-800));
  browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) report.errors.push(m.text().slice(0, 200)); });

  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/` + (prewarm ? `?prewarm=${prewarm}` : ''));
  await page.waitForFunction(() => window.__uw4Perf, undefined, { timeout: 180000 });
  const perfAt = Date.now();
  // Prewarm terminal state, if any. Never credit a win without it.
  await page.waitForFunction(() => {
    try { const st = window.__uw4Slice?.startupPrewarm; return !st || st.status === 'ready' || st.status === 'failed'; } catch { return true; }
  }, undefined, { timeout: 240000 }).catch(() => {});
  const prewarmDoneAt = Date.now();
  report.startupPrewarm = await page.evaluate(() => {
    const s = window.__uw4Slice?.startupPrewarm;
    return s ? { status: s.status, steps: s.steps, wallMs: s.wallMs, error: s.error,
      groups: s.result?.prewarm?.groups, absorbed: s.result?.prewarm?.absorbedGroups,
      uncovered: s.result?.prewarm?.uncoveredAtEnd, ready: s.result?.ready, drainMs: s.result?.finalDrain?.ms } : null;
  });
  report.uw4PerfMs = perfAt - t0;
  report.prewarmSettledMs = prewarmDoneAt - t0;

  // Mounted content, not a cleared cover.
  await page.waitForFunction(() => { try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; } }, undefined, { timeout: 180000 }).catch(() => { report.errors.push('did not reach 3 mounted chunks'); });
  report.mountedAtMs = Date.now() - t0;

  const sample = async (name, ms, turn) => {
    const series = await page.evaluate(async ({ duration, doTurn }) => {
      const gaps = []; let last = performance.now(); const end = last + duration;
      const tick = () => { const now = performance.now(); gaps.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      if (doTurn) for (let i = 0; i < 90; i++) { window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 0, bubbles: true })); await new Promise(r => setTimeout(r, 1000 / 60)); }
      await new Promise(r => setTimeout(r, duration + 200));
      return gaps;
    }, { duration: ms, doTurn: turn });
    const sorted = [...series].sort((a, b) => a - b);
    const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null;
    const sum = sorted.reduce((a, b) => a + b, 0);
    return { name, frames: series.length, fps: sum > 0 ? 1000 * series.length / sum : null,
      p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: sorted.at(-1) ?? null,
      over25: sorted.filter(v => v > 25).length, over50: sorted.filter(v => v > 50).length, over100: sorted.filter(v => v > 100).length };
  };

  report.runs.push(await sample('first-turn', 3000, true));
  for (let i = 2; i <= sweeps; i++) report.runs.push(await sample('turn-' + i, 3000, true));
  report.runs.push(await sample('steady', steadyMs, false));
  report.sampler = await page.evaluate(() => { try { const s = window.__uw4Perf.summary(); return { draws: s.draws, mounted: s.world?.mounted, entities: s.world?.sceneEntities, colliders: s.world?.colliders, backend: s.backend, residency: s.residency, streaming: s.streaming }; } catch (e) { return { error: String(e) }; } });
} catch (error) {
  report.fatal = String(error);
} finally {
  try { await browser?.close(); } catch {}
  server.kill();
  try { rmSync(ledger, { recursive: true, force: true }); } catch {}
  writeFileSync(resolve(out, 'measure.json'), JSON.stringify(report, null, 2));
  console.log('prewarm', JSON.stringify(report.startupPrewarm));
  for (const r of report.runs) console.log(`${r.name.padEnd(12)} fps ${r.fps?.toFixed(2)} p50 ${r.p50?.toFixed(1)} p95 ${r.p95?.toFixed(1)} p99 ${r.p99?.toFixed(1)} max ${r.max?.toFixed(1)} >25 ${r.over25} >50 ${r.over50} >100 ${r.over100}`);
  if (report.sampler) console.log('sampler', JSON.stringify({ draws: report.sampler.draws, mounted: report.sampler.mounted, entities: report.sampler.entities }));
  if (report.fatal) console.log('FATAL', report.fatal);
  if (report.errors.length) console.log('errors', report.errors.slice(0, 3));
  console.log('Evidence', out);
}
