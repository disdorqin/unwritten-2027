// Runs the Dawn pipeline-cost probe in a real headless Chrome and prints the result.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const out = resolve(root, 'artifacts/q2-pipeline-probe', new Date().toISOString().replace(/:/g, '-'));
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root, optimizeDeps: { include: [] },
  server: { host: '127.0.0.1', port: Number(process.env.Q2_PROBE_PORT ?? 3211), strictPort: true, watch: null }, logLevel: 'error' });
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 320 } });
    const issues = [];
    page.on('pageerror', e => issues.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) issues.push(m.text().slice(0, 300)); });
    page.on('response', r => { if (r.status() >= 400 && !/favicon/i.test(r.url())) issues.push(r.status() + ' ' + r.url()); });
    await page.goto(base + 'q2-pipeline-probe.html?rounds=' + (process.env.Q2_PROBE_ROUNDS ?? 6));
    await page.waitForFunction(() => window.__Q2_PIPELINE_PROBE__, undefined, { timeout: 120000 });
    const envelope = await page.evaluate(() => window.__Q2_PIPELINE_PROBE__);
    if (!envelope.ok) throw new Error(envelope.error + ' ' + (envelope.stack ?? ''));
    if (issues.length) { console.error('ISSUES:', JSON.stringify(issues, null, 2)); throw new Error('page issues: ' + issues.join(' | ')); }
    writeFileSync(resolve(out, 'probe.json'), JSON.stringify(envelope.result, null, 2));
    console.log(JSON.stringify(envelope.result.summary, null, 2));
    for (const row of envelope.result.rows) {
      console.log(`${row.mode.padEnd(16)} seed ${row.seed}  create ${row.createCallMs.toFixed(1)}  precreate ${row.precreateMs.toFixed(1)}  firstUse ${row.firstUseMs.toFixed(1)}  warm ${row.warmUseMs.toFixed(1)}`);
    }
    console.log('Evidence', out);
  } finally { await browser.close(); }
} finally { await server.close(); }
