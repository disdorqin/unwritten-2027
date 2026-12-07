/**
 * Q2 GPU harness runner (Node/Playwright). Serial GPU: one browser, one page,
 * one asset at a time. Uses the project Vite dev server (npm run dev) started
 * by Playwright webServer, opens an ISOLATED headless Chrome context on the
 * harness page and collects window.__Q2_HARNESS__ evidence to disk.
 *
 * This is an independent one-shot API validation scene, NOT production FPS.
 * Device/renderer is recorded verbatim; software backends are labelled.
 */
import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.Q2_HARNESS_PORT ?? 3199);
const ROOT = process.cwd();
// artifacts/ is gitignored: real GPU evidence is archived but never committed,
// per the project's no-outputs-committed rule.
const OUT = resolve(ROOT, 'artifacts/q2-gpu-harness');
const SERVE = resolve(OUT, 'assets');
mkdirSync(SERVE, { recursive: true });

/**
 * C-line baked assets live in a different git worktree and are NOT tracked in
 * Q2. Copy the real UV2 GLB + lightmap PNG into gitignored artifacts/ so Vite
 * can serve them at /artifacts/q2-gpu-harness/assets/... without crossing
 * worktrees in the browser URL. Source is always the real C-line file.
 */
const C_BAKED = process.env.Q2_C_BAKED_ROOT
  ?? resolve(ROOT, '../window-c/public/models/world-v4/underground/native-lighting');
const BAKED_COPIES = [
  { src: 'camp-dormitory/lower-uv2.glb', dst: 'c-camp-dormitory-lower-uv2.glb', label: 'c-baked-dormitory-uv2' },
  { src: 'camp-dormitory/lower-lightmap-linear.png', dst: 'c-camp-dormitory-lower-lightmap.png', label: null },
];
for (const item of BAKED_COPIES) {
  const src = resolve(C_BAKED, item.src);
  if (existsSync(src)) copyFileSync(src, resolve(SERVE, item.dst));
  else console.error('[c-baked-missing]', src);
}
// C-line UV2 GLB embeds external URIs like ../../native-materials/T_VK_Wood_BC.png.
// From /artifacts/q2-gpu-harness/assets/ that resolves to /artifacts/native-materials/.
// Copy the REAL C-line textures there (gitignored); never fabricate placeholders.
const C_MATERIALS = resolve(C_BAKED, '../native-materials');
const SERVE_MATERIALS = resolve(ROOT, 'artifacts/native-materials');
mkdirSync(SERVE_MATERIALS, { recursive: true });
if (existsSync(C_MATERIALS)) {
  let copied = 0;
  for (const file of readdirSync(C_MATERIALS)) {
    if (file.toLowerCase().endsWith('.png')) {
      copyFileSync(resolve(C_MATERIALS, file), resolve(SERVE_MATERIALS, file));
      copied += 1;
    }
  }
  console.log(`[c-baked] copied ${copied} real textures to artifacts/native-materials`);
} else {
  console.error('[c-materials-missing]', C_MATERIALS);
}
const ASSETS = [
  { glb: '/assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb', label: 'tavern' },
  { glb: '/assets-source/world-v4/legacy/runtime/garden/alien-garden-isles.glb', label: 'forest-isles' },
  { glb: '/models/tavern.glb', label: 'shared-tavern-public' },
  { glb: '/artifacts/q2-gpu-harness/assets/c-camp-dormitory-lower-uv2.glb', label: 'c-baked-dormitory-uv2' },
];

function waitForHttp(url, timeoutMs = 60_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const r = await fetch(url);
        if (r.ok) return resolve();
      } catch { /* not ready */ }
      if (Date.now() - start > timeoutMs) return reject(new Error('vite-timeout'));
      setTimeout(tick, 500);
    };
    tick();
  });
}

async function main() {
  // Start the project's own Vite dev server on an isolated port (no second renderer).
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env },
  });
  let viteLog = '';
  vite.stdout.on('data', (d) => { viteLog += d.toString(); });
  vite.stderr.on('data', (d) => { viteLog += d.toString(); });

  let browser;
  try {
    await waitForHttp(`http://127.0.0.1:${PORT}/q2-gpu-harness.html`);
    // Default Chrome GPU path is verified to yield the real RTX 4060 via
    // ANGLE/D3D11 plus KHR_parallel_shader_compile. Forcing --use-angle=gl
    // produces FRAMEBUFFER_UNSUPPORTED / CONTEXT_LOST_WEBGL headless, so do
    // NOT add GL backend overrides here.
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.error('[browser:error]', m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() === 404) console.error('[browser:404]', r.url()); });

    const qs = ASSETS.map((a) => `glb=${encodeURIComponent(a.glb)}&label=${encodeURIComponent(a.label)}`).join('&');
    await page.goto(`http://127.0.0.1:${PORT}/q2-gpu-harness.html?${qs}`, { waitUntil: 'domcontentloaded' });
    try {
      await page.waitForFunction(() => Boolean((window).__Q2_HARNESS__), undefined, { timeout: 120_000 });
    } catch (e) {
      const diagText = await page.locator('#diag').textContent().catch(() => '<no diag>');
      console.error('[harness-timeout] diag=', diagText);
      throw e;
    }
    const result = await page.evaluate(() => (window).__Q2_HARNESS__);

    const reportPath = resolve(OUT, 'evidence.json');
    writeFileSync(reportPath, JSON.stringify(result, null, 2), 'utf8');

    // Save pixel evidence screenshots (strip data URL prefix).
    if (result.ok && Array.isArray(result.results)) {
      for (const ev of result.results) {
        if (ev.screenshotDataUrl?.startsWith('data:image/png;base64,')) {
          const b64 = ev.screenshotDataUrl.slice('data:image/png;base64,'.length);
          const imgPath = resolve(OUT, `frame-${ev.label}.png`);
          writeFileSync(imgPath, Buffer.from(b64, 'base64'));
          ev.screenshotDataUrl = `frame-${ev.label}.png`;
        }
      }
      writeFileSync(reportPath, JSON.stringify(result, null, 2), 'utf8');
    }

    console.log('=== Q2 GPU HARNESS EVIDENCE ===');
    console.log(JSON.stringify(result, null, 2).slice(0, 6000));
    console.log(`\nreport: ${reportPath}`);
    if (!result.ok) process.exitCode = 2;
  } finally {
    if (browser) await browser.close();
    vite.kill('SIGTERM');
    setTimeout(() => { if (!vite.killed) vite.kill('SIGKILL'); }, 2000);
  }
}

main().catch((err) => { console.error('harness-runner failed:', err); process.exitCode = 1; });
