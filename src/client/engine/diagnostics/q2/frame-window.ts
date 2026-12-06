import { FixedHistogram, type HistogramStats } from './histogram';

export type SamplePhase = 'active' | 'loading' | 'hidden' | 'recovering';

export const SAMPLE_PHASES: readonly SamplePhase[] = ['active', 'loading', 'hidden', 'recovering'];

export interface FrameTimingInput {
  frameMs: number;
  cpuUpdateMs: number;
  cpuRenderMs: number;
  gpuMs?: number | null;
  draws?: number;
  triangles?: number | null;
  phase?: SamplePhase;
  frame?: number;
  t?: number;
}

interface FrameEntry {
  frame: number;
  frameMs: number;
  cpuUpdateMs: number;
  cpuRenderMs: number;
  phase: SamplePhase;
  draws: number;
  triangles: number | null;
  t: number | null;
}

export interface PhaseFrameSummary {
  frames: number;
  fps: number;
  frameMs: HistogramStats;
  cpuUpdateMs: HistogramStats;
  cpuRenderMs: HistogramStats;
  gpuMs: HistogramStats | null;
  drawsPeak: number;
  trianglesPeak: number | null;
  longFrames: { over25: number; over50: number; over100: number };
}

export interface FrameWindowSummary {
  capacity: number;
  frames: number;
  droppedFrames: number;
  duplicateFrames: number;
  phases: Record<SamplePhase, number>;
  active: PhaseFrameSummary;
  inactive: { frames: number; frameMs: HistogramStats };
  gpu: { matched: number; unmatched: number; pending: number };
}

function phaseSummary(entries: readonly FrameEntry[], gpuByFrame: ReadonlyMap<number, number>): PhaseFrameSummary {
  const frameMs = new FixedHistogram();
  const cpuUpdateMs = new FixedHistogram();
  const cpuRenderMs = new FixedHistogram();
  const gpuMs = new FixedHistogram();
  let drawsPeak = 0;
  let trianglesPeak: number | null = null;
  let gpuMatched = 0;
  for (const entry of entries) {
    frameMs.add(entry.frameMs);
    cpuUpdateMs.add(entry.cpuUpdateMs);
    cpuRenderMs.add(entry.cpuRenderMs);
    if (entry.draws > drawsPeak) drawsPeak = entry.draws;
    if (entry.triangles !== null && (trianglesPeak === null || entry.triangles > trianglesPeak)) trianglesPeak = entry.triangles;
    const gpu = gpuByFrame.get(entry.frame);
    if (gpu !== undefined) { gpuMs.add(gpu); gpuMatched++; }
  }
  const stats = frameMs.stats();
  return {
    frames: entries.length,
    fps: stats.sumMs > 0 ? entries.length / (stats.sumMs / 1000) : 0,
    frameMs: stats,
    cpuUpdateMs: cpuUpdateMs.stats(),
    cpuRenderMs: cpuRenderMs.stats(),
    gpuMs: gpuMatched > 0 ? gpuMs.stats() : null,
    drawsPeak,
    trianglesPeak,
    longFrames: { over25: stats.over25, over50: stats.over50, over100: stats.over100 },
  };
}

export class FrameWindow {
  readonly capacity: number;
  private readonly entries: FrameEntry[] = [];
  private readonly gpuByFrame = new Map<number, number>();
  private readonly knownFrames = new Set<number>();
  private sequence = 0;
  private droppedFrames = 0;
  private duplicateFrames = 0;
  private unmatchedGpu = 0;

  constructor(capacity = 1200) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('frame window capacity must be a positive integer');
    this.capacity = capacity;
  }

  record(input: FrameTimingInput): boolean {
    const numeric = [input.frameMs, input.cpuUpdateMs, input.cpuRenderMs];
    if (numeric.some((value) => !Number.isFinite(value) || value < 0)) {
      this.droppedFrames++;
      return false;
    }
    const phase = input.phase ?? 'active';
    if (!SAMPLE_PHASES.includes(phase)) {
      this.droppedFrames++;
      return false;
    }
    const frame = Number.isInteger(input.frame) ? input.frame! : ++this.sequence;
    if (this.knownFrames.has(frame)) {
      this.duplicateFrames++;
      return false;
    }
    const draws = Number.isFinite(input.draws) && input.draws! >= 0 ? input.draws! : 0;
    const triangles = Number.isFinite(input.triangles) && input.triangles! >= 0 ? input.triangles! : null;
    const entry: FrameEntry = {
      frame,
      frameMs: input.frameMs,
      cpuUpdateMs: input.cpuUpdateMs,
      cpuRenderMs: input.cpuRenderMs,
      phase,
      draws,
      triangles,
      t: Number.isFinite(input.t) ? input.t! : null,
    };
    this.push(entry);
    if (input.gpuMs !== undefined && input.gpuMs !== null) this.ingestGpu(frame, input.gpuMs);
    return true;
  }

  ingestGpu(frame: number, gpuMs: number | null): boolean {
    if (!Number.isInteger(frame) || !this.knownFrames.has(frame)) {
      this.unmatchedGpu++;
      return false;
    }
    if (gpuMs === null || !Number.isFinite(gpuMs) || gpuMs <= 0) return false;
    this.gpuByFrame.set(frame, gpuMs);
    return true;
  }

  private push(entry: FrameEntry): void {
    if (this.entries.length === this.capacity) {
      const removed = this.entries.shift()!;
      this.knownFrames.delete(removed.frame);
      this.gpuByFrame.delete(removed.frame);
    }
    this.entries.push(entry);
    this.knownFrames.add(entry.frame);
  }

  summary(): FrameWindowSummary {
    const active: FrameEntry[] = [];
    const inactive: FrameEntry[] = [];
    const phases: Record<SamplePhase, number> = { active: 0, loading: 0, hidden: 0, recovering: 0 };
    for (const entry of this.entries) {
      phases[entry.phase]++;
      (entry.phase === 'active' ? active : inactive).push(entry);
    }
    const activeInactiveHistogram = new FixedHistogram();
    for (const entry of inactive) activeInactiveHistogram.add(entry.frameMs);
    return {
      capacity: this.capacity,
      frames: this.entries.length,
      droppedFrames: this.droppedFrames,
      duplicateFrames: this.duplicateFrames,
      phases,
      active: phaseSummary(active, this.gpuByFrame),
      inactive: { frames: inactive.length, frameMs: activeInactiveHistogram.stats() },
      gpu: {
        matched: this.gpuByFrame.size,
        unmatched: this.unmatchedGpu,
        pending: Math.max(0, this.knownFrames.size - this.gpuByFrame.size),
      },
    };
  }

  reset(): void {
    this.entries.length = 0;
    this.knownFrames.clear();
    this.gpuByFrame.clear();
    this.sequence = 0;
    this.droppedFrames = 0;
    this.duplicateFrames = 0;
    this.unmatchedGpu = 0;
  }
}
