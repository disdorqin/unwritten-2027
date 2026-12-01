import {spawn} from 'node:child_process';
import {mkdirSync, statSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF04-B real-WebGL functional check (not an FPS benchmark).
 *
 * One fixed lamp, two lighting paths on the same room:
 *  - `?mode=realtime` keeps the shadow-casting point light,
 *  - `?mode=baked` removes it and swaps in the baked lightmap + UV1.
 *
 * The verifier proves the atlas received light (CPU histogram of the baked
 * texels), that every planar surface got UV1 and a lightmap material, and that
 * the realtime path still has its point light and shadow map. It does not
 * compare frame times and does not claim the lightmap looks identical.
 *
 *   node tools/verify-mesh-lightmap.mjs [--out .evidence/engine-perf/pf04b-mesh-lightmap.json]
 *     [--port 5220] [--software]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5220'));
const OUT = value('--out', '.evidence/engine-perf/pf04b-mesh-lightmap.json');
const SHOT_BAKED = '.evidence/engine-perf/pf04b-lightmap-baked.png';
const SHOT_REALTIME = '.evidence/engine-perf/pf04b-lightmap-realtime.png';
const launchArgs = flag('--software')
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=d3d11'];
const urlFor = (mode) => `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/mesh-lightmap.html?mode=${mode}`;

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
  if (!(await waitForServer(urlFor('baked')))) {
    child.kill();
    throw new Error('vite dev server did not become ready');
  }
  return child;
}

async function readMode(browser, mode, shot) {
  const page = await browser.newPage({viewport: {width: 960, height: 540}});
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('favicon')) pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto(urlFor(mode), {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(
    () => window.__meshLightmap?.ready === true || typeof window.__meshLightmap?.error === 'string',
    null,
    {timeout: 120000},
  );
  const runtime = await page.evaluate(() => window.__meshLightmap);
  await page.screenshot({path: shot});
  await page.close();
  if (runtime?.error) throw new Error(`${mode}: ${runtime.error}`);
  if (!runtime?.stats) throw new Error(`${mode}: no runtime stats`);
  return {stats: runtime.stats, pageErrors};
}

const result = {
  ok: false,
  url: {baked: urlFor('baked'), realtime: urlFor('realtime')},
  software: flag('--software'),
  baked: null,
  realtime: null,
  checks: {},
  pageErrors: [],
  errors: [],
};
let server = null;
let browser = null;
try {
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({channel: 'chrome', headless: true, args: launchArgs});
  const baked = await readMode(browser, 'baked', SHOT_BAKED);
  const realtime = await readMode(browser, 'realtime', SHOT_REALTIME);
  result.baked = baked.stats;
  result.realtime = realtime.stats;
  result.pageErrors = [...baked.pageErrors, ...realtime.pageErrors];
  const checks = result.checks;
  checks.noPageErrors = result.pageErrors.length === 0;
  checks.bakedRoomFullyLightmapped = baked.stats.lightmappedMeshes === baked.stats.meshes && baked.stats.meshes >= 6;
  checks.bakedRoomHasUv1 = baked.stats.uv1Meshes === baked.stats.meshes;
  checks.bakedRemovesPointLight = baked.stats.pointLights === 0 && baked.stats.shadowCastingLights === 0;
  checks.realtimeKeepsPointLight = realtime.stats.pointLights === 1 && realtime.stats.shadowCastingLights === 1;
  checks.realtimeHasNoLightmap = realtime.stats.lightmappedMeshes === 0;
  checks.bothRender = baked.stats.draws >= 6 && realtime.stats.draws >= 6 && baked.stats.triangles > 0;
  checks.bothGlErrorFree = baked.stats.glError === 0 && realtime.stats.glError === 0;
  checks.noUnsupportedSurfaces = baked.stats.unsupported.length === 0;
  checks.noAtlasOverflow = baked.stats.overflow.length === 0;
  checks.atlasReceivedLight = baked.stats.atlasLitTexels > 500 && baked.stats.atlasMaxChannel >= 180;
  checks.occlusionWorked = baked.stats.occluded > 50 && baked.stats.occluded < baked.stats.texels;
  checks.bakeWithinBudget = baked.stats.bakeMs > 0 && baked.stats.bakeMs < 8000;
  checks.screenshotsDiffer = statSync(SHOT_BAKED).size !== statSync(SHOT_REALTIME).size;
  result.ok = Object.values(checks).every(Boolean);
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
  console.error('MESH LIGHTMAP RUNTIME CHECK FAIL');
  process.exitCode = 1;
} else {
  console.log('MESH LIGHTMAP RUNTIME CHECK PASS (functional WebGL evidence only, not FPS)');
}
