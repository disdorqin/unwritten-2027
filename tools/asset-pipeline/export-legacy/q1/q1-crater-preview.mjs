import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root = new URL('../../../../', import.meta.url);
const out = new URL('assets-source/world-v4/legacy/q1/crater/views/', root);
mkdirSync(out, { recursive: true });
const manifestBytes = readFileSync(new URL('assets-source/world-v4/legacy/q1/crater/q1-crater-package.json', root));
const manifest = JSON.parse(manifestBytes);
const bundle = await build({ entryPoints: [fileURLToPath(new URL('q1-crater-preview.ts', import.meta.url))], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'chrome120', logLevel: 'silent' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const base = 'http://q1.invalid';
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.endsWith('/host.js')) return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(bundle.outputFiles[0].contents) });
    if (url === base + '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8">' });
    if (url.startsWith(base + '/models/world-v4/legacy/q1/crater/')) {
      const path = 'public/' + decodeURIComponent(url.slice((base + '/').length));
      try { return route.fulfill({ contentType: path.endsWith('.glb') ? 'model/gltf-binary' : 'application/json', body: readFileSync(new URL(path, root)) }); }
      catch { return route.fulfill({ status: 404, body: '' }); }
    }
    return route.abort();
  });
  await page.goto(base + '/');
  await page.evaluate(async (data) => { window.q1Crater = await (await import('/host.js')).prepareCraterPreview(data); }, manifest);
  const work = manifest.dynamics.workstations[0]?.center ?? manifest.lip;
  const trail = manifest.routes.mainTrail, mid = trail[Math.floor(trail.length * .45)], ahead = trail[Math.floor(trail.length * .75)];
  const views = [
    ['rim-approach', [manifest.lip.east + 18, manifest.lip.north - 24, manifest.lip.height + 26], [manifest.frame.sourceWorldAnchor.east, manifest.frame.sourceWorldAnchor.north, manifest.frame.sourceWorldAnchor.rimHeight - 18]],
    ['trail-mid', [mid.east, mid.north, mid.height + 14], [manifest.frame.sourceWorldAnchor.east, manifest.frame.sourceWorldAnchor.north, manifest.frame.sourceWorldAnchor.rimHeight - 16]],
    ['workshop', [work.east + 14, work.north - 16, work.height + 7], [work.east, work.north, work.height + 1]],
    ['rail-kengkou', [-24, 138, 24], [-70, 190, 8]],
    ['aerial', [-40, 30, 120], [manifest.frame.sourceWorldAnchor.east, manifest.frame.sourceWorldAnchor.north, manifest.frame.sourceWorldAnchor.rimHeight - 12]],
    ['rim-night', [manifest.lip.east + 18, manifest.lip.north - 24, manifest.lip.height + 26], [manifest.frame.sourceWorldAnchor.east, manifest.frame.sourceWorldAnchor.north, manifest.frame.sourceWorldAnchor.rimHeight - 18]],
  ];
  const records = [];
  for (const [name, position, target] of views) {
    const night = name.endsWith('-night');
    const metrics = await page.evaluate(({ position, target, night }) => window.q1Crater.render(position, target, night), { position, target, night });
    const file = name + '.png';
    const bytes = await page.screenshot({ path: fileURLToPath(new URL(file, out)) });
    records.push({ file, ...metrics, position, target, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  if (errors.length) throw Error(errors.join('\n'));
  const rendererName = await page.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); });
  writeFileSync(new URL('index.json', out), JSON.stringify({
    scope: 'Detached render of the packaged crater GLBs and S tiles. Visual review only; not D Host acceptance, player entry or performance certification.',
    packageSha256: createHash('sha256').update(manifestBytes).digest('hex'), renderer: rendererName, views: records,
  }, null, 2) + '\n');
  console.log(JSON.stringify({ renderer: rendererName, views: records.length, loaded: records[0].loaded, triangles: records[0].trianglesLoaded, maxDraws: Math.max(...records.map((r) => r.calls)) }));
  await page.evaluate(() => window.q1Crater.dispose());
} finally { await browser.close(); }
