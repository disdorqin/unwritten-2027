#!/usr/bin/env node
/**
 * FF03 visual/perf gate: three certified vantages × realtime / baked.
 *
 *   node tools/verify-c2-tavern-bake.mjs
 *
 * Starts vite on 5230 (strict), drives the local review page through Playwright,
 * writes 6 screenshots plus a JSON report. Port/browser contention with the
 * captain's run is retried once after 30s; a second failure is reported as an
 * incomplete browser gate instead of silently passing.
 */
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {chromium} from 'playwright';

const ROOT = process.cwd();
const PORT = 5230;
const BASE = `http://127.0.0.1:${PORT}`;
const PAGE = `${BASE}/friend1-c2-tavern-bake-review.html`;
const EVIDENCE = path.join(ROOT, '.evidence', 'engine-perf');
const JSON_PATH = path.join(EVIDENCE, 'ff03-tavern-bake.json');
const VIEWPORT = {width: 1440, height: 900};
const VIEWS = [
  {name: '门口', east: 125, north: 16.0, yaw: 0},
  {name: '吧台', east: 125, north: 20.4, yaw: 0},
  {name: '室内回望', east: 127.2, north: 21.4, yaw: Math.PI},
];
const MODES = ['realtime', 'baked'];
const STABLE_FRAMES = 36;
const TIMED_FRAMES = 120;
const RETRY_DELAY_MS = 30_000;

const report = {
  startedAt: new Date().toISOString(),
  status: 'running',
  base: BASE,
  page: PAGE,
  port: PORT,
  viewport: VIEWPORT,
  modes: {},
  assertions: [],
  pageErrors: [],
  serverExit: null,
  browser: null,
};
const failures = [];
const serverOutput = [];

function log(...args) {
  console.log('[ff03]', ...args);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function portFree() {
  return new Promise(resolve => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(PORT, '127.0.0.1');
  });
}

async function requirePortFree() {
  if (await portFree()) return;
  log(`port ${PORT} is busy; waiting ${RETRY_DELAY_MS / 1000}s for a serial browser run`);
  await sleep(RETRY_DELAY_MS);
  if (await portFree()) return;
  throw new Error(`port ${PORT} is still busy after retry; browser gate cannot start`);
}

function startServer() {
  const child = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    'tools/voxel-tavern',
    '--port', String(PORT),
    '--strictPort',
  ], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout?.on('data', chunk => serverOutput.push(String(chunk)));
  child.stderr?.on('data', chunk => serverOutput.push(String(chunk)));
  child.once('exit', (code, signal) => {
    report.serverExit = {code, signal};
  });
  return child;
}

async function waitForServer(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (report.serverExit) throw new Error(`vite exited early: ${JSON.stringify(report.serverExit)}`);
    try {
      const response = await fetch(PAGE, {cache: 'no-store'});
      if (response.ok) return;
    } catch {
      // server not listening yet
    }
    await sleep(500);
  }
  throw new Error(`vite did not answer ${PAGE} within ${timeoutMs}ms`);
}

async function withServerRetry() {
  await requirePortFree();
  let server = startServer();
  try {
    await waitForServer();
    return server;
  } catch (error) {
    log(`server start failed (${error.message}); retrying once after ${RETRY_DELAY_MS / 1000}s`);
    server.kill();
    await sleep(RETRY_DELAY_MS);
    await requirePortFree();
    server = startServer();
    await waitForServer();
    return server;
  }
}

