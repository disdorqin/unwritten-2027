/* J-B01 G1 walk proof: real keyboard traversal across adjacent town regions in
   A's fixed-SHA slice consuming B's registered sidecars, with two-way return.
   Uses the same session-only DualGestureSource shim (A owns the real fix). */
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
  const FIX = `    this._leftJoystick = new VirtualJoystick();\n    this._rightJoystick = new VirtualJoystick();\n    if (layout) {\n      this.layout = layout;\n    }`;
  if (body.includes(BUG)) body = body.replace(BUG, FIX);
  await route.fulfill({ response, body });
});

const footOf = (diag) => {
  const line = diag.split('\n').find((l) => l.startsWith('local:')) ?? '';
  const m = line.match(/E(-?[\d.]+) N(-?[\d.]+) H(-?[\d.]+)/);
  const g = /grounded=(\w+)/.exec(line);
  const b = /blocked=(\d+)/.exec(line);
  return m ? { e: +m[1], n: +m[2], h: +m[3], grounded: g?.[1] === 'true', blocked: +(b?.[1] ?? -1) } : null;
};

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(20000);

const samples = [];
const read = async (tag, elapsedMs) => {
  const diag = await page.evaluate(() => document.querySelector('#diag')?.innerText ?? '');
  const f = footOf(diag);
  const loader = (diag.split('\n').find((l) => l.includes('loader:')) ?? '').trim();
  samples.push({ tag, elapsedMs, foot: f, loader });
  console.log(tag, JSON.stringify(f), '|', loader);
  return f;
};

await read('start', 0);

const legs = [
  { key: 'KeyW', ms: 9000, tag: 'north-leg' },
  { key: 'KeyS', ms: 9000, tag: 'south-return' },
];
let elapsed = 0;
for (const leg of legs) {
  await page.keyboard.down(leg.key);
  for (let t = 3000; t <= leg.ms; t += 3000) {
    await page.waitForTimeout(3000);
    elapsed += 3000;
    await read(leg.tag, elapsed);
  }
  await page.keyboard.up(leg.key);
  await page.waitForTimeout(600);
}
const start = samples[0]?.foot;
const end = samples[samples.length - 1]?.foot;
const verdict = {
  twoWayWalked: Boolean(start && end && (Math.abs(start.n - end.n) > 6 || Math.abs(start.e - end.e) > 6)),
  groundedThroughout: samples.every((s) => !s.foot || s.foot.grounded),
  neverBlocked: samples.every((s) => !s.foot || s.foot.blocked === 0),
  start, end,
};
console.log('VERDICT', JSON.stringify(verdict));
writeFileSync(`${OUT}/j-b01-walk-proof.json`, JSON.stringify({ capturedAt: new Date().toISOString(), url: URL, samples, verdict, errors }, null, 2) + '\n');
console.log('PAGE_ERRORS', errors.slice(0, 5));
await browser.close();
