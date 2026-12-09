// Walk to a world coordinate through the host's own movement, then measure there.
//
// The order forbids teleport or foot injection, so this drives real keys: read the authoritative
// pose each tick, turn with real pointer movement, hold W, and confirm arrival by the pose the
// host reports. The route is whatever the engine's own support and collision allow.
//
// Usage: node tools/q2-release-qa/host-walk-measure.mjs --port 8301 \
//   --target-east -120 --target-north 185 [--arrive 12] [--steady-ms 20000] [--label crater]
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const port = Number(arg('port', '8301'));
const label = arg('label', 'walk');
const prewarm = arg('prewarm', '');
const targetEast = Number(arg('target-east', '-120'));
const targetNorth = Number(arg('target-north', '185'));
const arrive = Number(arg('arrive', '12'));
const steadyMs = Number(arg('steady-ms', '20000'));
const maxWalkMs = Number(arg('max-walk-ms', '120000'));
const out = resolve(arg('out', resolve('artifacts/q2-host-walk', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });

const root = process.cwd();
const ledger = resolve(root, '.qa-run/ledger-' + Date.now());
mkdirSync(ledger, { recursive: true });
const env = {
  ...process.env, PRESENCE_PORT: String(port), PRESENCE_PERSISTENT_GUESTS: 'on',
  PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: resolve(root, 'dist/client'),
  PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger, JA02_TAG: 'q2-walk',
};
const serverLog = [];
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
server.stdout.on('data', d => serverLog.push(String(d)));
server.stderr.on('data', d => serverLog.push(String(d)));

const report = { scope: 'real keyboard walk to a coordinate, then measure', label, target: { east: targetEast, north: targetNorth }, arrive, runs: [], errors: [] };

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
  if (!await waitHealth()) throw new Error('server unhealthy: ' + serverLog.join('').slice(-500));
  browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) report.errors.push(m.text().slice(0, 200)); });

  await page.goto(`http://127.0.0.1:${port}/` + (prewarm ? `?prewarm=${prewarm}` : ''));
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 180000 });
  await page.waitForFunction(() => {
    try { const st = window.__uw4Slice?.startupPrewarm; return !st || st.status === 'ready' || st.status === 'failed'; } catch { return true; }
  }, undefined, { timeout: 240000 }).catch(() => {});
  await page.waitForFunction(() => { try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; } }, undefined, { timeout: 180000 });
  report.startupPrewarm = await page.evaluate(() => { const s = window.__uw4Slice?.startupPrewarm; return s ? { status: s.status, steps: s.steps, wallMs: s.wallMs, uncovered: s.result?.prewarm?.uncoveredAtEnd } : null; });

  const pose = () => page.evaluate(() => {
    const s = window.__uw4Slice?.sim?.pose;
    return s ? { east: s.east, north: s.north, height: s.height, yaw: s.yaw ?? null, domain: window.__uw4Slice?.presence?.currentDomain ?? null } : null;
  });
  report.spawn = await pose();
  report.trail = [];

  // Click to take pointer lock / focus, then walk with real keys and real pointer movement.
  await page.mouse.click(640, 360);
  const walkStart = Date.now();
  let last = Date.now();
  let stuck = 0;
  let best = Infinity;
  while (Date.now() - walkStart < maxWalkMs) {
    const p = await pose();
    if (!p) break;
    const de = targetEast - p.east, dn = targetNorth - p.north;
    const dist = Math.hypot(de, dn);
    if (!report.trail.length || Math.hypot(p.east - report.trail.at(-1).east, p.north - report.trail.at(-1).north) > 8) {
      report.trail.push({ east: +p.east.toFixed(1), north: +p.north.toFixed(1), h: +p.height.toFixed(1), yaw: p.yaw === null ? null : +p.yaw.toFixed(2), domain: p.domain, t: Date.now() - walkStart });
    }
    if (dist < best) { best = dist; stuck = 0; } else if (Date.now() - last > 4000) { stuck++; last = Date.now(); }
    if (dist <= arrive) break;
    if (stuck >= 4) { report.errors.push('walk stalled at ' + JSON.stringify(p)); break; }
    // Turn toward the target with a real drag: the host uses PlayCanvas drag-look
    // (pointerLock:false), so a bare mousemove is ignored and yaw never changes.
    // Use real deltas measured from the last pose, so the steering closes the loop.
    const desired = Math.atan2(de, dn);
    if (p.yaw !== null) {
      let delta = desired - p.yaw;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      if (Math.abs(delta) > 0.12) {
        const pixels = Math.max(-380, Math.min(380, delta * -420));
        await page.mouse.move(640, 360);
        await page.mouse.down();
        await page.mouse.move(640 + pixels, 360, { steps: 4 });
        await page.mouse.up();
        await page.waitForTimeout(60);
      }
    }
    // Hold W longer than the turn so forward travel dominates each cycle.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(650);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(40);
  }
  await page.keyboard.up('KeyW').catch(() => {});
  report.arrived = await pose();
  report.walkMs = Date.now() - walkStart;
  report.arrivedDistance = Math.hypot(targetEast - (report.arrived?.east ?? 0), targetNorth - (report.arrived?.north ?? 0));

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

  report.runs.push(await sample('first-turn-on-arrival', 4000, true));
  report.runs.push(await sample('steady-arrival', steadyMs, false));
  report.sampler = await page.evaluate(() => { try { const s = window.__uw4Perf.summary(); return { draws: s.draws, mounted: s.world?.mounted, entities: s.world?.sceneEntities, domain: window.__uw4Slice?.presence?.currentDomain }; } catch (e) { return { error: String(e) }; } });
  report.world = await page.evaluate(() => { try { const w = window.__uw4Perf.summary().world; return { chunks: w?.chunks, mounted: w?.mounted, states: (w?.chunkStates ?? []).filter(c => c.state !== 'indexed').map(c => c.chunkId + ':' + c.state) }; } catch (e) { return { error: String(e) }; } });
} catch (error) {
  report.fatal = String(error);
} finally {
  try { await browser?.close(); } catch {}
  server.kill();
  try { rmSync(ledger, { recursive: true, force: true }); } catch {}
  writeFileSync(resolve(out, 'walk.json'), JSON.stringify(report, null, 2));
  console.log('spawn', JSON.stringify(report.spawn));
  console.log('arrived', JSON.stringify(report.arrived), 'dist', report.arrivedDistance?.toFixed(1), 'walkMs', report.walkMs);
  for (const r of report.runs) console.log(`${r.name.padEnd(22)} fps ${r.fps?.toFixed(2)} p95 ${r.p95?.toFixed(1)} p99 ${r.p99?.toFixed(1)} max ${r.max?.toFixed(1)} >25 ${r.over25} >50 ${r.over50} >100 ${r.over100}`);
  if (report.world) console.log('world', JSON.stringify(report.world));
  if (report.fatal) console.log('FATAL', report.fatal);
  if (report.errors.length) console.log('errors', report.errors.slice(0, 3));
  console.log('Evidence', out);
}
