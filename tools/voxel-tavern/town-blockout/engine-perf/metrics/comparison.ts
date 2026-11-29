/**
 * A/B/A comparison of real profile arms.
 *
 * The profile tool records one JSON per arm (see `verify-engine-perf-profile.mjs`),
 * with `runs[].scenarios[].frames[]`. This module turns those frames into the
 * numbers a reviewer actually has to look at, and refuses to call a delta real
 * when the two baseline arms already drift (the P32 lesson: a cold first arm and
 * a warmed last arm are not the same experiment).
 *
 * Pure core: no three, no browser, no I/O.
 */

export type FrameSample = {
  gapMs: number;
  renderMs: number;
  gpuMs: number | null;
  draws: number;
  triangles: number;
  bufferBytes: number;
  shaderCompiles: number;
  mark?: string;
};

export type ProfileRunLike = {
  label?: string;
  scenarios?: ReadonlyArray<{
    site?: string;
    /** Markers recorded by the profiler; `frame` is the first frame of the window. */
    marks?: ReadonlyArray<{name?: string; frame?: number}>;
    frames?: ReadonlyArray<Partial<FrameSample>>;
  }>;
};

export type FrameSummary = {
  count: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  longFrames: number;
  longFrameShare: number;
};

export type ComparisonVerdict = 'improved' | 'regressed' | 'unchanged' | 'inconclusive' | 'order-confounded';

export type ArmComparison = {
  baseline: FrameSummary;
  candidate: FrameSummary;
  p95DeltaPercent: number;
  meanDeltaPercent: number;
  longFrameShareDeltaPercent: number;
  verdict: ComparisonVerdict;
  reasons: string[];
};

export type OrderDrift = {
  p95SpreadPercent: number;
  confounded: boolean;
  p95s: number[];
};

export type AbbaVerdict = {
  verdict: ComparisonVerdict;
  drift: OrderDrift;
  firstHalf: ArmComparison;
  lastHalf: ArmComparison;
  reasons: string[];
};

export type SummaryOptions = {
  metric?: 'gapMs' | 'renderMs' | 'gpuMs';
  longFrameMs?: number;
};

export type CompareOptions = SummaryOptions & {
  thresholdPercent?: number;
  longFrameTolerancePercent?: number;
};

export type AbbaOptions = CompareOptions & {
  driftTolerancePercent?: number;
};

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const clamped = Math.min(100, Math.max(0, p));
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((clamped / 100) * sorted.length) - 1));
  return sorted[index]!;
}

function metricOf(frame: FrameSample | Partial<FrameSample>, metric: 'gapMs' | 'renderMs' | 'gpuMs'): number | null {
  const value = (frame as Partial<FrameSample>)[metric];
  return finite(value) ? value : null;
}

/** Summarize the frames of one arm. GPU values are null on machines without the timer query. */
export function summarizeArm(frames: ReadonlyArray<Partial<FrameSample>>, options: SummaryOptions = {}): FrameSummary {
  const metric = options.metric ?? 'gapMs';
  const longFrameMs = options.longFrameMs ?? 50;
  const values: number[] = [];
  let longFrames = 0;
  for (const frame of frames) {
    const value = metricOf(frame, metric);
    if (value === null) continue;
    values.push(value);
    if (finite(frame.gapMs) && frame.gapMs > longFrameMs) longFrames += 1;
  }
  if (values.length === 0) {
    return { count: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0, longFrames: 0, longFrameShare: 0 };
  }
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    mean: round(sum / values.length),
    p50: round(percentile(values, 50)),
    p95: round(percentile(values, 95)),
    p99: round(percentile(values, 99)),
    max: round(Math.max(...values)),
    longFrames,
    longFrameShare: round(longFrames / values.length, 4),
  };
}

