import {spawn} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF06 real-WebGL functional check (not an FPS benchmark).
 *
 * Loads the offline-built derived pack in a real browser and proves: no static
 * compiler runs at runtime, geometry arrives from bytes, the revision matches
 * the manifest that produced the pack, AO vertex colors survived, and the scene
 * actually draws.
 *
 *   node tools/verify-static-pack.mjs [--out .evidence/engine-perf/pf06-static-pack.json]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5216'));
const OUT = value('--out', '.evidence/engine-perf/pf06-static-pack.json');
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/static-pack.html`;
const MANIFEST_PATH = 'assets-source/static-packs/town-demo.manifest.json';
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

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const result = {ok: false, url: URL_UNDER_TEST, software: flag('--software'), stats: null, expected: {revision: manifest.revision, chunks: manifest.stats.chunks}, checks: {}, pageErrors: [], errors: []};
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
    () => window.__staticPack?.ready === true || typeof window.__staticPack?.error === 'string',
    null,
    {timeout: 60000},
  );
  const runtime = await page.evaluate(() => window.__staticPack);
  if (runtime?.error) throw new Error(runtime.error);
  const stats = runtime?.stats;
  if (!stats) throw new Error('no runtime stats');
  result.stats = stats;
  await page.screenshot({path: '.evidence/engine-perf/pf06-static-pack.png'});
  const checks = result.checks;
  checks.noPageErrors = result.pageErrors.length === 0;
  checks.loadedChunks = stats.loadedChunks === manifest.stats.chunks && stats.loadedChunks > 0;
  checks.drawsMatchChunks = stats.draws === stats.loadedChunks;
  checks.trianglesMatchManifest = stats.triangles === manifest.stats.triangles;
  checks.revisionMatchesManifest = stats.revision === manifest.revision;
  checks.vertexColorsBaked = stats.vertexColorChunks === stats.loadedChunks;
  checks.noGlError = stats.glError === 0;
  checks.loadedFromBytesFast = stats.loadMs > 0 && stats.loadMs < 1500;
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
  console.error('STATIC PACK RUNTIME CHECK FAIL');
  process.exitCode = 1;
} else {
  console.log('STATIC PACK RUNTIME CHECK PASS (functional WebGL evidence only, not FPS)');
}
