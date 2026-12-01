import {readFileSync, writeFileSync} from 'node:fs';

import {
  abbaVerdict,
  compareArms,
  extractScenarioFrames,
  orderDrift,
  summarizeArm,
} from '../tools/voxel-tavern/town-blockout/engine-perf/metrics/comparison.ts';

const args = process.argv.slice(2);

function take(flag) {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) return undefined;
  return args[index + 1];
}

function takeAll(flag) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === flag && index + 1 < args.length) values.push(args[index + 1]);
  }
  return values;
}

function usage() {
  console.error(
    'usage: node --import tsx tools/compare-engine-perf.mjs --candidate c.json [--baseline b1.json --baseline b2.json] [--site plaza] [--mark firstTurn] [--metric gapMs] [--threshold 5] [--drift 15] [--out file.json] [--fail-on-regress]',
  );
  process.exit(2);
}

if (args.includes('--help') || args.includes('-h')) usage();

const candidatePaths = takeAll('--candidate');
if (candidatePaths.length !== 1) usage();
const baselinePaths = takeAll('--baseline');
if (baselinePaths.length === 0) usage();
const site = take('--site');
const mark = take('--mark');
const metric = take('--metric') ?? 'gapMs';
const threshold = Number(take('--threshold') ?? 5);
const drift = Number(take('--drift') ?? 15);
const out = take('--out');
const failOnRegress = args.includes('--fail-on-regress');

function loadArm(path, label) {
  const document = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(document.runs)) throw new Error(`${path}: missing runs[]`);
  const frames = document.runs.flatMap((run) =>
    extractScenarioFrames(run, mark === undefined ? (site === undefined ? {} : {site}) : {site, mark}),
  );
  if (frames.length === 0) {
    const where = site === undefined ? '' : ` for site ${site}`;
    const window = mark === undefined ? '' : ` and mark ${mark}`;
    throw new Error(`${path}: no frames${where}${window}`);
  }
  return {label, path, frames};
}

const baselines = baselinePaths.map((path, index) => loadArm(path, `baseline#${index + 1}`));
const candidate = loadArm(candidatePaths[0], 'candidate');

function table(frames, label) {
  const summary = summarizeArm(frames, {metric});
  return `${label}: frames=${summary.count} mean=${summary.mean} p50=${summary.p50} p95=${summary.p95} p99=${summary.p99} max=${summary.max} long=${summary.longFrames} (${(summary.longFrameShare * 100).toFixed(1)}%)`;
}

console.log('metric:', metric, site === undefined ? '' : `site=${site}`, mark === undefined ? '' : `mark=${mark}`);
for (const arm of baselines) console.log(table(arm.frames, arm.label));
console.log(table(candidate.frames, candidate.label));

const verdict = baselines.length >= 2
  ? abbaVerdict(baselines.map((arm) => arm.frames), candidate.frames, {
      metric,
      thresholdPercent: threshold,
      driftTolerancePercent: drift,
    })
  : {
      verdict: compareArms(baselines[0].frames, candidate.frames, {metric, thresholdPercent: threshold}).verdict,
      drift: orderDrift(baselines.map((arm) => arm.frames), {metric, tolerancePercent: drift}),
      firstHalf: compareArms(baselines[0].frames, candidate.frames, {metric, thresholdPercent: threshold}),
      lastHalf: undefined,
      reasons: ['single baseline arm: only a directional comparison, not ABBA'],
    };

console.log('');
console.log('verdict:', verdict.verdict);
for (const reason of verdict.reasons) console.log(' -', reason);
if (verdict.lastHalf) {
  console.log(
    `p95 vs first baseline: ${verdict.firstHalf.p95DeltaPercent}% | vs last baseline: ${verdict.lastHalf.p95DeltaPercent}%`,
  );
} else {
  console.log(`p95 delta: ${verdict.firstHalf.p95DeltaPercent}%`);
}
console.log(`baseline p95s: ${verdict.drift.p95s.join(', ')} (spread ${verdict.drift.p95SpreadPercent}%)`);

const report = {
  schema: 'town-engine-perf/comparison@1',
  generatedAt: new Date().toISOString(),
  metric,
  site: site ?? null,
  mark: mark ?? null,
  thresholdPercent: threshold,
  driftTolerancePercent: drift,
  arms: {
    baselines: baselines.map((arm) => ({label: arm.label, path: arm.path, frames: arm.frames.length, summary: summarizeArm(arm.frames, {metric})})),
    candidate: {label: candidate.label, path: candidate.path, frames: candidate.frames.length, summary: summarizeArm(candidate.frames, {metric})},
  },
  verdict: {
    kind: verdict.verdict,
    reasons: verdict.reasons,
    drift: verdict.drift,
    firstHalf: verdict.firstHalf,
    lastHalf: verdict.lastHalf ?? null,
  },
  notes: [
    'p95 over frame gapMs is a wall-clock interval capped by vsync; it is not GPU time.',
    'ABBA means two baseline arms around one candidate arm; drift above the tolerance makes the result order-confounded.',
    'This tool only reads recorded evidence. It cannot prove the browser ran the expected code.',
  ],
};

if (out) {
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log('wrote', out);
}

if (failOnRegress && (verdict.verdict === 'regressed' || verdict.verdict === 'order-confounded')) {
  process.exit(1);
}
