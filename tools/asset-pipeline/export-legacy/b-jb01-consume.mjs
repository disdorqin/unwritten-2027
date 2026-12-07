/* J-B01 consumption driver: loads A's fixed-SHA vertical slice (read-only) and
   verifies the REAL new-engine loader consumes B's registered sidecars.
   NOTE: applies a session-only JS shim (Playwright route interception) for the
   PlayCanvas DualGestureSource constructor-order bug (layout setter calls
   read() before the virtual joysticks exist). No repo file is modified; A owns
   the real fix (construct default, then set layout). */
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

const PORT = Number(process.env.A_SLICE_PORT ?? 3197);
const URL = `http://127.0.0.1:${PORT}/v4-slice.html?assets=/vertical-slice`;
const OUT = 'assets-source/world-v4/legacy/runtime';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));

await page.route('**/node_modules/.vite/deps/playcanvas.js*', async (route) => {
  const response = await route.fetch();
  let body = await response.text();
  const BUG = `    if (layout) {\n      this.layout = layout;\n    }\n    this._leftJoystick = new VirtualJoystick();\n    this._rightJoystick = new VirtualJoystick();`;
  const FIX = `    this._leftJoystick = new VirtualJoystick();\n    this._rightJoystick = new VirtualJoystick();\n    if (layout) {\n      this.layout = layout;\n    }`;
  if (body.includes(BUG)) {
    body = body.replace(BUG, FIX);
    console.log('SHIM applied: DualGestureSource constructor order (session-only)');
  }
  await route.fulfill({ response, body });
});

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(22000);
const diag = await page.evaluate(() => document.querySelector('#diag')?.innerText ?? '');
console.log('=== DIAG ===');
console.log(diag);
console.log('PAGE_ERRORS', errors.slice(0, 5));
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/j-b01-consumption-diag.json`, JSON.stringify({ capturedAt: new Date().toISOString(), url: URL, shim: 'DualGestureSource ctor order (session-only)', diag, errors }, null, 2) + '\n');
await browser.close();
