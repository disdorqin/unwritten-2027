import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(root, '.evidence/engine-perf/fj01-molten-webgl');
const packDir = resolve(root, 'docs/交流区/现役/3.3-Friend1-FJ01-熔岩WebGL2图证');
const port = 5235;
const base = `http://127.0.0.1:${port}`;
const failures = [];
const gates = [];

function gate(name, ok, detail) {
  gates.push({ name, ok, detail });
  console.log(`[fj01] ${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
  if (!ok) failures.push(name);
}

async function waitServer(url, timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* retry */ }
    await new Promise(done => setTimeout(done, 250));
  }
  throw new Error(`vite did not answer at ${url}`);
}

const sha = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim();

const vite = spawn(process.execPath, [
  resolve(root, 'node_modules/vite/bin/vite.js'),
  resolve(root, 'tools/voxel-tavern'),
  '--port', String(port), '--strictPort', '--logLevel', 'silent',
], { cwd: root, stdio: 'ignore' });

let browser;
try {
  await mkdir(evidenceDir, { recursive: true });
  await mkdir(packDir, { recursive: true });
  await waitServer(`${base}/friend1-molten-beads-review.html`);

  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', error => pageErrors.push(String(error)));

  await page.goto(`${base}/friend1-molten-beads-review.html`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__moltenWebgl?.ready === true, null, { timeout: 30000 });
  } catch (error) {
    console.log('[fj01] console errors:', JSON.stringify(consoleErrors, null, 2));
    console.log('[fj01] page errors:', JSON.stringify(pageErrors, null, 2));
    throw error;
  }

  const rendererInfo = await page.evaluate(() => window.__moltenWebgl.rendererInfo());
  gate('webgl2', rendererInfo.version.includes('WebGL 2'), rendererInfo.version);
  gate('real-gpu', !/SwiftShader/i.test(rendererInfo.renderer), rendererInfo.renderer);

  const near = await page.evaluate(() => window.__moltenWebgl.state());
  await page.screenshot({ path: resolve(packDir, 'ff01-molten-near.png') });
  gate('near-instances-640', near.instances === 640 && near.colors === 640, `instances=${near.instances} colors=${near.colors}`);
  gate('near-readable-15m', near.view === 'near' && near.distance <= 15 && near.visible === true, `distance=${near.distance.toFixed(2)} visible=${near.visible}`);
  gate('near-shader-v3', near.cacheKey === 'c2-molten-beads-near-read-15-v3', near.cacheKey);
  gate('near-draws', near.calls > 0 && near.triangles > 0, `calls=${near.calls} tris=${near.triangles}`);
  gate('near-pixels', near.samples.center.some(channel => channel > 20), `center=${near.samples.center.join(',')}`);

  const far = await page.evaluate(() => window.__moltenWebgl.setView('far'));
  await page.screenshot({ path: resolve(packDir, 'ff01-molten-far.png') });
  gate('far-gate-15m', far.view === 'far' && far.distance > 15 && far.visible === false, `distance=${far.distance.toFixed(2)} visible=${far.visible}`);

  const rgba = await page.evaluate(() => window.__moltenWebgl.probeRGBA());
  await page.screenshot({ path: resolve(packDir, 'ff01-molten-rgba.png') });
  gate('rgba-compiles', rgba.compiledPrograms >= 1 && rgba.errors.length === 0, `programs+${rgba.compiledPrograms} errors=${rgba.errors.length}`);
  gate('rgba-tint-pixel', rgba.pixel.some(channel => channel > 30), `pixel=${rgba.pixel.join(',')}`);

  const shaderErrors = [...consoleErrors, ...pageErrors].filter(text =>
    /THREE\.WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE/i.test(text));
  gate('no-errors-hidden', shaderErrors.length === 0 && consoleErrors.length === 0 && pageErrors.length === 0,
    `console=${consoleErrors.length} page=${pageErrors.length}`);

  const three = JSON.parse(await readFile(resolve(root, 'node_modules/three/package.json'), 'utf8')).version;
  const result = {
    commit: sha(),
    three,
    command: 'node tools/verify-c2-molten-beads-webgl.mjs',
    rendererInfo,
    near,
    far,
    rgba,
    consoleErrors,
    pageErrors,
    screenshots: ['ff01-molten-near.png', 'ff01-molten-far.png', 'ff01-molten-rgba.png'],
    gates,
    pass: failures.length === 0,
    at: new Date().toISOString(),
  };
  await writeFile(resolve(evidenceDir, 'result.json'), JSON.stringify(result, null, 2));
  await writeFile(resolve(packDir, 'ff01-molten-webgl-evidence.json'), JSON.stringify(result, null, 2));
  console.log(`[fj01] ${failures.length === 0 ? 'PASS' : 'FAIL'} gates=${gates.length} failures=${failures.join(',') || 'none'}`);
  console.log(`[fj01] renderer=${rendererInfo.renderer}`);
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  vite.kill();
}
