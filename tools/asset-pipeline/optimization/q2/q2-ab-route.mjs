/** Local AB J-A02 built host only. Run: node --import tsx tools/asset-pipeline/optimization/q2/q2-ab-route.mjs */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { summarizeScenario } from '../../../../src/client/engine/diagnostics/q2/scenario-capture.ts';

/** Structurally read the same public stats as the AB FrameSampler. basic draw counts are published at the next tick. */
export async function beginWindow(page) {
  await page.evaluate(() => {
    const s = window.__uw4Slice, app = s.host.app, stats = app.stats;
    const frames = [], releases = [], memory = [], registered = new Map();
    let previous, activeMs = 0, pendingEnd, visibilityChanged = false;
    const onVisibility = () => { visibilityChanged = true; };
    document.addEventListener('visibilitychange', onVisibility);
    function record() {
      const hidden = document.hidden;
      if (previous) {
        const phase = hidden || previous.hidden ? 'hidden' : visibilityChanged ? 'recovering' : 'active';
        const frameMs = stats.frameTime;
        frames.push({ ...previous.frame, frameMs, phase, draws: stats.drawCallCount, triangles: null });
        if (phase === 'active') activeMs += frameMs;
      }
      previous = { hidden, frame: { frame: app.frame, cpuUpdateMs: stats.cpuUpdateTime,
        cpuRenderMs: stats.cpuRenderTime, vramBytes: stats.vramTotalBytes } };
      visibilityChanged = false;
      pendingEnd?.();
    }
    const listeners = [];
    function observe(asset) {
      if (registered.has(asset)) return;
      registered.set(asset, asset.once('unload', () => {
        releases.push({ resource: asset.type + '/' + asset.id });
        registered.delete(asset);
      }));
    }
    for (const asset of app.assets.list()) observe(asset);
    listeners.push(app.assets.on('add', observe), app.assets.on('load', observe), app.on('frameend', record));
    const detach = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      for (const listener of listeners) listener.off();
      for (const handle of registered.values()) handle.off();
      registered.clear();
    };
    const snapshot = checkpoint => memory.push({ checkpoint, cpuBytes: performance.memory?.usedJSHeapSize ?? null,
      gpuBytes: stats.vramTotalBytes, objects: app.assets.list().length,
      loadedContainers: s.containers.loadedCount, encodedContainerBytes: s.containers.loadedResourceBytes });
    snapshot('before');
    window.__q2RouteWindow = {
      activeMs: () => activeMs, snapshot,
      finish: () => new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          detach();
          delete window.__q2RouteWindow;
          reject(new Error('AB stopped producing frames before the measurement window ended'));
        }, 5000);
        pendingEnd = () => {
          clearTimeout(timeout);
          detach();
          delete window.__q2RouteWindow;
          resolve({ frames, memory, releases, budget: s.streaming.frameBudgetSummary });
        };
      }), detach,
    };
  });
}

async function groundedFoot(page) {
  return page.evaluate(() => {
    const s = window.__uw4Slice, p = s.sim.pose;
    const floor = s.support.query({ east:p.east, north:p.north, heightH:p.height + .5, maxDrop:1, domainId:s.presence.currentDomain });
    return { east:p.east, north:p.north, height:p.height, yaw:p.yaw, grounded:p.grounded, floor:floor?.canonicalId ?? null, domain:s.presence.currentDomain };
  });
}

// Same bearing-to-WASD octants and real support checks as ja02-v4-formal-dual-client.spec.ts.
const octants = [['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']];
async function walk(page, target, label) {
  const deadline = Date.now() + 80_000;
  let foot;
  do {
    foot = await groundedFoot(page);
    if (Math.hypot(target.east - foot.east, target.north - foot.north) < 5 && foot.grounded && foot.floor) return foot;
    const heading = Math.atan2(target.east - foot.east, target.north - foot.north) - foot.yaw;
    const keys = octants[((Math.round(heading / (Math.PI / 4)) % 8) + 8) % 8];
    try {
      for (const key of keys) await page.keyboard.down(key);
      await page.waitForTimeout(850);
    } finally { for (const key of keys) await page.keyboard.up(key); }
    await page.waitForTimeout(100);
  } while (Date.now() < deadline);
  throw new Error(label + ' did not reach supported foot: ' + JSON.stringify(foot));
}

