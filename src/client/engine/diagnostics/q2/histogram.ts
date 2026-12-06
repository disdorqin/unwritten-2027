export const FRAME_BUCKETS_MS = [8.3, 12.5, 16.7, 20, 25, 33.4, 50, 100, 250, 1000] as const;

export interface HistogramBin {
  upperMs: number;
  count: number;
}

export interface HistogramStats {
  count: number;
  sumMs: number;
  maxMs: number;
  p50: number;
  p95: number;
  p99: number;
  approximate: boolean;
  overflow: number;
  over25: number;
  over50: number;
  over100: number;
  bins: readonly HistogramBin[];
}

function validBuckets(buckets: readonly number[]): boolean {
  if (buckets.length === 0) return false;
  let previous = 0;
  for (const bucket of buckets) {
    if (!Number.isFinite(bucket) || bucket <= previous) return false;
    previous = bucket;
  }
  return true;
}

export class FixedHistogram {
  readonly buckets: readonly number[];
  private readonly counts: number[];
  private countValue = 0;
  private sumValue = 0;
  private maxValue = 0;
  private overflowValue = 0;
  private over25Value = 0;
  private over50Value = 0;
  private over100Value = 0;

  constructor(buckets: readonly number[] = FRAME_BUCKETS_MS) {
    if (!validBuckets(buckets)) throw new Error('histogram buckets must be finite, positive and ascending');
    this.buckets = [...buckets];
    this.counts = new Array<number>(buckets.length).fill(0);
  }

  get count(): number { return this.countValue; }

  add(value: number): boolean {
    if (!Number.isFinite(value) || value < 0) return false;
    this.countValue++;
    this.sumValue += value;
    if (value > this.maxValue) this.maxValue = value;
    let index = this.buckets.findIndex((upper) => value <= upper);
    if (index === -1) {
      index = this.buckets.length;
      this.overflowValue++;
    } else {
      this.counts[index]++;
    }
    if (value > 25) this.over25Value++;
    if (value > 50) this.over50Value++;
    if (value > 100) this.over100Value++;
    return true;
  }

  quantile(p: number): number {
    if (this.countValue === 0 || !Number.isFinite(p) || p <= 0 || p > 1) return 0;
    const target = Math.ceil(this.countValue * p);
    let cumulative = 0;
    for (let i = 0; i < this.counts.length; i++) {
      cumulative += this.counts[i]!;
      if (cumulative >= target) return this.buckets[i]!;
    }
    return this.buckets[this.buckets.length - 1]!;
  }

  bins(): HistogramBin[] {
    return this.buckets.map((upperMs, i) => ({ upperMs, count: this.counts[i]! }));
  }

  stats(): HistogramStats {
    return {
      count: this.countValue,
      sumMs: this.sumValue,
      maxMs: this.maxValue,
      p50: this.quantile(0.5),
      p95: this.quantile(0.95),
      p99: this.quantile(0.99),
      approximate: this.countValue > 0,
      overflow: this.overflowValue,
      over25: this.over25Value,
      over50: this.over50Value,
      over100: this.over100Value,
      bins: this.bins(),
    };
  }

  reset(): void {
    this.counts.fill(0);
    this.countValue = 0;
    this.sumValue = 0;
    this.maxValue = 0;
    this.overflowValue = 0;
    this.over25Value = 0;
    this.over50Value = 0;
    this.over100Value = 0;
  }
}
