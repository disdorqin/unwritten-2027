import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('PlayCanvas ceremony host mounts, paints and tears down in isolated Chromium', { timeout: 60_000 }, async () => {
  const code = (await build({
    entryPoints: ['tests/world-v4/ceremony/host.browser.ts'], bundle: true, write: false, platform: 'browser', format: 'iife',
  })).outputFiles[0].text;
  const server = createServer((req, res) => {
    if (req.url === '/runtime.js') { res.setHeader('content-type', 'text/javascript'); res.end(code); return; }
    res.setHeader('content-type', 'text/html'); res.end('<!doctype html><html><body style="margin:0"><script src="/runtime.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined),
      headless: true, args: ['--disable-gpu'],
    });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const result = await page.evaluate(() => window.runCeremonyHostBrowser());
    assert.deepEqual(errors, []);
    assert.equal(result.clientALabels, 9);
    assert.equal(result.clientBLabels, 9);
    assert.equal(result.overlayCount, 2);
    assert.ok(result.cuesA.includes('new-year'));
    assert.ok(result.cuesB.includes('new-year'));
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
