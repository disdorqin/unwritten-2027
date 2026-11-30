import {spawn} from 'node:child_process';
import {mkdirSync, statSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF02-B real-WebGL check for `VariantSwitchController` (not an FPS benchmark).
 *
 * Drives one authoritative state stream (on -> off -> on, a replayed stale
 * sequence and an unknown variant) through the real controller with a real
 * `ThreeRenderPort`, and proves: the shared base never rebuilds, each variant
 * is built and uploaded once, cache hits avoid rebuilds, stale/unknown messages
 * are rejected without touching the screen, and the two states render
 * differently.
 *
 *   node tools/verify-variant-switch.mjs [--out .evidence/engine-perf/pf02b-variant-switch.json]
 *     [--port 5219] [--software]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5219'));
const OUT = value('--out', '.evidence/engine-perf/pf02b-variant-switch.json');
const BASE = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/variant-switch.html`;
const launchArgs = flag('--software')
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=d3d11'];

async function waitForServer(url, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function startServer() {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'tools/voxel-tavern', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  if (!(await waitForServer(BASE))) {
    child.kill();
    throw new Error('vite dev server did not become ready');
  }
  return child;
}

const result = {ok: false, url: BASE, software: flag('--software'), stats: null, checks: {}, pageErrors: [], errors: []};
let server = null;
let browser = null;
try {
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({channel: 'chrome', headless: true, args: launchArgs});

  async function openPage(query) {
    const page = await browser.newPage({viewport: {width: 960, height: 540}});
    page.on('pageerror', (error) => result.pageErrors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') result.pageErrors.push(`console: ${message.text()}`);
    });
    await page.goto(`${BASE}${query}`, {waitUntil: 'domcontentloaded', timeout: 60000});
    await page.waitForFunction(() => window.__variantSwitch?.ready === true, null, {timeout: 60000});
    return page;
  }

  const page = await openPage('');
  await page.waitForTimeout(400);
  const stats = await page.evaluate(() => window.__variantSwitch.stats());
  result.stats = stats;
  mkdirSync(dirname(OUT), {recursive: true});
  await page.screenshot({path: '.evidence/engine-perf/pf02b-variant-on.png'});

  const offPage = await openPage('?stop=off');
  await offPage.waitForTimeout(300);
  const offStats = await offPage.evaluate(() => window.__variantSwitch.stats());
  await offPage.screenshot({path: '.evidence/engine-perf/pf02b-variant-off.png'});

  const journal = stats.journal;
  const step = (name) => journal.find((entry) => entry.step === name);
  const key = Object.keys(stats.buildsByKey)[0] ?? '';
  const slotKey = key.slice(0, key.lastIndexOf('|'));
  const byVariant = (id) => stats.buildsByKey[`${slotKey}|${id}`] ?? 0;

  const checks = {
    pageReady: stats.journal.length > 0,
    noPageErrors: result.pageErrors.length === 0,
    activeOn: stats.active === 'on',
    baseUntouched: stats.baseVisible === true && stats.baseColor === '8d8577',
    buildsOncePerVariant: byVariant('off') === 1 && byVariant('on') === 1,
    buildsTwo: stats.builds === 2,
    uploadsTwo: stats.uploads === 2,
    cacheHitsAfterFirstUpload: stats.cacheHits >= 2,
    switchesFour: stats.switches === 4,
    offRebuiltFromCache: step('off#2')?.rebuilt === false && step('off#2')?.cacheHit === true,
    onRebuiltFromCache: step('on#3')?.rebuilt === false && step('on#3')?.cacheHit === true,
    staleRejected: step('on#1-stale')?.applied === false && step('on#1-stale')?.reason === 'stale-sequence',
    unknownRejected: step('unknown#4')?.applied === false && step('unknown#4')?.reason === 'unknown-variant',
    drawn: stats.frames > 5,
    noGlError: stats.glError === 0,
    offPageActiveOff: offStats.active === 'off',
    offPageNoSwitch: offStats.switches === 1 && offStats.builds === 1,
  };
  result.checks = checks;
  result.offStats = offStats;
  result.ok = Object.values(checks).every(Boolean);

  const onBytes = statSync('.evidence/engine-perf/pf02b-variant-on.png').size;
  const offBytes = statSync('.evidence/engine-perf/pf02b-variant-off.png').size;
  result.checks.screenshotsDiffer = onBytes !== offBytes;
  result.ok = Object.values(result.checks).every(Boolean);

  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  result.errors.push(error instanceof Error ? error.stack ?? error.message : String(error));
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.error(result.errors.at(-1));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server) server.kill();
}
