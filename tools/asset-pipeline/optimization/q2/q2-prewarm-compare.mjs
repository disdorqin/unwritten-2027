// Q2 first-turn prewarm: before/after comparison across two harness evidence directories.
//
// Usage: node tools/asset-pipeline/optimization/q2/q2-prewarm-compare.mjs <beforeDir> <afterDir> [--out report.json]
//
// Compares the same (label, iteration, mode) records from two runs and, for every pair that
// has screenshots on both sides, measures pixel parity. The prewarm must not change the image:
// it only moves pipeline creation and uploads out of the interactive turn.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { PNG } = require(resolve(dirname(require.resolve('playwright-core/package.json')), 'lib/utilsBundle.js'));

const [beforeDir, afterDir, ...rest] = process.argv.slice(2);
if (!beforeDir || !afterDir) throw new Error('usage: q2-prewarm-compare.mjs <beforeDir> <afterDir> [--out file]');
const outIndex = rest.indexOf('--out');
const outFile = outIndex >= 0 ? rest[outIndex + 1] : null;

function read(dir) {
  const file = resolve(dir, 'evidence.json');
  if (!existsSync(file)) throw new Error('missing evidence.json in ' + dir);
  return JSON.parse(readFileSync(file, 'utf8'));
}

function compare(a, b) {
  const x = PNG.sync.read(a);
  const y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) throw new Error('frame sizes differ');
  let changed = 0, maxDelta = 0, sum = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    let delta = 0;
    for (let k = 0; k < 4; k++) {
      const diff = Math.abs(x.data[i + k] - y.data[i + k]);
      delta = Math.max(delta, diff);
      sum += diff;
    }
    if (delta) changed++;
    maxDelta = Math.max(maxDelta, delta);
  }
  return { changedPixels: changed, pixels: x.width * x.height, maxChannelDelta: maxDelta, meanAbsoluteChannelDelta: sum / x.data.length };
}

const key = record => [record.label, record.iteration, record.mode].join('/');
const before = new Map(read(beforeDir).results.filter(r => !r.error).map(r => [key(r), r]));
const after = new Map(read(afterDir).results.filter(r => !r.error).map(r => [key(r), r]));

const rows = [];
for (const [id, a] of after) {
  const b = before.get(id);
  if (!b) continue;
  const row = { id, backend: a.backend, renderer: a.device?.renderer ?? null };
  const pick = record => {
    const cold = (record.scenarios ?? []).find(s => s.phase === 'cold-turn');
    const hot = (record.scenarios ?? []).find(s => s.phase === 'hot-turn');
    const steady = (record.scenarios ?? []).find(s => s.phase === 'steady');
    const stat = s => s ? {
      fps: s.active.fps, p95: s.active.frameMs?.p95 ?? null, p99: s.active.frameMs?.p99 ?? null,
      max: s.active.frameMs?.max ?? null, over25: s.active.longFrames.over25,
      over50: s.active.longFrames.over50, over100: s.active.longFrames.over100,
    } : null;
    return { coldTurn: stat(cold), hotTurn: stat(hot), steady: stat(steady),
      retainedDelta: (record.scenarios ?? []).filter(s => s.phase === 'roundtrip').map(s => s.retainedDelta) };
  };
  row.before = pick(b);
  row.after = pick(a);
  const shotA = resolve(afterDir, a.screenshot ?? '');
  const shotB = resolve(beforeDir, b.screenshot ?? '');
  if (a.screenshot && b.screenshot && existsSync(shotA) && existsSync(shotB)) {
    row.pixels = compare(readFileSync(shotB), readFileSync(shotA));
  } else {
    row.pixels = null;
  }
  const prewarm = a.prewarm;
  if (prewarm) {
    const steps = prewarm.steps ?? [];
    const withDriver = steps.filter(s => s.driver);
    row.prewarm = {
      groups: prewarm.plan.groups, instances: prewarm.plan.instances, steps: steps.length,
      wallMs: prewarm.wallMs,
      maxStepRenderMs: steps.length ? Math.max(...steps.map(s => s.renderMs)) : null,
      // frameMs and per-step driver attribution only exist on newer evidence; report null, not 0.
      maxStepFrameMs: steps.some(s => typeof s.frameMs === 'number') ? Math.max(...steps.map(s => s.frameMs ?? 0)) : null,
      drain: prewarm.drain,
      pipelinesPerStep: withDriver.length === steps.length && steps.length ? steps.map(s => s.driver.renderPipelineCalls) : null,
      uploadsPerStep: withDriver.length === steps.length && steps.length ? steps.map(s => s.driver.uploadCalls) : null,
    };
  }
  rows.push(row);
}

const worst = rows.flatMap(r => [r.before?.coldTurn?.max, r.after?.coldTurn?.max]).filter(v => typeof v === 'number');
const report = {
  scope: 'isolated Q2 GPU harness; not a production FPS gate',
  beforeDir, afterDir,
  note: 'OS/driver shader caches are not cleared between runs; each sample uses a fresh browser process.',
  rows,
  summary: {
    pairs: rows.length,
    pixelIdenticalPairs: rows.filter(r => r.pixels && r.pixels.changedPixels === 0).length,
    pixelComparedPairs: rows.filter(r => r.pixels).length,
    coldTurnMaxBeforeMs: worst.length ? Math.max(...rows.map(r => r.before?.coldTurn?.max ?? 0)) : null,
    coldTurnMaxAfterMs: rows.length ? Math.max(...rows.map(r => r.after?.coldTurn?.max ?? 0)) : null,
    longFramesBefore: rows.reduce((n, r) => n + (r.before?.coldTurn?.over100 ?? 0), 0),
    longFramesAfter: rows.reduce((n, r) => n + (r.after?.coldTurn?.over100 ?? 0), 0),
  },
};
if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.summary, null, 2));
for (const row of rows) {
  const b = row.before?.coldTurn, a = row.after?.coldTurn;
  console.log(`${row.id}  cold max ${b?.max?.toFixed?.(1)} -> ${a?.max?.toFixed?.(1)} ms  >100ms ${b?.over100} -> ${a?.over100}` +
    `  pixels ${row.pixels ? row.pixels.changedPixels : 'n/a'}` +
    (row.prewarm ? `  prewarm ${row.prewarm.steps} steps, max step frame ${row.prewarm.maxStepFrameMs === null ? 'n/a' : row.prewarm.maxStepFrameMs.toFixed(1)} ms` : ''));
}
