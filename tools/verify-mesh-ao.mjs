import {spawn} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF04-B real-WebGL functional check (not an FPS benchmark).
 *
 * Two identical non-voxel rooms: the left one is baked with per-vertex
 * hemisphere AO (`bakeMeshAmbientOcclusion`), the right one is a flat control.
 * The page reads back luminance near the floor/wall junction and on open floor
 * in both rooms, proving contact darkening is visible and the control is even.
 *
 *   node tools/verify-mesh-ao.mjs [--out .evidence/engine-perf/pf04b-mesh-ao.json]
 *     [--port 5215] [--software]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5215'));
const OUT = value('--out', '.evidence/engine-perf/pf04b-mesh-ao.json');
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/mesh-ao.html`;
const SHOT = '.evidence/engine-perf/pf04b-mesh-ao.png';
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

const relative = (a, b) => (b === 0 ? 1 : Math.abs(a - b) / b);
const result = {ok: false, url: URL_UNDER_TEST, software: flag('--software'), stats: null, checks: {}, pageErrors: [], errors: []};
let server = null;
let browser = null;
try {
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({channel: 'chrome', headless: true, args: launchArgs});
  const page = await browser.newPage({viewport: {width: 960, height: 540}});
  page.on('pageerror', (error) => result.pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('favicon')) result.pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto(URL_UNDER_TEST, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(
    () => window.__meshAo?.ready === true || typeof window.__meshAo?.error === 'string',
    null,
    {timeout: 120000},
  );
  const runtime = await page.evaluate(() => window.__meshAo);
  if (runtime?.error) throw new Error(runtime.error);
  const stats = runtime?.stats;
  if (!stats) throw new Error('no runtime stats');
  result.stats = stats;
  await page.screenshot({path: SHOT});
  const checks = result.checks;
  checks.noPageErrors = result.pageErrors.length === 0;
  checks.bakedWholeRoom = stats.bakedMeshes === 5 && stats.bakedVertices > 100;
  checks.drawsIssued = stats.draws >= 1 && stats.triangles > 0;
  checks.noGlError = stats.glError === 0;
  checks.floorContactDarkens = stats.aoFloorNear < stats.aoFloorOpen * 0.92;
  checks.wallContactDarkens = stats.aoWallBottom < stats.aoWallTop * 0.92;
  checks.flatRoomStaysEven = relative(stats.flatFloorNear, stats.flatFloorOpen) < 0.03 && relative(stats.flatWallBottom, stats.flatWallTop) < 0.03;
  checks.bakeWithinBudget = stats.bakeMs < 20000;
  result.ok = Object.values(checks).every(Boolean);
  result.checks = checks;
} catch (error) {
  result.errors.push(error instanceof Error ? error.message : String(error));
} finally {
  try {
    await browser?.close();
  } catch {
    // best effort
  }
  server?.kill();
}

mkdirSync(dirname(OUT), {recursive: true});
writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify(result, null, 2));
if (!result.ok) {
  console.error('MESH AO RUNTIME CHECK FAIL');
  process.exitCode = 1;
} else {
  console.log('MESH AO RUNTIME CHECK PASS (functional WebGL evidence only, not FPS)');
}