async function main() {
  const target = new URL(process.env.Q2_AB_ORIGIN ?? 'http://127.0.0.1:8097');
  if (target.hostname !== '127.0.0.1' || target.protocol !== 'http:') throw new Error('Expected the original local J-A02 isolated host');
  const health = await fetch(new URL('/healthz', target), { redirect: 'error', signal: AbortSignal.timeout(5000) });
  const hostTag = await health.text();
  if (!health.ok || !hostTag.startsWith('v4-slice ja02 ')) throw new Error('Original local J-A02 host is not ready');
  const sessionId = randomUUID();
  const out = resolve('artifacts/q2-ab-route', sessionId + '.json');
  await mkdir(resolve(out, '..'), { recursive: true });
  const report = { sessionId, hostTag, scope: 'local AB v4 slice | plaza ↔ captured tavern site', started: new Date().toISOString(),
    route: [], runs: [], errors: [], completed: false, notMeasured: ['mobile', 'source-frame GPU timing', 'shader compilation', 'texture upload'] };
  const save = () => writeFile(out, JSON.stringify(report, null, 2));
  let browser;

  try {
    browser = await chromium.launch({ channel:process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless:true });
    const page = await browser.newPage({ viewport:{ width:960, height:540 } });
    page.on('pageerror', error => report.errors.push(String(error)));
    await page.goto(new URL('/?name=Q2-route', target).href);
    await page.waitForFunction(() => {
      const s = window.__uw4Slice, p = s?.sim.pose;
      return s?.presence.currentStatus === 'connected' && p.grounded &&
        s.loader.hasTraversableChunkAt(s.presence.currentDomain,p.east,p.north);
    }, undefined, { timeout:60_000 });
    const metadata = await page.evaluate(() => {
      const s = window.__uw4Slice, device = s.host.app.graphicsDevice;
      return { backend:s.host.backend, renderer:device.renderer ?? null, software:s.render.software,
        resolution:[device.width,device.height], hostAssetRoot:s.sliceBase, transport:s.presence.transportKind,
        modules:Array.from(document.querySelectorAll('script[type=module][src]'), el => new URL(el.src).pathname) };
    });
    const registryUrl = new URL(metadata.hostAssetRoot.replace(/\/$/, '') + '/legacy-world.registry.json', target);
    if (registryUrl.origin !== target.origin) throw new Error('Expected local registry');
    const registry = await fetch(registryUrl, { redirect:'error', signal:AbortSignal.timeout(15000) });
    if (!registry.ok) throw new Error('Active registry is unavailable');
    metadata.registrySha256 = createHash('sha256').update(Buffer.from(await registry.arrayBuffer())).digest('hex');
    Object.assign(report, { browser:browser.version(), metadata,
      memorySource:'CPU JS heap when exposed; GPU engine VRAM counters; objects = registered assets; after-return allows intentional warm cache retention' });
    const conditionId = JSON.stringify([hostTag, metadata, 'AB ground plaza/tavern']);
    const home = await groundedFoot(page);
    if (!home.floor) throw new Error('Home floor was not observed');
    const capture = async (phase, iteration, act) => {
      await beginWindow(page);
      let trip;
      try { trip = await act(); }
      finally {
        const observed = await page.evaluate(() => window.__q2RouteWindow.finish());
        report.runs.push({ ...summarizeScenario({ ...observed, sessionId, conditionId, phase, iteration, trip }),
          containerResidency: observed.memory.map(m => ({ at:m.checkpoint, containers:m.loadedContainers, sourceBytes:m.encodedContainerBytes })) });
        await save();
      }
    };
    await capture('steady', 1, async () => {
      await page.waitForFunction(() => window.__q2RouteWindow.activeMs() >= 60_000, undefined, { timeout:100_000, polling:500 });
    });
    const tavern = await page.evaluate(() => {
      const s = window.__uw4Slice;
      for (let r = 0; r <= 8; r += .5) for (let e = -r; e <= r; e += .5) for (let n = -r; n <= r; n += .5) {
        if (Math.max(Math.abs(e), Math.abs(n)) !== r) continue;
        const east = 159 + e, north = 230 + n;
        const floor = s.support.query({ east,north,heightH:16,maxDrop:24,domainId:s.presence.currentDomain });
        if (floor && !s.support.bodyBlocked({ east,north,radius:.27,standH:floor.topH,domainId:s.presence.currentDomain }))
          return { east,north,floor:floor.canonicalId };
      }
      return null;
    });
    if (!tavern || Math.hypot(tavern.east - home.east, tavern.north - home.north) <= 50) throw new Error('Required distant tavern-site support missing');
    report.route.push({ home, target:tavern });
    for (let iteration = 1; iteration <= 5; iteration++) {
      await capture('roundtrip', iteration, async () => {
        const via = await walk(page,tavern,'outbound');
        await page.evaluate(() => window.__q2RouteWindow.snapshot('occupied'));
        const back = await walk(page,home,'return');
        if (via.domain !== home.domain || back.domain !== home.domain ||
          Math.hypot(via.east - home.east,via.north - home.north) <= 50) throw new Error('Adjacent-region trip identity failed');
        // Report observed unloading and retained memory without forcing eviction of shared content.
        await page.evaluate(() => window.__q2RouteWindow.snapshot('after-return'));
        report.route.push({ iteration, via, back });
        const anchor = (tag, p) => [p.domain, tag].join('/');
        return { from:anchor('plaza',home), via:anchor('tavern-site',via), returnedTo:anchor('plaza',back) };
      });
    }
    if (report.errors.length) throw new Error('Host emitted runtime errors');
    report.completed = true;
  } catch (error) {
    report.errors.push(String(error));
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } finally { await save(); }
    console.log('Q2 AB route evidence', out);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
