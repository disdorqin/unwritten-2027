import {readFileSync} from 'node:fs';

import {
  abbaVerdict,
  extractScenarioFrames,
  summarizeArm,
} from '../tools/voxel-tavern/town-blockout/engine-perf/metrics/comparison.ts';

/**
 * Recorded-evidence self-check for the A/B/A comparator.
 *
 * The plaza batcher experiment (2026-11-29) is a known trap: its first baseline
 * arm is a cold browser and its last baseline arm is warm, so the candidate looks
 * 60% faster against the first arm and identical against the last one. If the
 * comparator ever starts reporting that pair as an improvement, every later
 * "verified" claim is suspect. This check keeps that refusal under the gate.
 */

const ARMS = {
  baselineFirst: '.evidence/engine-perf/pf03a-batcher-baseline.json',
  candidate: '.evidence/engine-perf/pf03a-batcher-candidate.json',
  baselineLast: '.evidence/engine-perf/pf03a-batcher-baseline2.json',
};
const SITE = 'plaza';
const MAX_P95_SPREAD_PERCENT = 50;

function frames(path) {
  const document = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(document.runs)) throw new Error(`${path}: missing runs[]`);
  const samples = document.runs.flatMap((run) => extractScenarioFrames(run, {site: SITE}));
  if (samples.length === 0) throw new Error(`${path}: no frames for site ${SITE}`);
  return samples;
}

const first = frames(ARMS.baselineFirst);
const candidate = frames(ARMS.candidate);
const last = frames(ARMS.baselineLast);

const verdict = abbaVerdict([first, last], candidate, {thresholdPercent: 5, driftTolerancePercent: 15});
const problems = [];

if (verdict.verdict !== 'order-confounded') {
  problems.push(`expected order-confounded, got ${verdict.verdict}`);
}
if (verdict.drift.p95SpreadPercent < MAX_P95_SPREAD_PERCENT) {
  problems.push(
    `expected the two baseline arms to drift more than ${MAX_P95_SPREAD_PERCENT}% p95, got ${verdict.drift.p95SpreadPercent}%`,
  );
}
if (verdict.firstHalf.p95DeltaPercent > -30) {
  problems.push(
    `expected the candidate to look at least 30% faster against the cold first arm, got ${verdict.firstHalf.p95DeltaPercent}%`,
  );
}
if (Math.abs(verdict.lastHalf.p95DeltaPercent) > 5) {
  problems.push(
    `expected the candidate to be within 5% of the warm last arm, got ${verdict.lastHalf.p95DeltaPercent}%`,
  );
}

const summary = {
  schema: 'town-engine-perf/abba-selfcheck@1',
  ok: problems.length === 0,
  site: SITE,
  frames: {
    baselineFirst: first.length,
    candidate: candidate.length,
    baselineLast: last.length,
  },
  p95s: verdict.drift.p95s,
  spreadPercent: verdict.drift.p95SpreadPercent,
  firstHalfDeltaPercent: verdict.firstHalf.p95DeltaPercent,
  lastHalfDeltaPercent: verdict.lastHalf.p95DeltaPercent,
  verdict: verdict.verdict,
  problems,
};

console.log(JSON.stringify(summary, null, 2));
if (problems.length > 0) {
  console.error('ABBA SELF-CHECK FAILED: the comparator no longer refuses the order-confounded batcher pair');
  process.exit(1);
}
console.log('ABBA SELF-CHECK PASS (the comparator still refuses the order-confounded pair)');
