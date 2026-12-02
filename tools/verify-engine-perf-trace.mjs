#!/usr/bin/env node
/**
 * CPU attribution for the frames that hurt.
 *
 * `verify-engine-perf-profile.mjs` answers "which frame was slow" from real
 * browser telemetry. This tool answers "what was the main thread doing while
 * that frame took 2 seconds", using V8 sampling plus the per-frame bookkeeping
 * injected into the viewer module. It rides on the same Playwright route
 * injection as the profile tool, so nothing in the game source changes.
 *
 * Usage:
 *   node tools/verify-engine-perf-trace.mjs --site plaza --steps 48 \
 *     --out .evidence/engine-perf/trace-plaza.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const ORIGIN = 'http://127.0.0.1:5200';
const VIEWER_ENTRY = 'town-blockout.html';

function parseArgs(argv) {
  const flags = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) continue;
    const name = token.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) flags.set(name, true);
    else { flags.set(name, next); index += 1; }
  }
  return {
    site: String(flags.get('site') ?? 'plaza'),
    steps: Number(flags.get('steps') ?? 48),
    width: Number(flags.get('width') ?? 1280),
    height: Number(flags.get('height') ?? 720),
    settle: Number(flags.get('settle') ?? 2),
    interval: Number(flags.get('interval') ?? 200),
    browser: String(flags.get('browser') ?? 'chrome'),
    swiftshader: Boolean(flags.get('swiftshader')),
    cold: Boolean(flags.get('cold')),
    noServer: Boolean(flags.get('no-server')),
    out: flags.get('out') ? String(flags.get('out')) : '.evidence/engine-perf/trace.json',
  };
}

const SITES = {
  plaza: { jump: '广场南侧', lookEast: 0, lookNorth: 159 },
  craterRim: { jump: '陨石坑口', lookEast: 0, lookNorth: 20 },
  ridgePass: { jump: '山口', lookEast: 0, lookNorth: 0 },
  northForest: { jump: '北侧森林街区', lookEast: 159, lookNorth: 219.5 },
  iceRink: { jump: '冰湖雪球场', lookEast: 0, lookNorth: 0 },
  station: { jump: '火车站', lookEast: 0, lookNorth: 0 },
};

const INJECTION_TAIL = `
;globalThis.__enginePerf = (() => {
  const ep = { frames: [], marks: [], profile: null };
  let lastRenderStart = 0;
  ep.state = () => ({
    east: x, north: n, ground: walkRender.y, yaw, pitch,
    walking: walkingAxes().forward !== 0 || walkingAxes().right !== 0,
    seating: seated === true, canvas: renderer.domElement.isConnected,
  });
  ep.lookAt = (targetEast, targetNorth, tilt) => {
    yaw = Math.atan2(targetEast - x, targetNorth - n);
    if (Number.isFinite(tilt)) pitch = tilt;
    return { yaw, pitch };
  };
  ep.jump = (label) => {
    selector.value = label;
    const ok = visitSelectedDestination();
    return { ok, ...ep.state() };
  };
  ep.mark = (name) => { ep.marks.push({ name, at: performance.now(), frame: ep.frames.length }); };
  ep.memory = () => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs?.length ?? null,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  });
  renderer.domElement.addEventListener('town-frame-profile', (event) => {
    ep.profile = event.detail ?? null;
  });
  const renderFrame = renderer.render.bind(renderer);
  renderer.render = (targetScene, targetCamera) => {
    lastRenderStart = performance.now();
    renderFrame(targetScene, targetCamera);
    ep.lastRenderMs = performance.now() - lastRenderStart;
  };
  const raf = window.requestAnimationFrame.bind(window);
  let last = performance.now();
  const tick = (now) => {
    ep.frames.push({
      at: now,
      gapMs: now - last,
      renderMs: ep.lastRenderMs ?? null,
      draws: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    });
    ep.lastRenderMs = null;
    last = now;
    raf(tick);
  };
  raf(tick);
  return ep;
})();
`;

async function waitForServer(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function startDevServer() {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'tools/voxel-tavern', '--port', '5200', '--strictPort'], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true,
  });
  let exited = false;
  child.on('exit', (code) => { exited = true; if (code) console.warn(`[perf-trace] dev server exit ${code}`); });
  const ok = await waitForServer(`${ORIGIN}/${VIEWER_ENTRY}`);
  if (!ok) throw new Error('dev server did not become ready on 5200');
  return { stop: () => { if (!exited) child.kill(); }, exited: () => exited };
}

const waitFrames = (page, count) => page.evaluate((n) => new Promise((resolve) => {
  let seen = 0;
  const step = () => { seen += 1; if (seen >= n) resolve(); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), count);

export function functionTable(profile, clock) {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const selfMicros = new Map();
  // CDP timestamps are monotonic microseconds relative to the browser process,
  // not to performance.now(); map them linearly onto the page timeline that the
  // frame records use. Both clocks advance at the same rate, so the relative
  // position inside the profile window is exact.
  const span = Math.max(1, profile.endTime - profile.startTime);
  const scale = (clock.stopPageMs - clock.startPageMs) / span;
  let current = profile.startTime;
  for (let index = 0; index < profile.samples.length; index += 1) {
    current = index === 0 ? profile.startTime : current + profile.timeDeltas[index];
    const node = byId.get(profile.samples[index]);
    if (!node) continue;
    const callFrame = node.callFrame;
    const key = `${callFrame.functionName || '(anonymous)'} @ ${callFrame.url.replace(/^http:\/\/127\.0\.0\.1:\d+\//, '')}:${callFrame.lineNumber + 1}`;
    const item = selfMicros.get(key) ?? { key, micros: 0, hits: 0, samples: [] };
    item.micros += index === 0 ? 0 : profile.timeDeltas[index];
    item.hits += 1;
    item.samples.push(clock.startPageMs + (current - profile.startTime) * scale);
    selfMicros.set(key, item);
  }
  return [...selfMicros.values()].sort((a, b) => b.micros - a.micros);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const site = SITES[options.site];
  if (!site) throw new Error(`unknown --site ${options.site}; known: ${Object.keys(SITES).join(', ')}`);
  const server = options.noServer ? null : await startDevServer();
  const args = ['--use-gl=angle', options.swiftshader ? '--use-angle=swiftshader' : '--use-angle=d3d11', '--ignore-gpu-blocklist'];
  if (options.swiftshader) args.push('--enable-unsafe-swiftshader');
  // Cold arms: no GPU shader/program cache, matching the profile tool's --cold.
  if (options.cold) args.push('--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache');
  const browser = await chromium.launch({ channel: options.browser, headless: true, args });
  const context = await browser.newContext({ viewport: { width: options.width, height: options.height } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/town-blockout/viewer.ts*', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body + INJECTION_TAIL });
  });
  const result = { generatedAt: new Date().toISOString(), site: options.site, options, errors: pageErrors };
  try {
    await page.goto(`${ORIGIN}/${VIEWER_ENTRY}?profile`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#scene canvas');
      const failed = document.getElementById('town-entry-error');
      return (Boolean(canvas) && !document.body.classList.contains('town-entry-pending')) || Boolean(failed && !failed.hidden);
    }, undefined, { timeout: 120000 });
    const failure = await page.evaluate(() => {
      const node = document.getElementById('town-entry-error');
      return node && !node.hidden ? node.textContent?.trim() : null;
    });
    if (failure) throw new Error(`entry failed: ${failure}`);
    await page.waitForFunction(() => globalThis.__enginePerf && globalThis.__enginePerf.frames.length > 10, undefined, { timeout: 120000 });
    const canvas = page.locator('#scene canvas');
    await canvas.click({ position: { x: 40, y: 40 } });
    const epochOffsetMs = await page.evaluate(() => Date.now() - performance.now());

    const cdp = await context.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: options.interval });
    await cdp.send('Profiler.start');
    const profStartMs = await page.evaluate(() => performance.now());

    const startState = await page.evaluate((label) => globalThis.__enginePerf.jump(label), site.jump);
    await waitFrames(page, 4);
    await page.evaluate(({ lookEast, lookNorth }) => globalThis.__enginePerf.lookAt(lookEast, lookNorth, -0.05), site);
    await page.evaluate(() => globalThis.__enginePerf.mark('turnStart'));
    for (let step = 0; step < options.steps; step += 1) {
      await page.evaluate((yaw) => {
        const current = globalThis.__enginePerf.state();
        globalThis.__enginePerf.lookAt(current.east + Math.sin(yaw) * 40, current.north + Math.cos(yaw) * 40, -0.05);
      }, (step / options.steps) * Math.PI * 2);
      await waitFrames(page, 1 + options.settle);
    }
    await page.evaluate(() => globalThis.__enginePerf.mark('turnEnd'));
    const { profile } = await cdp.send('Profiler.stop');
    const profStopMs = await page.evaluate(() => performance.now());
    const framesData = await page.evaluate(() => ({
      frames: globalThis.__enginePerf.frames,
      marks: globalThis.__enginePerf.marks,
      profile: globalThis.__enginePerf.profile,
      memory: globalThis.__enginePerf.memory(),
      state: globalThis.__enginePerf.state(),
    }));

    const selfTimes = await functionTable(profile, { startPageMs: profStartMs, stopPageMs: profStopMs });
    const sampleTimes = selfTimes.flatMap((item) => item.samples);
    result.profileSpan = {
      startTime: profile.startTime,
      endTime: profile.endTime,
      sampleCount: profile.samples.length,
      epochOffsetMs,
      startPageMs: profStartMs,
      stopPageMs: profStopMs,
      firstSampleMs: sampleTimes.length ? Math.min(...sampleTimes) : null,
      lastSampleMs: sampleTimes.length ? Math.max(...sampleTimes) : null,
    };
    const frames = framesData.frames;
    const gaps = frames.map((frame, index) => ({ index, ...frame })).sort((a, b) => b.gapMs - a.gapMs).slice(0, 6);
    // Attribute samples to the slowest frame windows (previous frame end .. this frame at).
    const windows = gaps.map((gap) => ({
      gapMs: gap.gapMs,
      frameIndex: gap.index,
      renderMs: gap.renderMs,
      draws: gap.draws,
      fromMs: (gap.index > 0 ? frames[gap.index - 1].at : gap.at - gap.gapMs),
      toMs: gap.at,
    }));
    const attributed = windows.map((window) => {
      const from = window.fromMs;
      const to = window.toMs;
      const tally = new Map();
      for (const item of selfTimes) {
        for (const at of item.samples) {
          if (at < from || at > to) continue;
          tally.set(item.key, (tally.get(item.key) ?? 0) + 1);
        }
      }
      return {
        ...window,
        top: [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
          .map(([key, hits]) => ({ key, hits, micros: hits * options.interval })),
      };
    });

    result.startState = startState;
    result.endState = framesData.state;
    result.memory = framesData.memory;
    result.profile = framesData.profile;
    result.slowestFrames = windows;
    result.slowestFramesAttribution = attributed;
    result.topSelfTime = selfTimes.slice(0, 40).map((item) => ({
      key: item.key, micros: Math.round(item.micros), hits: item.hits,
    }));
    result.turnWindow = (() => {
      const start = framesData.marks.find((mark) => mark.name === 'turnStart');
      const end = framesData.marks.find((mark) => mark.name === 'turnEnd');
      if (!start || !end) return null;
      const inWindow = frames.filter((frame) => frame.at >= start.at && frame.at <= end.at);
      const withRender = inWindow.filter((frame) => frame.renderMs !== null);
      const sorted = withRender.map((frame) => frame.renderMs).sort((a, b) => a - b);
      const pct = (p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
      return {
        frames: inWindow.length,
        renderP50: pct(0.5), renderP95: pct(0.95), renderMax: sorted.at(-1) ?? null,
      };
    })();
  } finally {
    await browser.close();
    server?.stop();
  }
  const output = resolve(ROOT, options.out);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`[perf-trace] ${options.site}: turn ${JSON.stringify(result.turnWindow)}`);
  for (const window of result.slowestFrames.slice(0, 3)) {
    console.log(`[perf-trace] gap ${window.gapMs.toFixed(1)}ms frame#${window.frameIndex} render ${window.renderMs?.toFixed(1) ?? 'n/a'}ms draws ${window.draws}`);
    const attribution = result.slowestFramesAttribution.find((item) => item.frameIndex === window.frameIndex);
    for (const entry of attribution?.top.slice(0, 4) ?? []) {
      console.log(`    ${(entry.micros / 1000).toFixed(1)}ms ${entry.key}`);
    }
  }
  console.log(`[perf-trace] evidence -> ${output}`);
}

if(process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
