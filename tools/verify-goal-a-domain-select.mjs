// Goal-A four landing domains: drive the real `select#domain` change event and
// wait for `domainHost.prepare()` to reach `ready` before measuring. Read-only
// against a checked-out Goal-A snapshot (`--base`); it never writes that tree.
//
//   node tools/verify-goal-a-domain-select.mjs --base http://127.0.0.1:5240 --out <dir>
//
// The preview page does not expose its renderer, so the only GPU number we can
// honestly take here is the page's own rAF cadence: 90 frames per domain after
// the host reports ready, with p50/p95/max of the inter-frame interval.
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const base = option('--base', 'http://127.0.0.1:5240');
const out = path.resolve(option('--out', '.evidence/engine-perf/ff05-a-domains'));
const PAGE = '/tools/voxel-tavern/town-blockout/alien-world/preview.html';
const DOMAINS = ['alien-red-landing', 'alien-red-quarry', 'alien-signal-relay', 'alien-signal-observatory'];

await mkdir(out, {recursive: true});
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--disable-gpu-driver-bug-workarounds'],
});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`${message.text()} @ ${message.location().url}`);
});

const result = {base, page: PAGE, domains: [], errors, startedAt: new Date().toISOString()};
try {
  await page.goto(base + PAGE, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForSelector('#domain option', {state: 'attached', timeout: 60000});
  await page.waitForFunction(() => document.querySelectorAll('#domain option').length >= 4, null, {timeout: 60000});
  const options = await page.$$eval('#domain option', nodes => nodes.map(node => node.value));
  result.options = options;
  // The first domain loads on boot; give it the same window as the others.
  await page.waitForTimeout(4000);
  for (const id of DOMAINS) {
    const state = {id};
    const started = Date.now();
    try {
      await page.selectOption('#domain', id);
      state.changed = true;
      await page.waitForFunction(
        selected => document.querySelector('#domain')?.value === selected
          && !/落区未切换/.test(document.querySelector('#field-status')?.textContent ?? ''),
        id,
        {timeout: 90000},
      );
      // The host swaps the scene inside prepare(); a couple of painted frames
      // after the status flips is what the review page shows as "loaded".
      await page.waitForTimeout(600);
      state.readyMs = Date.now() - started;
      state.status = await page.$eval('#field-status', node => node.textContent);
      state.raf = await page.evaluate(() => new Promise(resolve => {
        const gaps = [];
        let previous = performance.now();
        const tick = now => {
          gaps.push(now - previous);
          previous = now;
          if (gaps.length >= 90) {
            const sorted = gaps.slice(3).sort((a, b) => a - b);
            const at = q => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
            resolve({
              frames: gaps.length,
              p50: Number(at(0.5).toFixed(2)),
              p95: Number(at(0.95).toFixed(2)),
              max: Number(Math.max(...gaps).toFixed(2)),
              mean: Number((gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(2)),
            });
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }));
      state.shot = path.join(out, `${id}.png`);
      await page.screenshot({path: state.shot});
      state.ok = true;
    } catch (error) {
      state.ok = false;
      state.error = String(error);
    }
    result.domains.push(state);
    process.stdout.write(`[ff05-a] ${id}: ${state.ok ? 'ready' : 'FAIL'} ${state.readyMs ?? '-'}ms ${state.raf ? `raf p95 ${state.raf.p95}ms max ${state.raf.max}ms` : ''}\n`);
  }
} finally {
  await browser.close();
}
result.ok = result.domains.length === DOMAINS.length && result.domains.every(domain => domain.ok);
result.finishedAt = new Date().toISOString();
await writeFile(path.join(out, 'ff05-a-domains.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
if (!result.ok) process.exitCode = 1;
console.log(`[ff05-a] ${result.ok ? 'PASS' : 'FAIL'} ${out}`);