/** Compare two arms with an explicit dead band; a p95 change inside it is not a win. */
export function compareArms(
  baselineFrames: ReadonlyArray<Partial<FrameSample>>,
  candidateFrames: ReadonlyArray<Partial<FrameSample>>,
  options: CompareOptions = {},
): ArmComparison {
  const metric = options.metric ?? 'gapMs';
  const threshold = options.thresholdPercent ?? 5;
  const longTolerance = options.longFrameTolerancePercent ?? 10;
  const baseline = summarizeArm(baselineFrames, { metric, longFrameMs: options.longFrameMs });
  const candidate = summarizeArm(candidateFrames, { metric, longFrameMs: options.longFrameMs });
  const reasons: string[] = [];
  if (baseline.count === 0 || candidate.count === 0) {
    return {
      baseline,
      candidate,
      p95DeltaPercent: 0,
      meanDeltaPercent: 0,
      longFrameShareDeltaPercent: 0,
      verdict: 'inconclusive',
      reasons: ['an arm has no finite frames'],
    };
  }
  const p95Delta = baseline.p95 === 0 ? 0 : ((candidate.p95 - baseline.p95) / baseline.p95) * 100;
  const meanDelta = baseline.mean === 0 ? 0 : ((candidate.mean - baseline.mean) / baseline.mean) * 100;
  const longDelta = baseline.longFrameShare === 0
    ? (candidate.longFrameShare === 0 ? 0 : 100)
    : ((candidate.longFrameShare - baseline.longFrameShare) / baseline.longFrameShare) * 100;
  let verdict: ComparisonVerdict = 'unchanged';
  if (p95Delta <= -threshold) {
    verdict = 'improved';
    reasons.push(`p95 dropped ${Math.abs(round(p95Delta))}% (dead band ${threshold}%)`);
  } else if (p95Delta >= threshold) {
    verdict = 'regressed';
    reasons.push(`p95 rose ${round(p95Delta)}% (dead band ${threshold}%)`);
  } else {
    reasons.push(`p95 moved ${round(p95Delta)}% inside the ${threshold}% dead band`);
  }
  if (longDelta > longTolerance && verdict !== 'regressed') {
    verdict = 'inconclusive';
    reasons.push(`long-frame share rose ${round(longDelta)}% while p95 stayed flat`);
    reasons.push('a percentile win that adds long frames is not a pass');
  }
  if (longDelta < -longTolerance && verdict === 'unchanged') {
    verdict = 'improved';
    reasons.push(`long-frame share dropped ${Math.abs(round(longDelta))}%`);
  }
  return {
    baseline,
    candidate,
    p95DeltaPercent: round(p95Delta),
    meanDeltaPercent: round(meanDelta),
    longFrameShareDeltaPercent: round(longDelta),
    verdict,
    reasons,
  };
}

/** How far the repeat baseline arms drift apart. If this is large, the order is the experiment. */
export function orderDrift(
  arms: ReadonlyArray<ReadonlyArray<Partial<FrameSample>>>,
  options: SummaryOptions & { tolerancePercent?: number } = {},
): OrderDrift {
  const tolerance = options.tolerancePercent ?? 15;
  const p95s = arms.map((frames) => summarizeArm(frames, options).p95).filter((value) => value > 0);
  if (p95s.length < 2) return { p95SpreadPercent: 0, confounded: false, p95s };
  const min = Math.min(...p95s);
  const max = Math.max(...p95s);
  const spread = min === 0 ? 0 : ((max - min) / min) * 100;
  return { p95SpreadPercent: round(spread), confounded: spread > tolerance, p95s };
}

/**
 * A/B/A verdict. The candidate must beat *both* bracketing baseline arms, and the
 * baseline arms must agree with each other; otherwise the answer is "not measured".
 */
