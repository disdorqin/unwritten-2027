import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createViteServer, build as viteBuild } from 'vite';
import { chromium } from 'playwright';

test('actual Vite module worker transfers identical canonical town terrain; IDB hit and abort', { timeout: 100000 }, async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'uw-town-terrain-worker-'));
  let vite, server, browser;
  try {
    vite = await createViteServer({ configFile: false, cacheDir, server: { middlewareMode: true, watch: null }, appType: 'custom' });
    server = createHttpServer((req, res) => {
      if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Terrain worker test</title>'); return; }
      vite.middlewares(req, res);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--disable-gpu'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const result = await page.evaluate(async () => {
      const { prepareLegacyTownTerrainSamples } = await import('/src/client/engine/physics/legacy-town-terrain.ts');
      const { sampleTerrainGrid } = await import('/tools/voxel-tavern/town-blockout/terrain.ts');
      const measure = async fn => {
        let count = 0, maxGap = 0, last = performance.now();
        const tick = () => { const now = performance.now(); maxGap = Math.max(maxGap, now - last); last = now; count++; };
        const interval = setInterval(tick, 10);
        const start = performance.now();
        try {
          const value = await fn();
          const wallMs = performance.now() - start;
          await new Promise(r => setTimeout(r, 20));
          return { value, wallMs, heartbeatCount: count, heartbeatMaxGapMs: maxGap };
        } finally { clearInterval(interval); }
      };
      const opts = { sourceRevision: 'isolated-cf-town-terrain-worker-v1' };
      const cold = await measure(() => prepareLegacyTownTerrainSamples(opts));
      const baseline = await measure(() => sampleTerrainGrid());
      const hot = await measure(() => prepareLegacyTownTerrainSamples(opts));
      const digest = async samples => {
        const bytes = new Uint8Array(samples.elevation.byteLength + samples.surfaces.byteLength);
        bytes.set(new Uint8Array(samples.elevation.buffer, samples.elevation.byteOffset, samples.elevation.byteLength));
        bytes.set(samples.surfaces, samples.elevation.byteLength);
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
      };
      const abort = new AbortController();
      const pending = prepareLegacyTownTerrainSamples({ signal: abort.signal });
      setTimeout(() => abort.abort(), 20);
      let aborted = false;
      try { await pending; } catch (e) { aborted = e?.name === 'AbortError'; }
      const describe = ({ value, ...timing }) => ({ ...timing, source: value.source, cacheHit: value.cacheHit, computeMs: value.workerComputeMs });
      return { cold: describe(cold), hot: describe(hot), baseline: describe(baseline),
        samples: cold.value.samples.elevation.length,
        bytes: cold.value.samples.elevation.byteLength + cold.value.samples.surfaces.byteLength,
        hashes: await Promise.all([cold.value.samples, baseline.value, hot.value.samples].map(digest)), aborted };
    });
    console.log('C_TOWN_TERRAIN_WORKER ' + JSON.stringify(result));
    assert.equal(result.cold.source, 'worker');
    assert.equal(result.hot.source, 'cache');
    assert.equal(result.hot.cacheHit, true);
    assert.ok(result.samples > 0 && result.bytes === result.samples * 5);
    assert.equal(new Set(result.hashes).size, 1);
    assert.equal(result.aborted, true);
    assert.ok(result.cold.heartbeatCount > 10, 'cold builder must not block the main thread for its entire compute interval');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    if (server) await new Promise(r => server.close(r));
    await vite?.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test('production Vite output emits a working canonical terrain module Worker', { timeout: 100000 }, async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'uw-town-terrain-worker-build-'));
  let server, browser;
  try {
    // Compile the actual public module, not a hand-written stand-in worker.
    // Keep the output entirely in memory, without publishing a game build.
    const result = await viteBuild({ configFile: false, cacheDir, publicDir: false,
      logLevel: 'warn', build: { write: false, minify: false,
        lib: { entry: 'src/client/engine/physics/legacy-town-terrain.ts', formats: ['es'], fileName: 'town-terrain' } } });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap(r => r.output);
    const entry = outputs.find(f => f.type === 'chunk' && f.isEntry);
    assert.ok(entry);
    const files = new Map(outputs.map(f => ['/' + f.fileName, f.type === 'chunk' ? f.code : f.source]));
    const missing = [];
    server = createHttpServer((req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Production worker test</title>'); return; }
      if (pathname === '/favicon.ico') { res.statusCode = 204; res.end(); return; }
      const data = files.get(pathname);
      if (data === undefined) { missing.push(pathname); res.statusCode = 404; res.end(); return; }
      res.setHeader('Content-Type', 'text/javascript'); res.end(typeof data === 'string' ? data : Buffer.from(data));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--disable-gpu'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const measured = await page.evaluate(async modulePath => {
      const { prepareLegacyTownTerrainSamples } = await import(modulePath);
      const start = performance.now();
      const result = await prepareLegacyTownTerrainSamples();
      const wallMs = performance.now() - start;
      const { elevation, surfaces } = result.samples;
      const bytes = new Uint8Array(elevation.byteLength + surfaces.byteLength);
      bytes.set(new Uint8Array(elevation.buffer, elevation.byteOffset, elevation.byteLength));
      bytes.set(surfaces, elevation.byteLength);
      const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
      return { source: result.source, computeMs: result.workerComputeMs, wallMs, bytes: bytes.length, sha256 };
    }, '/' + entry.fileName);
    console.log('C_TOWN_TERRAIN_BUILD ' + JSON.stringify({ ...measured, emittedFiles: [...files.keys()] }));
    assert.equal(measured.source, 'worker');
    assert.equal(measured.bytes, 2567205);
    assert.equal(measured.sha256, '86781fab60a8ea302f4952dd0d68afae698504efbf85bea5addaa66521fc8bde');
    assert.deepEqual(missing, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    if (server) await new Promise(r => server.close(r));
    await rm(cacheDir, { recursive: true, force: true });
  }
});
