import {spawn} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF05 real-WebGL functional check for a *region* pack (not an FPS run).
 *
 * The pack under test is exported offline from the live town scene by
 * `tools/verify-engine-perf-profile.mjs --export-pack …`: real props around one
 * landing point, merged and serialised, with no runtime compiler involved.
 * This check proves the bytes load, the revision matches the manifest, the
 * derived draws actually reach the GPU, and the pack pays for itself in load
 * time (a few ms from bytes against a compiler run measured in hundreds).
 *
 *   node tools/verify-static-pack-region.mjs [--out .evidence/engine-perf/pf05-region-pack-runtime.json]
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5219'));
const OUT = value('--out', '.evidence/engine-perf/pf05-region-pack-runtime.json');
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/static-pack-region.html`;
const MANIFEST_PATH = 'assets-source/static-packs/station-40m.manifest.json';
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
const result = {
  ok: false,
  url: URL_UNDER_TEST,
  software: flag('--software'),
  stats: null,
  expected: {revision: manifest.revision, chunks: manifest.stats.chunks, triangles: manifest.stats.triangles},
  checks: {},
  pageErrors: [],
  errors: [],
};

const server = await startServer();
const browser = await chromium.launch({channel: flag('--software') ? undefined : 'chrome', headless: true, args: launchArgs});
try {
  const page = await browser.newPage({viewport: {width: 960, height: 540}, deviceScaleFactor: 1});
  page.on('pageerror', (error) => result.pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') result.errors.push(message.text());
  });
  await page.goto(URL_UNDER_TEST, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__regionPack !== undefined, null, {timeout: 30000});
  const ready = await page.evaluate(() => {
    const pack = window.__regionPack;
    return {ready: pack?.ready === true, stats: pack?.stats ?? null, error: pack?.error ?? null};
  });
  const expected = await page.evaluate(() => window.__regionPackExpected ?? null);
  result.stats = ready.stats;
  result.expected = {
    revision: manifest.revision,
    chunks: manifest.stats.chunks,
    triangles: manifest.stats.triangles,
  };
  if (ready.error) result.errors.push(ready.error);

  await mkdirSync(dirname(OUT), {recursive: true});
  const shot = OUT.replace(/\.json$/i, '.png');
  await page.screenshot({path: shot});

  const stats = ready.stats;
  result.checks = {
    noPageErrors: result.pageErrors.length === 0,
    pageReady: ready.ready,
    loadedChunks: stats ? stats.loadedChunks === manifest.stats.chunks : false,
    revisionMatchesManifest: stats ? stats.revision === manifest.revision : false,
    drawsMatchChunks: stats ? stats.draws > 0 && stats.draws <= manifest.stats.chunks : false,
    trianglesDrawn: stats ? stats.triangles >= manifest.stats.triangles * 0.9 : false,
    noGlError: stats ? stats.glError === 0 : false,
    // Derived geometry must arrive ready-made: a compiler run costs hundreds of
    // milliseconds, a byte load should stay in the low tens.
    loadedFromBytesFast: stats ? stats.loadMs < 250 : false,
  };
  result.ok = Object.values(result.checks).every(Boolean) && result.errors.length === 0;
} catch (error) {
  result.errors.push(error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
  server.kill();
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
if (!result.ok) {
  console.error('STATIC PACK REGION CHECK FAIL');
  for (const [name, pass] of Object.entries(result.checks)) if (!pass) console.error(`  check failed: ${name}`);
  console.error(JSON.stringify({errors: result.errors, pageErrors: result.pageErrors}, null, 2));
  process.exitCode = 1;
} else {
  console.log(
    `STATIC PACK REGION CHECK PASS chunks=${result.stats.loadedChunks} draws=${result.stats.draws} ` +
      `tris=${result.stats.triangles} load=${result.stats.loadMs.toFixed(1)}ms rev=${result.stats.revision} -> ${OUT}`,
  );
}
