/**
 * PF02-A 联合样板的真实像素校验：建筑合并、树木/路灯实例化、动态门保留并继续动画、
 * 拾取物/透明窗原样保留、体素 AO 压暗接触面、restore 恢复显示层。
 *
 * 只声明功能与几何/计数证据，不声明 FPS。
 */
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const OUT_DIR = resolve('.evidence/engine-perf');
const OUT_JSON = resolve(OUT_DIR, 'pf02a-compiler-sample.json');
const OUT_PNG = resolve(OUT_DIR, 'pf02a-compiler-sample.png');

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback;
};
const ROOT = resolve(argOf('--root', 'tools/voxel-tavern'));

const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  server: {host: '127.0.0.1', port: 5217, strictPort: false},
});
await server.listen();
const address = server.httpServer?.address();
if (address === null || typeof address === 'string') throw new Error('no vite port');
const url = `http://127.0.0.1:${address.port}/town-blockout/engine-perf-demo/compiler-sample.html`;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11'],
});
const page = await browser.newPage({viewport: {width: 960, height: 540}, deviceScaleFactor: 1});
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('favicon')) consoleErrors.push(message.text());
});

let sample = null;
let probe = null;
let fatal = null;
try {
  await page.goto(url, {waitUntil: 'load', timeout: 30000});
  await page.waitForFunction(() => window.__compilerSample !== undefined, undefined, {timeout: 30000});
  sample = await page.evaluate(() => window.__compilerSample);
  mkdirSync(OUT_DIR, {recursive: true});
  // 第一张截图是「代理渲染」证据（此时源网格仍被遮罩、代理组仍挂载）。
  await page.screenshot({path: OUT_PNG});
  probe = await page.evaluate(() => window.__compilerSampleProbe?.() ?? null);
  await page.screenshot({path: OUT_PNG.replace('.png', '-restored.png')});
} catch (error) {
  fatal = String(error);
}

const checks = {};
if (sample !== null && sample !== undefined) {
  const s = sample;
  const p = probe ?? {};
  const exempt = s.exempt ?? {};
  checks.noPageErrors = pageErrors.length === 0;
  checks.noConsoleErrors = consoleErrors.length === 0;
  checks.noGlError = s.glError === 0;
  checks.drawsReduced = s.callsAfter < s.callsBefore;
  checks.drawsReducedAtLeastFour = s.callsBefore - s.callsAfter >= 4;
  checks.buildingMerged = s.mergeBatches >= 1 && s.mergedMembers >= 2;
  checks.treesAndLampsInstanced = s.instanceBatches >= 4 && s.instancedPlacements >= 8;
  checks.dynamicDoorExempt = (exempt['dynamic-ancestor'] ?? 0) >= 1;
  checks.pickOrTransparentExempt = (exempt['pick-owner'] ?? 0) + (exempt['transparent'] ?? 0) >= 1;
  checks.doorStillAnimates = Math.abs(s.doorAngle1 - s.doorAngle0) > 0.08;
  checks.doorNotMasked = s.doorMask !== 0 && s.doorMasked === true;
  checks.sourceRootStillVisible = s.sourceVisible === true && p.sourceVisibleAfterRestore === true;
  checks.originalsMaskedDuringCompile = s.maskedCount >= 5 && (p.maskedDuring ?? 0) >= 5;
  checks.restoreUnmasksOriginals = p.maskedAfterRestore === 0;
  checks.proxiesDetachedOnRestore = p.proxiesDetached === 0;
  checks.aoBaked = (s.aoBakedGeometries ?? 0) >= 1 && (s.aoBakedVertices ?? 0) > 0;
  // 顶点色即 AO 乘数：光照后应落在 [minBrightness, 1] 区间，且墙角明显暗于
  // 开阔墙面的 1.0（用最大值做参照，避免依赖被遮挡的采样点）。
  checks.aoColorRange = s.aoVertexCount > 0 && s.aoMinColor >= 0.44 && s.aoMinColor <= 0.6 && s.aoMaxColor <= 1.0001 && s.aoMaxColor >= 0.99;
  checks.wallCornerDarkened = s.aoMaxColor > 0 && s.wallCornerBrightness > 0 && s.wallCornerBrightness / s.aoMaxColor < 0.94;
  checks.chunkCount = s.chunks >= 1;
}

const ok = fatal === null && Object.values(checks).every(Boolean);
mkdirSync(OUT_DIR, {recursive: true});
writeFileSync(OUT_JSON, `${JSON.stringify({
  schema: 'town-engine-perf/compiler-sample@1',
  ok,
  url,
  checks,
  stats: sample ?? null,
  probe,
  fatal,
  pageErrors,
  consoleErrors,
  notes: [
    'draws 来自 renderer.info（autoReset=false，单帧重置），不是预算声明。',
    'AO 亮度是 gl.readPixels 在固定相机下的窗口均值，不是感知校准。',
    '动态门与透明窗保留在原路径，因此不会消失也不会被冻结。',
  ],
}, null, 2)}\n`, 'utf8');

await browser.close();
await server.close();

console.log(JSON.stringify({ok, checks, fatal}, null, 2));
console.log(ok ? 'COMPILER SAMPLE PASS (functional evidence, layout counts and real pixels; not FPS)' : 'COMPILER SAMPLE FAIL');
process.exit(ok ? 0 : 1);
