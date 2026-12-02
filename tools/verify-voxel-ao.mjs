import {spawn} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF04-A real-WebGL functional check (not an FPS benchmark).
 *
 * Renders two identical voxel rooms through the AO pipeline: the left room is
 * baked with `bakeVertexAo` (floor corners darkened), the right room keeps flat
 * white vertex colors. The page reads back luminance at a wall/floor junction
 * and at an open floor centre in both rooms, proving that AO is visible in a
 * real frame and that the control room stays even.
 *
 *   node tools/verify-voxel-ao.mjs [--out .evidence/engine-perf/pf04a-voxel-ao.json]
 *     [--port 5214] [--software]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5214'));
const OUT = value('--out', '.evidence/engine-perf/pf04a-voxel-ao.json');
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/voxel-ao.html`;
const SHOT = '.evidence/engine-perf/pf04a-voxel-ao.png';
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

const result = {ok: false, url: URL_UNDER_TEST, software: flag('--software'), stats: null, checks: {}, pageErrors: [], errors: []};
let server = null;
let browser = null;
try {
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({channel: 'chrome', headless: true, args: launchArgs});
  const page = await browser.newPage({viewport: {width: 960, height: 540}});
  page.on('pageerror', (error) => result.pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') result.pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto(URL_UNDER_TEST, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(
    () => window.__voxelAo?.ready === true || typeof window.__voxelAo?.error === 'string',
    null,
    {timeout: 60000},
  );
  const runtime = await page.evaluate(() => window.__voxelAo);
  if (runtime?.error) throw new Error(runtime.error);
  const stats = runtime?.stats;
  if (!stats) throw new Error('no runtime stats');
  result.stats = stats;
  await page.screenshot({path: SHOT});
  const checks = result.checks;
  checks.noPageErrors = result.pageErrors.length === 0;
  checks.geometryBuilt = stats.quads > 100 && stats.vertices === stats.quads * 4;
  checks.drawsIssued = stats.draws >= 1 && stats.triangles > 0;
  checks.noGlError = stats.glError === 0;
  checks.aoDarkensCorner = stats.aoCorner < stats.aoCenter * 0.9;
  checks.flatRoomStaysEven = stats.flatCenter > 0 && Math.abs(stats.flatCorner - stats.flatCenter) / stats.flatCenter < 0.2;
  checks.bakeIsFast = stats.bakeMs < 2000;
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
  console.error('VOXEL AO RUNTIME CHECK FAIL');
  process.exitCode = 1;
} else {
  console.log('VOXEL AO RUNTIME CHECK PASS (functional WebGL evidence only, not FPS)');
}

