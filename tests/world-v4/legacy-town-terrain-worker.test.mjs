import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createViteServer } from 'vite';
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
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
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
