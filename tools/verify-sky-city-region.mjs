import {spawn} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF05 functional evidence for the sky city, a non-surface viewer host.
 *
 * The page mounts the real `mountSkyCityHost` at its surveyed approach site,
 * shows the full tier, then runs the same `compileStaticWorld` used elsewhere
 * and renders once before and once after applying the proxies. The reported
 * draw/triangle numbers are real `renderer.info` values, not plan counts.
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5221'));
const OUT = value('--out', '.evidence/engine-perf/pf05-sky-city-region.json');
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/sky-city-region.html`;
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
  if (!(await waitForServer(URL_UNDER_TEST))) {
    child.kill();
    throw new Error('vite dev server did not become ready');
  }
  return child;
}

const result = {ok: false, url: URL_UNDER_TEST, software: flag('--software'), stats: null, checks: {}, errors: [], pageErrors: [], consoleErrors: []};

const server = await startServer();
const browser = await chromium.launch({channel: flag('--software') ? undefined : 'chrome', headless: true, args: launchArgs});
try {
  const page = await browser.newPage({viewport: {width: 960, height: 540}, deviceScaleFactor: 1});
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon/i.test(message.text())) consoleErrors.push(message.text());
  });
  await page.goto(URL_UNDER_TEST, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__skyCityRegion?.ready === true || Boolean(window.__skyCityRegion?.error), null, {timeout: 60000});
  const loaded = await page.evaluate(() => ({
    ready: window.__skyCityRegion?.ready === true,
    stats: window.__skyCityRegion?.stats ?? null,
    error: window.__skyCityRegion?.error ?? null,
  }));
  const shot = `${OUT.replace(/\.json$/i, '')}.png`;
  await mkdirSync(dirname(shot), {recursive: true});
  await page.screenshot({path: shot});
  // Dream/empty is the sky-city host's discrete presentation state. The switch
  // only exists once the candidate host patch is applied; without it the page
  // still measures the compile result and the bridge check is skipped.
  const dream = await page.evaluate(() => {
    const bridge = window.__skyCityRegion;
    const supported = bridge?.dreamSupported === true && typeof bridge.setDream === 'function';
    if (!supported) return {supported: false, before: null, after: null};
    const before = typeof bridge.frameCost === 'function' ? bridge.frameCost() : null;
    const toggled = bridge.setDream(true) === true;
    const after = typeof bridge.frameCost === 'function' ? bridge.frameCost() : null;
    bridge.setDream(false);
    return {supported: toggled, before, after};
  });
  const dreamShot = `${OUT.replace(/\.json$/i, '')}-dream.png`;
  if (dream.supported) await page.screenshot({path: dreamShot});
  await page.close();

  const stats = loaded.stats;
  const checks = {
    pageReady: loaded.ready && loaded.error === null,
    noPageErrors: pageErrors.length === 0 && consoleErrors.length === 0,
    fullTier: stats ? stats.tier === 'full' : false,
    sceneNotEmpty: stats ? stats.sceneMeshes >= 100 : false,
    compiledSomething: stats ? stats.chunks > 0 && stats.candidates > 0 : false,
    drawsDropped: stats ? stats.callsAfter < stats.callsBefore : false,
    trianglesPreserved: stats ? stats.trianglesAfter >= stats.trianglesBefore * 0.98 : false,
    maskedSources: stats ? stats.masked > 0 : false,
    assetsDescribed: stats ? stats.assetParts >= 100 : false,
    assetsRegistered: stats ? stats.assetRegistered === stats.assetParts : false,
    assetKindsCovered: stats ? (stats.assetKinds.static ?? 0) > 0 && (stats.assetKinds.instance ?? 0) > 0 : false,
    noGlError: stats ? stats.glError === 0 : false,
    dreamBridge: flag('--require-dream') ? dream.supported : true,
  };
  const ok = Object.values(checks).every(Boolean);
  result.stats = stats;
  result.dream = dream;
  result.dreamScreenshot = dream.supported ? dreamShot : null;
  result.checks = checks;
  result.pageErrors = pageErrors;
  result.consoleErrors = consoleErrors;
  result.screenshot = shot;
  result.ok = ok;
  for (const [name, pass] of Object.entries(checks)) if (!pass) result.errors.push(`check failed: ${name}`);
} catch (error) {
  result.errors.push(error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
  server.kill();
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
if (!result.ok) {
  console.error('SKY CITY REGION CHECK FAIL');
  console.error(JSON.stringify({errors: result.errors, pageErrors: result.pageErrors, consoleErrors: result.consoleErrors}, null, 2));
  process.exitCode = 1;
} else {
  const stats = result.stats;
  console.log(
    `SKY CITY REGION PASS tier=${stats.tier} meshes=${stats.sceneMeshes} candidates=${stats.candidates} chunks=${stats.chunks} ` +
      `calls ${stats.callsBefore}->${stats.callsAfter} tris ${stats.trianglesBefore}->${stats.trianglesAfter} ` +
      `masked=${stats.masked} compile=${stats.compileMs.toFixed(1)}ms`,
  );
}
