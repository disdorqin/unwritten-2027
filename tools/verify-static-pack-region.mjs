import {spawn} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF05 real-WebGL functional check for *region* packs (not an FPS run).
 *
 * Each pack is exported offline from the live town scene by
 * `tools/verify-engine-perf-profile.mjs --export-pack …`: real props around one
 * landing point, merged and serialised, with no runtime compiler involved.
 * This check proves the bytes load, the revision matches the manifest, the
 * derived draws actually reach the GPU, and it records the phase split
 * (fetch / decode / first render) so "bytes instead of a compiler run" can be
 * judged from measurements rather than an assumption.
 *
 *   node tools/verify-static-pack-region.mjs [--packs station-40m,station-80m,station-120m]
 *     [--out .evidence/engine-perf/pf05-region-pack-runtime.json]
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
const PACKS = value('--packs', 'station-40m,station-80m,station-120m')
  .split(',')
  .map((entry) => entry.trim())
  .filter((entry) => entry.length > 0);
const manifestPath = (pack) => `assets-source/static-packs/${pack}.manifest.json`;
const packUrl = (pack, warm = false) => `${URL_UNDER_TEST}?pack=${encodeURIComponent(pack)}${warm ? '&warm=1' : ''}`;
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

const manifests = new Map();
for (const pack of PACKS) manifests.set(pack, JSON.parse(readFileSync(manifestPath(pack), 'utf8')));
const first = manifests.get(PACKS[0]);

const result = {
  ok: false,
  url: URL_UNDER_TEST,
  software: flag('--software'),
  packs: {},
  stats: null,
  expected: first ? {revision: first.revision, chunks: first.stats.chunks, triangles: first.stats.triangles} : null,
  checks: {},
  pageErrors: [],
  errors: [],
};

const server = await startServer();
const browser = await chromium.launch({channel: flag('--software') ? undefined : 'chrome', headless: true, args: launchArgs});
try {
  const loadPack = async (pack, warm) => {
    const pageErrors = [];
    const consoleErrors = [];
    const page = await browser.newPage({viewport: {width: 960, height: 540}, deviceScaleFactor: 1});
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/favicon/i.test(message.text())) consoleErrors.push(message.text());
    });
    await page.goto(packUrl(pack, warm), {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(
      () => window.__regionPack?.ready === true || Boolean(window.__regionPack?.error),
      null,
      {timeout: 60000},
    );
    const ready = await page.evaluate(() => {
      const loaded = window.__regionPack;
      return {ready: loaded?.ready === true, stats: loaded?.stats ?? null, expected: loaded?.expected ?? null, error: loaded?.error ?? null};
    });
    return {page, pageErrors, consoleErrors, ready};
  };
  for (const pack of PACKS) {
    const manifest = manifests.get(pack);
    const packErrors = [];
    const cold = await loadPack(pack, false);
    await cold.page.close();
    const warm = await loadPack(pack, true);
    const shot = `${OUT.replace(/\.json$/i, '')}-${pack}.png`;
    await mkdirSync(dirname(shot), {recursive: true});
    await warm.page.screenshot({path: shot});
    await warm.page.close();
    if (cold.ready.error !== null || warm.ready.error !== null) packErrors.push(cold.ready.error ?? warm.ready.error);
    const stats = cold.ready.stats;
    const warmStats = warm.ready.stats;
    const checks = {
      pageReady: cold.ready.ready && warm.ready.ready,
      noPageErrors:
        cold.pageErrors.length === 0 &&
        warm.pageErrors.length === 0 &&
        cold.consoleErrors.length === 0 &&
        warm.consoleErrors.length === 0,
      loadedChunks: stats ? stats.loadedChunks === manifest.stats.chunks : false,
      revisionMatchesManifest: stats ? stats.revision === manifest.revision : false,
      drawsMatchChunks: stats ? stats.draws > 0 && stats.draws <= manifest.stats.chunks : false,
      trianglesDrawn: stats ? stats.triangles >= manifest.stats.triangles * 0.9 : false,
      noGlError: stats ? stats.glError === 0 : false,
      // Derived geometry must arrive ready-made: the offline compile is tens of
      // ms, so decoding bytes should stay well below a compiler run.
      decodedFromBytesFast: stats ? stats.decodeMs < 30 : false,
      phasesRecorded: stats ? [stats.fetchMs, stats.decodeMs, stats.firstFrameMs, stats.loadMs].every((ms) => Number.isFinite(ms) && ms >= 0) : false,
      // PF03-B premise on real packs: precompiling programs in a controlled
      // phase must take the shader-compile stall out of the first visible frame.
      warmMovesCompileOutOfFirstFrame: Boolean(
        stats &&
          warmStats &&
          warmStats.warm === true &&
          warmStats.warmMs > 0 &&
          warmStats.firstFrameMs < Math.max(8, stats.firstFrameMs * 0.5),
      ),
      warmContentMatchesCold: Boolean(
        stats && warmStats && warmStats.loadedChunks === stats.loadedChunks && warmStats.draws === stats.draws && warmStats.triangles === stats.triangles,
      ),
    };
    const pageErrors = [...cold.pageErrors, ...warm.pageErrors];
    const consoleErrors = [...cold.consoleErrors, ...warm.consoleErrors];
    const ok = Object.values(checks).every(Boolean) && packErrors.length === 0;
    result.packs[pack] = {
      ok,
      expected: {revision: manifest.revision, chunks: manifest.stats.chunks, triangles: manifest.stats.triangles},
      stats,
      warm: warmStats,
      checks,
      pageErrors,
      consoleErrors,
      errors: packErrors,
      screenshot: shot,
    };
    for (const [name, pass] of Object.entries(checks)) if (!pass) result.errors.push(`${pack}: check failed: ${name}`);
    result.errors.push(...packErrors.map((entry) => `${pack}: ${entry}`));
    result.pageErrors.push(...pageErrors.map((entry) => `${pack}: ${entry}`));
  }
  result.stats = result.packs[PACKS[0]]?.stats ?? null;
  result.checks = result.packs[PACKS[0]]?.checks ?? {};
  result.ok = PACKS.every((pack) => result.packs[pack]?.ok === true);
} catch (error) {
  result.errors.push(error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
  server.kill();
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
if (!result.ok) {
  console.error('STATIC PACK REGION CHECK FAIL');
  console.error(JSON.stringify({errors: result.errors, pageErrors: result.pageErrors}, null, 2));
  process.exitCode = 1;
} else {
  for (const pack of PACKS) {
    const row = result.packs[pack];
    console.log(
      `STATIC PACK REGION PASS ${pack} chunks=${row.stats.loadedChunks} draws=${row.stats.draws} ` +
        `tris=${row.stats.triangles} bytes=${row.stats.bytes} fetch=${row.stats.fetchMs.toFixed(1)}ms ` +
        `decode=${row.stats.decodeMs.toFixed(1)}ms firstFrameCold=${row.stats.firstFrameMs.toFixed(1)}ms ` +
        `warm=${row.warm.warmMs.toFixed(1)}ms firstFrameWarm=${row.warm.firstFrameMs.toFixed(1)}ms rev=${row.stats.revision}`,
    );
  }
  console.log(`-> ${OUT}`);
}
