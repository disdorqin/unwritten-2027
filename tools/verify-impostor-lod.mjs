/**
 * PF02-C 第二步：真实 WebGL 同机位 A/B。
 *
 * 同一棵「树场」（264 棵，同一相机/光照/画布）分别以：
 *   ?mode=baseline 全部用简化 3D 替身绘制；
 *   ?mode=hybrid   近景用 3D 替身、远景交给真实 ImpostorField（8 方位图集）。
 * 比较 renderer.info 的 draw calls 与 triangles；只声明功能与几何计数证据，不声明 FPS。
 */
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const OUT_DIR = resolve('.evidence/engine-perf');
const OUT_JSON = resolve(OUT_DIR, 'pf02c-impostor-lod.json');
const OUT_PNG_HYBRID = resolve(OUT_DIR, 'pf02c-impostor-lod-hybrid.png');
const OUT_PNG_BASELINE = resolve(OUT_DIR, 'pf02c-impostor-lod-baseline.png');

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback;
};
const ROOT = resolve(argOf('--root', 'tools/voxel-tavern'));
const PORT = Number(argOf('--port', '5218'));

const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  server: {host: '127.0.0.1', port: PORT, strictPort: false},
});
await server.listen();
const address = server.httpServer?.address();
if (address === null || typeof address === 'string') throw new Error('no vite port');
const base = `http://127.0.0.1:${address.port}/town-blockout/engine-perf-demo/impostor-lod.html`;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11'],
});

const pageErrors = [];
const consoleErrors = [];

async function runMode(mode) {
  const page = await browser.newPage({viewport: {width: 960, height: 540}, deviceScaleFactor: 1});
  page.on('pageerror', (error) => pageErrors.push(`${mode}: ${String(error)}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('favicon')) consoleErrors.push(`${mode}: ${message.text()}`);
  });
  let result = null;
  let fatal = null;
  let glError = null;
  try {
    await page.goto(`${base}?mode=${mode}`, {waitUntil: 'load', timeout: 30000});
    await page.waitForFunction(() => window.__impostorLod !== undefined, undefined, {timeout: 30000});
    await page.evaluate(() => window.__impostorLod.ready());
    result = await page.evaluate(() => window.__impostorLod.measure());
    glError = await page.evaluate(() => window.__impostorLod.glError());
    mkdirSync(OUT_DIR, {recursive: true});
    await page.screenshot({path: mode === 'hybrid' ? OUT_PNG_HYBRID : OUT_PNG_BASELINE});
  } catch (error) {
    fatal = String(error);
  } finally {
    await page.close();
  }
  return {mode, result, fatal, glError};
}

let baseline = null;
let hybrid = null;
try {
  baseline = await runMode('baseline');
  hybrid = await runMode('hybrid');
} finally {
  await browser.close();
  await server.close();
}

const ratio = baseline?.result && hybrid?.result && baseline.result.triangles > 0
  ? hybrid.result.triangles / baseline.result.triangles
  : null;
const checks = {
  noPageErrors: pageErrors.length === 0,
  noConsoleErrors: consoleErrors.length === 0,
  baselineRendered: (baseline?.result?.triangles ?? 0) > 0 && (baseline?.result?.calls ?? 0) >= 1,
  hybridRendered: (hybrid?.result?.triangles ?? 0) > 0 && (hybrid?.result?.calls ?? 0) >= 1,
  atlasLoaded: hybrid?.result?.loaded === true,
  farInstancesPlaced: (hybrid?.result?.far ?? 0) >= 40,
  culledBehindCamera: (hybrid?.result?.culled ?? 0) >= 4,
  nearTreesStill3d: (hybrid?.result?.near ?? 0) > 0,
  allTreesAccounted:
    (hybrid?.result?.near ?? 0) + (hybrid?.result?.far ?? 0) + (hybrid?.result?.culled ?? 0) === 264,
  triangleDrop: ratio !== null && ratio < 0.5,
  drawOverheadBounded: (hybrid?.result?.calls ?? 99) <= (baseline?.result?.calls ?? 0) + 2,
  noGlError: baseline?.glError === 0 && hybrid?.glError === 0,
};
const ok = Object.values(checks).every(Boolean) && !baseline?.fatal && !hybrid?.fatal;

const report = {
  ok,
  url: base,
  software: false,
  mode: 'same camera, same tree field; baseline = 3D proxy, hybrid = near 3D + far impostors',
  baseline: baseline?.result ?? null,
  hybrid: hybrid?.result ?? null,
  triangleRatio: ratio,
  checks,
  pageErrors,
  consoleErrors,
  fatal: {baseline: baseline?.fatal ?? null, hybrid: hybrid?.fatal ?? null},
};
mkdirSync(OUT_DIR, {recursive: true});
writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);

console.log(JSON.stringify(report, null, 2));
if (!ok) {
  console.error('IMPOSTOR LOD A/B FAILED');
  process.exitCode = 1;
} else {
  console.log('IMPOSTOR LOD A/B CHECK PASS (functional WebGL evidence only, not FPS)');
}
