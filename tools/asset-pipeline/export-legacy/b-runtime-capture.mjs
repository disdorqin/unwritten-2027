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
