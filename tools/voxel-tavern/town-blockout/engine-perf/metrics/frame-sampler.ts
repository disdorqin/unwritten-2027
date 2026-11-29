/**
 * Deterministic frame-time sampling for the performance engine.
 *
 * The engine may not assume a browser: a host (or test) pushes one sample per
 * frame, and `FrameSampler` keeps a bounded ring of raw samples. Percentiles
 * are computed from the retained samples, not from a live histogram, so every
 * reported number can be reproduced from the recorded array.
 */
import type { FrameCounters } from '../core/contracts.js';

export type FrameSample = {
  /** Timestamp of the frame callback, milliseconds on the host clock. */
  atMs: number;
  /** Frame interval (delta since the previous sample), milliseconds. */
  frameMs: number;
  counters?: FrameCounters;
  /** Long tasks that started inside this frame window, milliseconds. */
  longTaskMs?: number;
};

export type StageName = string;

export const DEFAULT_FRAME_INTERVAL_MS = 1000 / 60;

/** Frame intervals above this are counted as "long frames" in summaries. */
export const LONG_FRAME_MS = 50;
/** Frame intervals above this are counted as "extreme" long frames. */
export const EXTREME_FRAME_MS = 250;

export type FrameSummary = {
  samples: number;
  windowMs: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
  mean: number;
  over50: number;
  over250: number;
  longTaskMs: number;
  longTasks: number;
  /** Per-stage p95 of `counters.cpuStages`-like stage maps. */
  stageP95: Record<StageName, number>;
  /** Draw calls / triangles as p95 across retained samples (0 when absent). */
  drawsP95: number;
  trianglesP95: number;
  uploadBytesTotal: number;
  cacheHits: number;
  cacheMisses: number;
  /** GPU milliseconds p95, or null when the host could not time the GPU. */
  gpuMsP95: number | null;
};

function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, fraction));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower]!;
  const weight = position - lower;
  return sorted[lower]! * (1 - weight) + sorted[upper]! * weight;
}

function sortedNumbers(values: readonly number[]): number[] {
  const out = values.slice().sort((a, b) => a - b);
  return out;
}

export class FrameSampler {
  private readonly capacity: number;
  private readonly samples: FrameSample[] = [];

  constructor(capacity = 4096) {
    if (!Number.isFinite(capacity) || capacity < 1) throw new Error('FrameSampler capacity must be >= 1');
    this.capacity = Math.floor(capacity);
  }

  get size(): number {
    return this.samples.length;
  }

  /** Returns the sample after pushing, or undefined when the interval is invalid. */
  push(sample: FrameSample): FrameSample | undefined {
    if (!Number.isFinite(sample.atMs)) return undefined;
    if (this.samples.length >= this.capacity) this.samples.shift();
    const stored: FrameSample = { ...sample };
    this.samples.push(stored);
    return stored;
  }

  /** Retains raw frame times for evidence; never returns the internal array. */
  raw(): FrameSample[] {
    return this.samples.map((sample) => ({ ...sample }));
  }

  reset(): void {
    this.samples.length = 0;
  }

  summarize(): FrameSummary {
    return summarizeSamples(this.samples);
  }
}

export function summarizeSamples(samples: readonly FrameSample[]): FrameSummary {
  const frames = samples.map((sample) => sample.frameMs).filter((value) => Number.isFinite(value) && value >= 0);
  const sorted = sortedNumbers(frames);
  const longTaskValues = samples.map((sample) => sample.longTaskMs ?? 0).filter((value) => value > 0);
  const stageValues = new Map<StageName, number[]>();
  for (const sample of samples) {
    const stages = sample.counters?.cpuStages;
    if (!stages) continue;
    for (const [name, value] of Object.entries(stages)) {
      if (!Number.isFinite(value)) continue;
      const bucket = stageValues.get(name);
      if (bucket) bucket.push(value);
      else stageValues.set(name, [value]);
    }
  }
  const stageP95: Record<StageName, number> = {};
  for (const [name, values] of stageValues) stageP95[name] = percentile(sortedNumbers(values), 0.95);
  const draws = samples.map((sample) => sample.counters?.draws ?? 0);
  const triangles = samples.map((sample) => sample.counters?.triangles ?? 0);
  const gpu = samples
    .map((sample) => sample.counters?.gpuMs)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const first = samples[0];
  const last = samples[samples.length - 1];
  return {
    samples: frames.length,
    windowMs: first && last ? Math.max(0, last.atMs - first.atMs) : 0,
    p50: percentile(sorted, 0.5),
    p90: percentile(sorted, 0.9),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted.length ? sorted[sorted.length - 1]! : 0,
    mean: sorted.length ? sorted.reduce((total, value) => total + value, 0) / sorted.length : 0,
    over50: frames.filter((value) => value > LONG_FRAME_MS).length,
    over250: frames.filter((value) => value > EXTREME_FRAME_MS).length,
    longTaskMs: longTaskValues.reduce((total, value) => total + value, 0),
    longTasks: longTaskValues.length,
    stageP95,
    drawsP95: percentile(sortedNumbers(draws), 0.95),
    trianglesP95: percentile(sortedNumbers(triangles), 0.95),
    uploadBytesTotal: samples.reduce((total, sample) => total + (sample.counters?.uploadBytes ?? 0), 0),
    cacheHits: samples.reduce((total, sample) => total + (sample.counters?.cacheHits ?? 0), 0),
    cacheMisses: samples.reduce((total, sample) => total + (sample.counters?.cacheMisses ?? 0), 0),
    gpuMsP95: gpu.length ? percentile(sortedNumbers(gpu), 0.95) : null,
  };
}

/**
 * Buckets raw samples into full-feature (p50 <= ideal) and degraded
 * (p50 > ideal) groups. Degraded windows are evidence, never hidden.
 */
export function splitFeatureWindows(
  samples: readonly FrameSample[],
  idealFrameMs = DEFAULT_FRAME_INTERVAL_MS,
): { full: FrameSample[]; degraded: FrameSample[] } {
  const full: FrameSample[] = [];
  const degraded: FrameSample[] = [];
  for (const sample of samples) {
    if (sample.frameMs > idealFrameMs * 1.5) degraded.push(sample);
    else full.push(sample);
  }
  return { full, degraded };
}
