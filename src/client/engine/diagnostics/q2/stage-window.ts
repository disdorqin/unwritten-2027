import { FixedHistogram, type HistogramStats } from './histogram';

export type StageName = 'fetch' | 'decode' | 'instantiate' | 'upload' | 'compile' | 'staging' | 'other';

export const STAGE_NAMES: readonly StageName[] = ['fetch', 'decode', 'instantiate', 'upload', 'compile', 'staging', 'other'];

export interface StageSample {
  stage: StageName;
  ms: number;
  bytes?: number | null;
  assetId?: string | null;
}

export interface BudgetSummaryInput {
  samples: number;
  completed: number;
  failed: number;
  p95DrainMs: number;
  p95OvershootMs: number;
}

export interface StageWindowSummary {
  records: number;
  droppedRecords: number;
  stages: Partial<Record<StageName, HistogramStats>>;
  bytesByStage: Partial<Record<StageName, number>>;
  queueDepth: HistogramStats;
  overshootMs: HistogramStats;
  budget: BudgetSummaryInput | null;
  assetIds: readonly string[];
}

export class StageWindow {
  private readonly stageHistograms = new Map<StageName, FixedHistogram>();
  private readonly bytesByStage = new Map<StageName, number>();
  private readonly queueDepth = new FixedHistogram([1, 2, 4, 8, 16, 32, 64, 128]);
  private readonly overshootMs = new FixedHistogram([0.5, 1, 2, 4, 8, 16, 33.4, 100]);
  private readonly assetIds = new Set<string>();
  private records = 0;
  private droppedRecords = 0;
  private budget: BudgetSummaryInput | null = null;

  recordStage(sample: StageSample): boolean {
    if (!STAGE_NAMES.includes(sample.stage) || !Number.isFinite(sample.ms) || sample.ms < 0) {
      this.droppedRecords++;
      return false;
    }
    let histogram = this.stageHistograms.get(sample.stage);
    if (!histogram) {
      histogram = new FixedHistogram();
      this.stageHistograms.set(sample.stage, histogram);
    }
    histogram.add(sample.ms);
    if (Number.isSafeInteger(sample.bytes) && sample.bytes! >= 0) {
      this.bytesByStage.set(sample.stage, (this.bytesByStage.get(sample.stage) ?? 0) + sample.bytes!);
    }
    if (typeof sample.assetId === 'string' && sample.assetId.length > 0 && sample.assetId.length <= 128 && this.assetIds.size < 64) {
      this.assetIds.add(sample.assetId);
    }
    this.records++;
    return true;
  }

  recordQueueDepth(depth: number): boolean {
    if (!Number.isFinite(depth) || depth < 0) return false;
    return this.queueDepth.add(depth);
  }

  recordOvershoot(ms: number): boolean {
    if (!Number.isFinite(ms) || ms < 0) return false;
    return this.overshootMs.add(ms);
  }

  ingestBudgetSummary(summary: BudgetSummaryInput): boolean {
    const values = [summary.samples, summary.completed, summary.failed, summary.p95DrainMs, summary.p95OvershootMs];
    if (values.some((value) => !Number.isFinite(value) || value < 0)) return false;
    this.budget = { ...summary };
    return true;
  }

  summary(): StageWindowSummary {
    const stages: Partial<Record<StageName, HistogramStats>> = {};
    for (const [stage, histogram] of this.stageHistograms) stages[stage] = histogram.stats();
    const bytesByStage: Partial<Record<StageName, number>> = {};
    for (const [stage, bytes] of this.bytesByStage) bytesByStage[stage] = bytes;
    return {
      records: this.records,
      droppedRecords: this.droppedRecords,
      stages,
      bytesByStage,
      queueDepth: this.queueDepth.stats(),
      overshootMs: this.overshootMs.stats(),
      budget: this.budget,
      assetIds: [...this.assetIds],
    };
  }

  reset(): void {
    this.stageHistograms.clear();
    this.bytesByStage.clear();
    this.queueDepth.reset();
    this.overshootMs.reset();
    this.assetIds.clear();
    this.records = 0;
    this.droppedRecords = 0;
    this.budget = null;
  }
}
