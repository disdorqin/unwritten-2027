import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
  abbaVerdict,
  compareArms,
  extractRunFrames,
  extractScenarioFrames,
  orderDrift,
  percentile,
  summarizeArm,
  type FrameSample,
} from '../tools/voxel-tavern/town-blockout/engine-perf/metrics/comparison.ts';

function frame(gapMs: number, extra: Partial<FrameSample> = {}): FrameSample {
  return {
    gapMs,
    renderMs: gapMs / 2,
    gpuMs: null,
    draws: 500,
    triangles: 1_000_000,
    bufferBytes: 0,
    shaderCompiles: 0,
    ...extra,
  };
}

/** `count` frames around `value` with a small deterministic wobble, so p95 lands predictably. */
function arm(value: number, count = 40, extra: Partial<FrameSample> = {}): FrameSample[] {
  return Array.from({length: count}, (_, index) => frame(value + (index % 3) * 0.1, extra));
}

describe('comparison: percentiles and summaries', () => {
  it('computes nearest-rank percentiles and refuses empty input', () => {
    assert.equal(percentile([], 95), 0);
    assert.equal(percentile([4, 1, 3, 2], 50), 2);
    assert.equal(percentile([4, 1, 3, 2], 95), 4);
    assert.equal(percentile([1, 2, 3, 4], 100), 4);
  });

  it('summarizes frames with long-frame accounting and drops missing gpu values', () => {
    const frames = [frame(16), frame(20), frame(120), frame(17), frame(18)];
    const summary = summarizeArm(frames);
    assert.equal(summary.count, 5);
    assert.equal(summary.max, 120);
    assert.equal(summary.longFrames, 1);
    assert.equal(summary.longFrameShare, 0.2);
    const gpu = summarizeArm(frames, {metric: 'gpuMs'});
    assert.equal(gpu.count, 0);
  });
});

describe('comparison: arm deltas', () => {
  it('calls a large p95 drop an improvement', () => {
    const result = compareArms(arm(20), arm(12));
    assert.equal(result.verdict, 'improved');
    assert.ok(result.p95DeltaPercent < -30);
  });

  it('calls a large p95 rise a regression', () => {
    const result = compareArms(arm(20), arm(30));
    assert.equal(result.verdict, 'regressed');
    assert.ok(result.p95DeltaPercent > 40);
  });

  it('keeps small p95 movement inside the dead band', () => {
    const result = compareArms(arm(20), arm(20.4));
    assert.equal(result.verdict, 'unchanged');
  });

  it('refuses to call a flat p95 a win when long frames grew', () => {
    const baseline = [...Array.from({length: 95}, () => frame(16)), frame(16), frame(16), frame(16), frame(60)];
    const candidate = [...Array.from({length: 94}, () => frame(16)), frame(16), frame(16), frame(16), frame(60), frame(60)];
    const result = compareArms(baseline, candidate);
    assert.equal(result.verdict, 'inconclusive');
    assert.ok(result.reasons.some((reason) => reason.includes('long-frame')));
  });
});

describe('comparison: ABBA ordering', () => {
  it('detects baseline drift that makes the order the experiment', () => {
    const drift = orderDrift([arm(60), arm(30)]);
    assert.equal(drift.confounded, true);
    assert.ok(drift.p95SpreadPercent > 15);
  });

  it('accepts a candidate that beats both bracketing baselines', () => {
    const result = abbaVerdict([arm(20), arm(20.2)], arm(12));
    assert.equal(result.verdict, 'improved');
    assert.ok(result.reasons.some((reason) => reason.includes('beats both')));
  });

  it('returns order-confounded instead of a win when the baselines disagree', () => {
    const result = abbaVerdict([arm(60), arm(30)], arm(12));
    assert.equal(result.verdict, 'order-confounded');
  });

  it('returns inconclusive for a candidate that only matches the baselines', () => {
    const result = abbaVerdict([arm(20), arm(20.1)], arm(20.2));
    assert.equal(result.verdict, 'inconclusive');
  });
});

describe('comparison: profile evidence extraction', () => {
  it('pulls frames for one site and one mark out of a profile run', () => {
    const run = {
      label: 'arm',
      scenarios: [
        {site: 'plaza', frames: [frame(16, {mark: 'still'}), frame(200, {mark: 'firstTurn'})]},
        {site: 'craterRim', frames: [frame(30)]},
      ],
    };
    const plaza = extractScenarioFrames(run, {site: 'plaza'});
    assert.equal(plaza.length, 2);
    const firstTurn = extractScenarioFrames(run, {site: 'plaza', mark: 'firstTurn'});
    assert.equal(firstTurn.length, 1);
    assert.equal(firstTurn[0]!.gapMs, 200);
    const all = extractRunFrames([run], 'craterRim');
    assert.equal(all.length, 1);
    assert.equal(all[0]!.gapMs, 30);
  });

  it('derives mark windows from marks[] when frames carry no mark of their own', () => {
    const frames = Array.from({length: 10}, (_, index) => frame(index + 1));
    const run = {
      label: 'profiled arm',
      scenarios: [
        {
          site: 'craterRim',
          marks: [
            {name: 'still', frame: 2},
            {name: 'firstTurn', frame: 4},
            {name: 'repeatTurn', frame: 7},
          ],
          frames,
        },
      ],
    };
    const firstTurn = extractScenarioFrames(run, {site: 'craterRim', mark: 'firstTurn'});
    assert.deepEqual(firstTurn.map((sample) => sample.gapMs), [5, 6, 7]);
    const repeatTurn = extractScenarioFrames(run, {site: 'craterRim', mark: 'repeatTurn'});
    assert.deepEqual(repeatTurn.map((sample) => sample.gapMs), [8, 9, 10]);
    const still = extractScenarioFrames(run, {mark: 'still'});
    assert.deepEqual(still.map((sample) => sample.gapMs), [3, 4]);
    // An unknown mark must yield nothing; the CLI turns that into a hard error
    // instead of silently comparing whole runs.
    assert.equal(extractScenarioFrames(run, {site: 'craterRim', mark: 'missing'}).length, 0);
  });
});
