/* J-B01 strip walk: rotate via real mouse drag, walk E along the pinewood
   explicit-collision strip (E224..255), verify continuous supported traversal.
   Session-only DualGestureSource shim as before. */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const PORT = Number(process.env.A_SLICE_PORT ?? 3197);
const URL = `http://127.0.0.1:${PORT}/v4-slice.html?assets=/vertical-slice`;
const OUT = 'assets-source/world-v4/legacy/runtime';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.route('**/node_modules/.vite/deps/playcanvas.js*', async (route) => {
  const response = await route.fetch();
  let body = await response.text();
  const BUG = `    if (layout) {\n      this.layout = layout;\n    }\n    this._leftJoystick = new VirtualJoystick();\n    this._rightJoystick = new VirtualJoystick();`;
  if (body.includes(BUG)) body = body.replace(BUG, `    this._leftJoystick = new VirtualJoystick();\n    this._rightJoystick = new VirtualJoystick();\n    if (layout) {\n      this.layout = layout;\n    }`);
  await route.fulfill({ response, body });
});

const read = async (tag) => {
  const diag = await page.evaluate(() => document.querySelector('#diag')?.innerText ?? '');
  const line = diag.split('\n').find((l) => l.startsWith('local:')) ?? '';
  const m = line.match(/E(-?[\d.]+) N(-?[\d.]+) H(-?[\d.]+) yaw=(-?[\d.]+)°/);
  console.log(tag, line.trim());
  return m ? { e: +m[1], n: +m[2], h: +m[3], yaw: +m[4] } : null;
};

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(20000);
const start = await read('start');

// drag-look: turn to face East (target yaw -90° from 0 => drag left/right by sign of lookDx)
await page.mouse.move(640, 400);
await page.mouse.down();
for (let i = 0; i < 12; i++) { await page.mouse.move(640 - 30 * i, 400, { steps: 2 }); await page.waitForTimeout(40); }
await page.mouse.up();
await page.waitForTimeout(300);
const turned = await read('after-look');

// walk forward along the strip
await page.keyboard.down('KeyW');
await page.waitForTimeout(6000);
await page.keyboard.up('KeyW');
await page.waitForTimeout(500);
const walked = await read('after-walk-E');

const verdict = {
  turned: Boolean(turned && Math.abs(Math.abs(turned.yaw) - 90) < 30),
  stripTraversed: Boolean(start && walked && Math.abs(walked.e - start.e) > 5),
  hStable: Boolean(walked && Math.abs(walked.h - start.h) < 0.3),
  start, turned, walked,
};
console.log('VERDICT', JSON.stringify(verdict));
writeFileSync(`${OUT}/j-b01-strip-walk.json`, JSON.stringify({ capturedAt: new Date().toISOString(), url: URL, verdict, errors }, null, 2) + '\n');
console.log('PAGE_ERRORS', errors.slice(0, 5));
await browser.close();