export function abbaVerdict(
  baselines: ReadonlyArray<ReadonlyArray<Partial<FrameSample>>>,
  candidateFrames: ReadonlyArray<Partial<FrameSample>>,
  options: AbbaOptions = {},
): AbbaVerdict {
  const reasons: string[] = [];
  if (baselines.length < 2) {
    const empty = summarizeArm([]);
    return {
      verdict: 'inconclusive',
      drift: { p95SpreadPercent: 0, confounded: false, p95s: [] },
      firstHalf: compareArms(baselines[0] ?? [], candidateFrames, options),
      lastHalf: {
        baseline: empty,
        candidate: summarizeArm(candidateFrames, options),
        p95DeltaPercent: 0,
        meanDeltaPercent: 0,
        longFrameShareDeltaPercent: 0,
        verdict: 'inconclusive',
        reasons: [],
      },
      reasons: ['ABBA needs at least two baseline arms around the candidate'],
    };
  }
  const drift = orderDrift(baselines, { ...options, tolerancePercent: options.driftTolerancePercent });
  const firstHalf = compareArms(baselines[0]!, candidateFrames, options);
  const lastHalf = compareArms(baselines[baselines.length - 1]!, candidateFrames, options);
  if (drift.confounded) {
    reasons.push(
      `baseline arms drift ${drift.p95SpreadPercent}% (tolerance ${options.driftTolerancePercent ?? 15}%); the order is the experiment`,
    );
    return { verdict: 'order-confounded', drift, firstHalf, lastHalf, reasons };
  }
  reasons.push(`baseline arms agree (${drift.p95SpreadPercent}% spread)`);
  if (firstHalf.verdict === 'improved' && lastHalf.verdict === 'improved') {
    reasons.push('candidate beats both bracketing baselines');
    return { verdict: 'improved', drift, firstHalf, lastHalf, reasons };
  }
  if (firstHalf.verdict === 'regressed' && lastHalf.verdict === 'regressed') {
    reasons.push('candidate loses to both bracketing baselines');
    return { verdict: 'regressed', drift, firstHalf, lastHalf, reasons };
  }
  reasons.push('candidate does not move both halves in the same direction');
  return { verdict: 'inconclusive', drift, firstHalf, lastHalf, reasons };
}

/** Pull the frames of one site (and optional mark) out of a profile@1 run. */
export function extractScenarioFrames(
  run: ProfileRunLike,
  options: { site?: string; mark?: string } = {},
): FrameSample[] {
  const frames: FrameSample[] = [];
  for (const scenario of run.scenarios ?? []) {
    if (options.site !== undefined && scenario.site !== options.site) continue;
    // Frames usually carry no mark; the profiler records markers as `marks[]`
    // with the first frame of each window. Derive the window boundaries here so
    // `--mark firstTurn` cannot silently fall back to "every frame" (which made
    // an earlier crater comparison summarize the whole run instead of the turn).
    const windows = new Map<string, {start: number; end: number}>();
    const marks = (scenario.marks ?? [])
      .filter((mark): mark is {name: string; frame: number} =>
        typeof mark?.name === 'string' && typeof mark?.frame === 'number',
      )
      .sort((left, right) => left.frame - right.frame);
    for (let index = 0; index < marks.length; index += 1) {
      windows.set(marks[index].name, {
        start: marks[index].frame,
        end: index + 1 < marks.length ? marks[index + 1].frame : Number.POSITIVE_INFINITY,
      });
    }
    const sourceFrames = scenario.frames ?? [];
    for (let index = 0; index < sourceFrames.length; index += 1) {
      const frame = sourceFrames[index];
      if (options.mark !== undefined) {
        if (frame.mark !== undefined) {
          if (frame.mark !== options.mark) continue;
        } else {
          const window = windows.get(options.mark);
          if (!window || index < window.start || index >= window.end) continue;
        }
      }
      frames.push({
        gapMs: finite(frame.gapMs) ? frame.gapMs : 0,
        renderMs: finite(frame.renderMs) ? frame.renderMs : 0,
        gpuMs: finite(frame.gpuMs) ? frame.gpuMs : null,
        draws: finite(frame.draws) ? frame.draws : 0,
        triangles: finite(frame.triangles) ? frame.triangles : 0,
        bufferBytes: finite(frame.bufferBytes) ? frame.bufferBytes : 0,
        shaderCompiles: finite(frame.shaderCompiles) ? frame.shaderCompiles : 0,
        ...(frame.mark === undefined ? {} : { mark: frame.mark }),
      });
    }
    if (options.site !== undefined) break;
  }
  return frames;
}

/** Frames of all runs whose frames are finite, flattened, for quick whole-file comparisons. */
export function extractRunFrames(runs: ReadonlyArray<ProfileRunLike>, site?: string): FrameSample[] {
  return runs.flatMap((run) => extractScenarioFrames(run, site === undefined ? {} : { site }));
}