async function launchBrowser() {
  const options = {channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=d3d11']};
  try {
    return await chromium.launch(options);
  } catch (error) {
    log(`browser launch failed (${error.message}); retrying once after ${RETRY_DELAY_MS / 1000}s`);
    await sleep(RETRY_DELAY_MS);
    return chromium.launch(options);
  }
}

async function waitStable(page, frames = STABLE_FRAMES) {
  await page.evaluate(async count => {
    const api = window.__tavernBake;
    const start = api.state().frames;
    await new Promise(resolve => {
      const check = () => {
        if (api.state().frames - start >= count) resolve();
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  }, frames);
}

function relativeDifference(a, b) {
  return b === 0 ? 1 : Math.abs(a - b) / b;
}

function assertGate(id, passed, detail) {
  report.assertions.push({id, passed, detail});
  if (!passed) failures.push(`${id}: ${detail}`);
  log(`${passed ? 'PASS' : 'FAIL'} ${id} — ${detail}`);
}

function statsSummary(state, brightness, timing) {
  return {
    mode: state.mode,
    frames: state.frames,
    draws: state.draws,
    tris: state.tris,
    pieces: state.pieces,
    realLights: state.realLights,
    instanceColorMeshes: state.instanceColorMeshes,
    averageTint: state.averageTint,
    bakeMs: state.bakeMs,
    lightsRemoved: state.lightsRemoved,
    minTint: state.minTint,
    maxTint: state.maxTint,
    gridCells: state.gridCells,
    siteCertified: state.siteCertified,
    averageLuminance: brightness.averageLuminance,
    meanRgb: brightness.meanRgb,
    histogram: brightness.histogram,
    sampleCount: brightness.sampleCount,
    timing,
  };
}

function frameTimingOf(mode, index) {
  return report.modes?.[mode]?.views?.[index]?.timing;
}

async function main() {
  mkdirSync(EVIDENCE, {recursive: true});
  const server = await withServerRetry();
  let browser;
  try {
    browser = await launchBrowser();
    report.browser = {channel: 'chrome', headless: true, version: browser.version()};
    const context = await browser.newContext({viewport: VIEWPORT, deviceScaleFactor: 1});
    const page = await context.newPage();
    page.on('pageerror', error => {
      report.pageErrors.push(String(error));
      log('pageerror:', error);
    });
    page.on('console', message => {
      if (message.type() === 'error') log('console.error:', message.text());
    });

    await page.goto(PAGE, {waitUntil: 'load', timeout: 45_000});
    await page.waitForFunction(() => window.__tavernBakeReady === true, null, {timeout: 45_000});
    await page.waitForFunction(() => {
      const state = window.__tavernBake.state();
      return state.draws > 0 && state.tris > 0 && state.frames > 0;
    }, null, {timeout: 30_000});

    for (const mode of MODES) {
      report.modes[mode] = {views: []};
    }

    for (let index = 0; index < VIEWS.length; index += 1) {
      const view = VIEWS[index];
      for (const mode of MODES) {
        await page.evaluate(index => window.__tavernBake.setView(index), index);
        await page.evaluate(mode => window.__tavernBake.setMode(mode), mode);
        await waitStable(page, STABLE_FRAMES);

        const stateBefore = await page.evaluate(() => window.__tavernBake.state());
        const screenshotPath = path.join(EVIDENCE, `ff03-${mode}-${index}-${view.name}.png`);
        await page.screenshot({path: screenshotPath, type: 'png'});
        const brightness = await page.evaluate(() => window.__tavernBake.measure());
        const timing = await page.evaluate(count => window.__tavernBake.benchmarkFrames(count), TIMED_FRAMES);
        const state = await page.evaluate(() => window.__tavernBake.state());
        const record = {
          ...statsSummary(state, brightness, timing),
          view: view.name,
          screenshot: path.relative(ROOT, screenshotPath).replaceAll('\\', '/'),
          framesBeforeShot: stateBefore.frames,
        };
        report.modes[mode].views.push(record);
        log(`${mode} ${view.name}: draws=${state.draws} tris=${state.tris} realLights=${state.realLights} ` +
          `colorMeshes=${state.instanceColorMeshes} luminance=${brightness.averageLuminance.toFixed(2)} ` +
          `p95=${timing.p95.toFixed(2)}ms`);
      }
    }

    const realtime = report.modes.realtime.views;
    const baked = report.modes.baked.views;
    for (let index = 0; index < VIEWS.length; index += 1) {
      const r = realtime[index];
      const b = baked[index];
      const view = VIEWS[index].name;
      assertGate(`baked-real-lights-${index}`,
        b.realLights === 0 && b.lightsRemoved === 2,
        `${view}: baked realLights=${b.realLights}, lightsRemoved=${b.lightsRemoved}`);
      assertGate(`baked-instance-color-meshes-${index}`,
        b.instanceColorMeshes >= 9,
        `${view}: instanceColorMeshes=${b.instanceColorMeshes}`);
      assertGate(`realtime-lights-${index}`,
        r.realLights === 2 && r.instanceColorMeshes === 0,
        `${view}: realLights=${r.realLights}, instanceColorMeshes=${r.instanceColorMeshes}`);
      const brightnessDelta = relativeDifference(b.averageLuminance, r.averageLuminance);
      assertGate(`brightness-${index}`, brightnessDelta <= .25,
        `${view}: realtime=${r.averageLuminance.toFixed(2)}, baked=${b.averageLuminance.toFixed(2)}, delta=${(brightnessDelta * 100).toFixed(1)}%`);
      const p95Delta = relativeDifference(b.timing.p95, r.timing.p95);
      assertGate(`p95-${index}`, b.timing.p95 <= r.timing.p95 * 1.10,
        `${view}: realtime=${r.timing.p95.toFixed(2)}ms, baked=${b.timing.p95.toFixed(2)}ms, delta=${(p95Delta * 100).toFixed(1)}%`);
      assertGate(`render-payload-${index}`,
        b.draws > 0 && b.tris > 0 && b.sampleCount > 0 && b.averageLuminance > 1,
        `${view}: draws=${b.draws}, tris=${b.tris}, samples=${b.sampleCount}, luminance=${b.averageLuminance.toFixed(2)}`);
    }

    const allDelta = VIEWS.map((_, index) => relativeDifference(
      baked[index].averageLuminance,
      realtime[index].averageLuminance,
    ));
    assertGate('brightness-all-views', allDelta.every(delta => delta <= .25),
      allDelta.map((delta, index) => `${VIEWS[index].name}=${(delta * 100).toFixed(1)}%`).join(', '));
    assertGate('p95-all-views',
      VIEWS.every((_, index) => baked[index].timing.p95 <= realtime[index].timing.p95 * 1.10),
      VIEWS.map((view, index) => `${view.name}=${baked[index].timing.p95.toFixed(2)}/${realtime[index].timing.p95.toFixed(2)}ms`).join(', '));
    assertGate('page-errors', report.pageErrors.length === 0, report.pageErrors.join(' | ') || 'none');

    report.realtimeBakedTable = VIEWS.map((view, index) => ({
      view: view.name,
      realtime: {
        luminance: realtime[index].averageLuminance,
        p95: realtime[index].timing.p95,
        draws: realtime[index].draws,
        tris: realtime[index].tris,
      },
      baked: {
        luminance: baked[index].averageLuminance,
        p95: baked[index].timing.p95,
        draws: baked[index].draws,
        tris: baked[index].tris,
      },
    }));
    report.status = failures.length === 0 ? 'passed' : 'failed';
    report.finishedAt = new Date().toISOString();
    writeFileSync(JSON_PATH, `${JSON.stringify(report, null, 2)}\n`);
    log(`report: ${JSON_PATH}`);
    if (failures.length > 0) throw new Error(`FF03 gate failed:\n${failures.join('\n')}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
    await sleep(500);
    report.serverOutput = serverOutput.join('').slice(-8000);
    if (report.status === 'running') {
      report.status = 'incomplete';
      report.error = 'browser gate did not complete';
      report.finishedAt = new Date().toISOString();
      writeFileSync(JSON_PATH, `${JSON.stringify(report, null, 2)}\n`);
    }
  }
}

main().then(() => {
  log('done');
  process.exit(0);
}).catch(error => {
  console.error('[ff03] FAILED:', error);
  report.status = report.status === 'passed' ? 'passed' : 'failed';
  report.error = String(error?.stack || error);
  report.finishedAt = new Date().toISOString();
  try {
    mkdirSync(EVIDENCE, {recursive: true});
    writeFileSync(JSON_PATH, `${JSON.stringify(report, null, 2)}\n`);
  } catch {}
  process.exit(1);
});
