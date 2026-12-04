/* B-R02: drive the real 3.x entry in an independent headless Playwright context and
   capture the actual mounted scene through the opt-in read-only hook.
   Never touches the user's browser, desktop, pointer lock or online saves. */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3187';
const OUT = resolve('.evidence/world-v4/legacy/runtime');
const mode = process.argv[2] ?? 'catalog';
const selectArg = process.argv.find(arg => arg.startsWith('--select='))?.slice('--select='.length);
const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    permissions: [],
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('response', response => {
    if (response.status() >= 500) errors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  // Let the first real frames settle; no frame-rate claim is made from this context.
  await page.waitForTimeout(1600);

  const runtime = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
  const renderer = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const gl = canvas?.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
      vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null,
      gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
    };
  });

  if (mode === 'catalog') {
    const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 20000 }));
    const textures = await page.evaluate(() => globalThis.__bLegacyCapture.textures({}, 256));
    const support = await page.evaluate(() => {
      const points = [[0, 0], [0, 20], [-40, 0], [40, 0], [0, 120], [0, 666.5]];
      return points.map(([east, north]) => ({ east, north, ...globalThis.__bLegacyCapture.support(east, north) }));
    });
    const payload = { capturedAt: new Date().toISOString(), url: url.href, runtime, renderer, errors, catalog, textures, support };
    writeFileSync(resolve(OUT, 'scene-catalog.json'), JSON.stringify(payload, null, 2));
    const summary = {
      capturedAt: payload.capturedAt,
      url: payload.url,
      renderer: payload.renderer,
      errors: payload.errors,
      runtime: payload.runtime,
      nodes: payload.catalog.map(({ uuid, name, type, path, visible, meshes, instances, canvasTextures }) =>
        ({ uuid, name, type, path, visible, meshes, instances, canvasTextures })),
      textures: payload.textures.map(({ uuid, name, colorSpace, width, height, canvas, usedBy }) =>
        ({ uuid, name, colorSpace, width, height, canvas, usedBy })),
      support: payload.support,
      honestyNote: 'Full pixel data stays in the local .evidence catalog; committed summary omits base64 payloads.',
    };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime', 'scene-catalog-summary.json'), JSON.stringify(summary, null, 2));
    console.log('B_RUNTIME_CATALOG', JSON.stringify({
      nodes: catalog.length,
      meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
      instances: catalog.reduce((sum, node) => sum + node.instances, 0),
      canvasTextures: textures.filter(texture => texture.dataURL).length,
      errors: errors.slice(0, 10),
      renderer,
      runtime: { room: runtime.room, foot: runtime.foot, renderCalls: runtime.renderCalls },
    }));
  } else if (mode === 'p0') {
    const diagnostics = runtime.diagnostics ?? {};
    const scan = (points) => page.evaluate(entries =>
      entries.map(([east, north]) => ({ east, north, ...globalThis.__bLegacyCapture.support(east, north) })), points);
    const grid = (e0, e1, es, n0, n1, ns) => {
      const points = [];
      for (let east = e0; east <= e1 + 1e-6; east += es) {
        for (let north = n0; north <= n1 + 1e-6; north += ns) points.push([Number(east.toFixed(3)), Number(north.toFixed(3))]);
      }
      return points;
    };
    const lip = diagnostics.crater?.lip;
    const fence = lip ? await scan(grid(lip.east - 2, lip.east + 2, 0.25, lip.north - 4.5, lip.north + 4.5, 0.25)) : [];
    const seam = await scan(grid(280, 310, 2, 660, 672, 1.5));
    const gate = await scan(grid(285, 296, 1, 295, 305, 1));
    const mirror = await scan(grid(344, 356, 1, 86, 100, 1));
    const payload = {
      capturedAt: new Date().toISOString(),
      url: url.href,
      renderer,
      runtime,
      errors,
      probes: {
        'P0-R01-rear-seam': seam,
        'P0-R01-mountain-gate': gate,
        'P0-R02-crater-fence': fence,
        'P0-R05-mirror-island': mirror,
      },
    };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime/p0-evidence.json'), JSON.stringify(payload, null, 2));
    const summarize = rows => ({ points: rows.length, blocked: rows.filter(row =>
      row.sceneryBlocked || row.districtsBlocked || row.forestBlocked || row.streetscapeBlocked).length,
      supported: rows.filter(row => row.canEnter).length });
    console.log('B_P0_EVIDENCE', JSON.stringify({
      diagnostics: {
        summit: { seamReady: diagnostics.summit?.seamReady, domainReady: diagnostics.summit?.cloudSeamDomainReady,
          previewRear: diagnostics.summit?.previewRear, frontPreparationError: diagnostics.summit?.frontPreparationError },
        cable: diagnostics.cable,
        underground: diagnostics.underground,
        craterLip: diagnostics.crater?.lip,
      },
      probes: Object.fromEntries(Object.entries(payload.probes).map(([key, rows]) => [key, summarize(rows)])),
      errors: errors.slice(0, 10),
    }));
  } else if (mode === 'walk') {
    const destination = process.argv.find(arg => arg.startsWith('--to='))?.slice('--to='.length) ?? '山口';
    const durationMs = Number(process.argv.find(arg => arg.startsWith('--ms='))?.slice('--ms='.length) ?? 12000);
    const walkKey = process.argv.find(arg => arg.startsWith('--key='))?.slice('--key='.length) ?? 'KeyW';
    const before = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    // The jump selector lives in the settings dialog, which is closed by default.
    await page.locator('#town-panel-toggle').click();
    await page.selectOption('#jump', { label: destination });
    await page.waitForTimeout(1200);
    const landed = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    const trajectory = [];
    const stepMs = 3000;
    const reverseKey = { KeyW: 'KeyS', KeyS: 'KeyW', KeyA: 'KeyD', KeyD: 'KeyA' }[walkKey] ?? 'KeyW';
    const legs = [{ key: walkKey, ms: durationMs, label: 'outbound' }];
    if (process.argv.includes('--return')) legs.push({ key: reverseKey, ms: durationMs, label: 'return' });
    for (const leg of legs) {
      await page.keyboard.down(leg.key);
      for (let elapsed = 0; elapsed < leg.ms; elapsed += stepMs) {
        const slice = Math.min(stepMs, leg.ms - elapsed);
        await page.waitForTimeout(slice);
        const sample = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
        const local = await page.evaluate(([east, north]) => globalThis.__bLegacyCapture.support(east, north), [sample.foot.east, sample.foot.north]);
        trajectory.push({ leg: leg.label, elapsedMs: elapsed + slice, foot: sample.foot,
          fenceBlocks: local.domain?.fenceBlocks, westReady: local.domain?.westReady, westHeight: local.domain?.westHeight,
          room: sample.room, summit: sample.diagnostics?.summit ? {
            status: sample.diagnostics.summit.status, active: sample.diagnostics.summit.active,
            ready: sample.diagnostics.summit.ready, seamReady: sample.diagnostics.summit.seamReady,
            domainReady: sample.diagnostics.summit.cloudSeamDomainReady,
            cable: sample.diagnostics.summit.cable,
          } : null });
      }
      await page.keyboard.up(leg.key);
    }
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    const foot = after.foot;
    const local = await page.evaluate(([east, north]) => globalThis.__bLegacyCapture.support(east, north), [foot.east, foot.north]);
    const payload = { capturedAt: new Date().toISOString(), url: url.href, destination, durationMs,
      before, landed, after, local, trajectory, renderer, errors };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime', `walk-${destination}.json`), JSON.stringify(payload, null, 2));
    console.log('B_RUNTIME_WALK', JSON.stringify({
      destination, before: before.foot, landed: landed.foot, after: after.foot,
      room: after.room, diagnostics: after.diagnostics?.summit, errors: errors.slice(0, 10),
    }));
  } else if (mode === 'legacy') {
    const outDir = resolve('assets-source/world-v4/legacy/runtime/landmarks');
    mkdirSync(outDir, { recursive: true });
    const results = [];
    const capture = async (url, name, selector) => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
      await page.waitForTimeout(2200);
      if (selector) { await page.locator(selector).click(); await page.waitForTimeout(1800); }
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(() => globalThis.__bLegacyCapture.exportGLB({ limit: 64 }));
        writeFileSync(resolve(outDir, `${name}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      return { name, url, diagnostics, nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0),
        canvasTextures: catalog.reduce((sum, node) => sum + node.canvasTextures, 0), exported };
    };
    const skyUrl = new URL('/tools/voxel-tavern/sky-city-review.html', BASE);
    skyUrl.searchParams.set('bCapture', '1');
    // Existing review flag: artInspect=panorama loads the full sky-city tier, not the silhouette.
    skyUrl.searchParams.set('artInspect', 'panorama');
    results.push(await capture(skyUrl.href, 'sky-city', null));
    const weiyangUrl = new URL('/tools/voxel-tavern/goal-b-weiyang-review.html', BASE);
    weiyangUrl.searchParams.set('bCapture', '1');
    await page.goto(weiyangUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
    for (const deck of ['lower', 'middle', 'upper']) {
      await page.locator(`[data-deck="${deck}"]`).click();
      await page.waitForTimeout(1200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 64 }), `weiyang-${deck}-deck-level`);
        writeFileSync(resolve(outDir, `weiyang-${deck}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      results.push({ name: `weiyang-${deck}`, url: weiyangUrl.href, diagnostics, nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0), exported });
    }
    // Legacy Weiyang five cabins: bridge/observation, captain/berth, dining, medical, hydroponics.
    for (const [name, path] of [
      ['weiyang-cabin-observation', 'goal-b-weiyang-cabin-bridge'],
      ['weiyang-cabin-berth', 'goal-b-weiyang-cabin-captain'],
      ['weiyang-cabin-dining', 'weiyang-life-room-dining'],
      ['weiyang-cabin-medical', 'weiyang-life-room-medical'],
      ['weiyang-cabin-hydroponics', 'weiyang-life-room-hydroponics'],
    ]) {
      const result = await page.evaluate(selector => globalThis.__bLegacyCapture.exportGLB({ path: selector, limit: 8 }), path);
      writeFileSync(resolve(outDir, `${name}.glb`), Buffer.from(result.glb, 'base64'));
      results.push({ name, url: weiyangUrl.href, path, nodes: result.nodes.length,
        meshes: result.nodes.reduce((sum, node) => sum + node.meshes, 0),
        instances: result.nodes.reduce((sum, node) => sum + node.instances, 0),
        exported: { bytes: result.bytes, nodes: result.nodes.length } });
    }
    writeFileSync(resolve(outDir, 'landmarks.json'), JSON.stringify({ capturedAt: new Date().toISOString(), errors, results }, null, 2));
    console.log('B_LEGACY_CAPTURE', JSON.stringify({ results: results.map(({ name, nodes, meshes, instances, exported }) =>
      ({ name, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'garden') {
    const outDir = resolve('assets-source/world-v4/legacy/runtime/garden');
    mkdirSync(outDir, { recursive: true });
    const results = [];
    for (const [domain, query] of [
      ['alien-garden-dome', 'bCapture=1&terrain=ga21'],
      ['alien-garden-isles', 'bCapture=1&terrain=ga21&room=isles'],
    ]) {
      const gardenUrl = new URL('/tools/voxel-tavern/goal-b-floating-garden-review.html', BASE);
      gardenUrl.search = query;
      await page.goto(gardenUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
      await page.waitForTimeout(2200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(() => globalThis.__bLegacyCapture.exportGLB({ limit: 48 }));
        writeFileSync(resolve(outDir, `${domain}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      results.push({ domain, url: gardenUrl.href, diagnostics,
        nodes: catalog.length, meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0), exported });
    }
    writeFileSync(resolve(outDir, 'garden-domains.json'), JSON.stringify({ capturedAt: new Date().toISOString(), errors, results }, null, 2));
    console.log('B_GARDEN_CAPTURE', JSON.stringify({ results: results.map(({ domain, nodes, meshes, instances, exported }) =>
      ({ domain, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'alien') {
    const previewUrl = new URL('/tools/voxel-tavern/town-blockout/alien-world/preview.html', BASE);
    previewUrl.searchParams.set('bCapture', '1');
    await page.goto(previewUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
    const domains = await page.evaluate(() => Array.from(document.querySelector('#domain').options).map(option => option.value));
    const results = [];
    const outDir = resolve('assets-source/world-v4/legacy/runtime/alien');
    mkdirSync(outDir, { recursive: true });
    for (const domain of domains) {
      await page.selectOption('#domain', domain);
      await page.waitForTimeout(3200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exportResult = null;
      try {
        exportResult = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 32 }), domain);
        const safeName = domain.replace(/[^a-zA-Z0-9_-]/g, '_');
        writeFileSync(resolve(outDir, `${safeName}.glb`), Buffer.from(exportResult.glb, 'base64'));
      } catch (error) {
        exportResult = { error: String(error) };
      }
      results.push({
        domain, diagnostics,
        nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0),
        canvasTextures: catalog.reduce((sum, node) => sum + node.canvasTextures, 0),
        export: exportResult?.error ? { error: exportResult.error } : { bytes: exportResult.bytes, nodes: exportResult.nodes.length },
      });
    }
    writeFileSync(resolve(outDir, 'alien-domains.json'), JSON.stringify({ capturedAt: new Date().toISOString(), url: previewUrl.href, errors, results }, null, 2));
    console.log('B_ALIEN_CAPTURE', JSON.stringify({ domains: results.map(({ domain, nodes, meshes, instances, export: exported }) =>
      ({ domain, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'export') {
    const selectors = (selectArg ?? '').split(',').map(item => item.trim()).filter(Boolean);
    if (!selectors.length) throw new Error('export mode requires --select=<path substring[,path...]>');
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    const results = [];
    for (const selector of selectors) {
      const result = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 96 }), selector);
      const safeName = selector.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const glbPath = resolve('assets-source/world-v4/legacy/runtime', `${safeName}.glb`);
      writeFileSync(glbPath, Buffer.from(result.glb, 'base64'));
      const metaPath = resolve(OUT, `${safeName}.capture.json`);
      writeFileSync(metaPath, JSON.stringify({ capturedAt: new Date().toISOString(), url: url.href, selector, runtime, renderer, errors, nodes: result.nodes, bytes: result.bytes }, null, 2));
      results.push({ selector, glbPath, bytes: result.bytes, nodes: result.nodes.length });
    }
    console.log('B_RUNTIME_EXPORT', JSON.stringify({ results, errors: errors.slice(0, 10) }));
  } else {
    throw new Error('mode must be catalog or export');
  }
  await context.close();
} finally {
  await browser.close();
}
