import {spawn} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium} from 'playwright';

/**
 * Functional (not FPS) integration proof for engine-perf in a real browser.
 *
 * The demo page streams synthetic chunks through PerfEngine + WorkerMeshBuilder
 * + ThreeRenderPort with real WebGL. This script moves the foot between two
 * areas and checks that chunks are built, uploaded, swapped and later re-served
 * from the CPU cache without rebuilding. Headless WebGL only proves behaviour;
 * timings from this script are never release evidence.
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5201'));
const URL_UNDER_TEST = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/index.html`;
const OUT = value('--out', '.evidence/engine-perf/integration-browser.json');
const software = flag('--software');
const launchArgs = software
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=d3d11'];

async function waitForServer(url, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // the dev server is still binding
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function startServer() {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'tools/voxel-tavern', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const ready = await waitForServer(URL_UNDER_TEST);
  if (!ready) {
    child.kill();
    throw new Error('vite dev server did not become ready');
  }
  return child;
}

function phase(stats) {
  return {
    frames: stats.frames,
    shown: stats.engine.shown,
    chunks: stats.engine.chunks,
    resident: stats.engine.resident,
    gpuBytes: stats.engine.gpuBytes,
    cpuBytes: stats.engine.cpuBytes,
    cacheHits: stats.engine.cacheHits,
    buildsCompleted: stats.engine.buildsCompleted,
    uploadsCompleted: stats.engine.uploadsCompleted,
    buildsInFlight: stats.builder.inFlight,
    workers: stats.builder.workers,
    crashes: stats.builder.crashes,
    portShown: stats.port.shown,
    portUploads: stats.port.uploads,
    drawCalls: stats.draw.calls,
    triangles: stats.draw.triangles,
    visibilityFrames: stats.visibility.frames,
    visibilityTests: stats.visibility.tests,
    errors: stats.errors,
  };
}

const result = {ok: false, url: URL_UNDER_TEST, software, phases: {}, checks: {}, errors: []};

let server = null;
let browser = null;
try {
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({channel: 'chrome', headless: true, args: launchArgs});
  const page = await browser.newPage({viewport: {width: 960, height: 540}});
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto(URL_UNDER_TEST, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(() => window.__enginePerfIntegration?.ready === true, null, {timeout: 60000});

  const runPhase = async (name, east, north, frames) => {
    await page.evaluate(([nextEast, nextNorth]) => window.__enginePerfIntegration.setFoot(nextEast, nextNorth), [east, north]);
    await page.evaluate((count) => window.__enginePerfIntegration.waitFrames(count), frames);
    const stats = await page.evaluate(() => window.__enginePerfIntegration.stats());
    result.phases[name] = phase(stats);
    return stats;
  };

  const origin = await runPhase('origin', 0, 0, 120);
  const moved = await runPhase('moved', 420, 120, 200);
  const returned = await runPhase('returned', 0, 0, 200);

  const checks = result.checks;
  checks.ready = true;
  checks.noPageErrors = pageErrors.length === 0;
  checks.noEngineErrors = [...origin.errors, ...moved.errors, ...returned.errors].length === 0;
  checks.workersUsed = origin.builder.workers === 2;
  checks.originStreamed = origin.engine.shown >= 1 && origin.port.shown >= 1 && origin.engine.buildsCompleted >= 1;
  checks.movedStreamed = moved.engine.shown >= 1 && moved.engine.chunks >= 30;
  checks.movedBuiltNewChunks = moved.engine.buildsCompleted > origin.engine.buildsCompleted;
  checks.gpuBounded = moved.engine.gpuBytes > 0 && moved.engine.gpuBytes <= 96 * 1024 * 1024;
  checks.returnedCacheReuse = returned.engine.cacheHits > moved.engine.cacheHits;
  checks.returnedNoRebuild = returned.engine.buildsCompleted === moved.engine.buildsCompleted;
  checks.drawsRendered = returned.draw.calls > 0 && returned.draw.triangles > 0;
  checks.visibilityRan = returned.visibility.frames >= 190 && returned.visibility.tests > 0;
  checks.noWorkerCrashes = [origin, moved, returned].every((stats) => stats.builder.crashes === 0);

  result.pageErrors = pageErrors;
  result.ok = Object.values(checks).every(Boolean);
  result.summary = Object.fromEntries(Object.entries(checks).map(([name, ok]) => [name, ok]));
} catch (error) {
  result.errors.push(error instanceof Error ? error.message : String(error));
} finally {
  try {
    await browser?.close();
  } catch {
    // best effort
  }
  server?.kill();
}

mkdirSync(dirname(OUT), {recursive: true});
writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify({ok: result.ok, phases: result.phases, checks: result.checks, errors: result.errors}, null, 2));
if (!result.ok) {
  console.error('ENGINE PERF INTEGRATION FAIL');
  process.exitCode = 1;
} else {
  console.log('ENGINE PERF INTEGRATION PASS (functional evidence only, not FPS)');
}
