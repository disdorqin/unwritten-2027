import type { HistogramStats } from './histogram';
import type { FrameWindowSummary } from './frame-window';
import type { StageWindowSummary } from './stage-window';
import type { TimingCapabilities } from './capabilities';

export type BottleneckKind = 'gpu' | 'cpu' | 'streaming' | 'unattributed' | 'insufficient';

export interface BottleneckAssessment {
  kind: BottleneckKind;
  confidence: 'low' | 'medium';
  reason: string;
}

export interface LocalReportInput {
  frame: FrameWindowSummary;
  stage: StageWindowSummary;
  capabilities: TimingCapabilities;
  software?: boolean | null;
  buildId?: string;
  manifestRevision?: string;
}

export function assessBottleneck(input: LocalReportInput): BottleneckAssessment {
  const active = input.frame.active;
  if (active.frames < 30) {
    return { kind: 'insufficient', confidence: 'low', reason: 'fewer than 30 active-phase frames' };
  }
  const frameP95 = active.frameMs.p95;
  const cpuP95 = Math.max(active.cpuUpdateMs.p95, active.cpuRenderMs.p95);
  const gpuP95 = active.gpuMs?.p95 ?? null;
  const stageStats = Object.values(input.stage.stages).filter((stats): stats is HistogramStats => stats !== undefined);
  const stageP95 = Math.max(0, ...stageStats.map((stats) => stats.p95));
  if (stageP95 > 0 && stageP95 >= cpuP95 && stageP95 >= frameP95 * 0.4) {
    return { kind: 'streaming', confidence: 'low', reason: `stage p95 ${stageP95.toFixed(1)}ms dominates CPU p95 ${cpuP95.toFixed(1)}ms` };
  }
  if (gpuP95 !== null && gpuP95 >= cpuP95 && gpuP95 >= 8) {
    return { kind: 'gpu', confidence: 'low', reason: `GPU p95 ${gpuP95.toFixed(1)}ms >= CPU p95 ${cpuP95.toFixed(1)}ms (bucket estimate)` };
  }
  if (cpuP95 >= 8 && cpuP95 >= frameP95 * 0.5) {
    return { kind: 'cpu', confidence: 'low', reason: `CPU p95 ${cpuP95.toFixed(1)}ms is the largest measured active phase` };
  }
  return {
    kind: 'unattributed',
    confidence: 'low',
    reason: `frame p95 ${frameP95.toFixed(1)}ms with CPU p95 ${cpuP95.toFixed(1)}ms and GPU ${gpuP95 === null ? 'null' : `${gpuP95.toFixed(1)}ms`}`,
  };
}

function formatHistogram(label: string, stats: { count: number; p50: number; p95: number; p99: number; maxMs: number; overflow: number }): string {
  const overflow = stats.overflow > 0 ? ` overflow=${stats.overflow}` : '';
  return `${label}: n=${stats.count} p50=${stats.p50.toFixed(2)} p95=${stats.p95.toFixed(2)} p99=${stats.p99.toFixed(2)} max=${stats.maxMs.toFixed(2)} (bucket-approximate${overflow})`;
}

export function formatLocalReport(input: LocalReportInput): string {
  const { frame, stage, capabilities } = input;
  const active = frame.active;
  const lines: string[] = [];
  lines.push('Q2-01 local diagnostics');
  lines.push(`buildId=${input.buildId ?? 'unknown'} manifestRevision=${input.manifestRevision ?? 'unknown'}`);
  lines.push(`backend=${capabilities.backend ?? 'unknown'} software=${input.software === undefined || input.software === null ? 'null' : String(input.software)}`);
  lines.push(`phases active=${frame.phases.active} loading=${frame.phases.loading} hidden=${frame.phases.hidden} recovering=${frame.phases.recovering}`);
  lines.push(`active frames=${active.frames} fps=${active.fps.toFixed(1)} dropped=${frame.droppedFrames} duplicates=${frame.duplicateFrames}`);
  lines.push(formatHistogram('frameMs', active.frameMs));
  lines.push(formatHistogram('cpuUpdateMs', active.cpuUpdateMs));
  lines.push(formatHistogram('cpuRenderMs', active.cpuRenderMs));
  lines.push(active.gpuMs === null
    ? 'gpuMs: null (no frame-paired asynchronous GPU samples)'
    : formatHistogram('gpuMs', active.gpuMs));
  lines.push(`longFrames >25=${active.longFrames.over25} >50=${active.longFrames.over50} >100=${active.longFrames.over100}`);
  lines.push(`drawsPeak=${active.drawsPeak} trianglesPeak=${active.trianglesPeak ?? 'null'}`);
  lines.push(`gpuPairing matched=${frame.gpu.matched} unmatched=${frame.gpu.unmatched} pending=${frame.gpu.pending}`);
  lines.push(formatHistogram('inactive frameMs', frame.inactive.frameMs));
  lines.push(`stages records=${stage.records} dropped=${stage.droppedRecords}`);
  for (const [name, stats] of Object.entries(stage.stages)) {
    if (stats === undefined) continue;
    lines.push(`  ${formatHistogram(name, stats)} bytes=${stage.bytesByStage[name as keyof typeof stage.bytesByStage] ?? 0}`);
  }
  lines.push(formatHistogram('queueDepth', stage.queueDepth));
  lines.push(formatHistogram('overshootMs', stage.overshootMs));
  lines.push(stage.budget === null
    ? 'budget: null'
    : `budget samples=${stage.budget.samples} completed=${stage.budget.completed} failed=${stage.budget.failed} p95DrainMs=${stage.budget.p95DrainMs.toFixed(2)} p95OvershootMs=${stage.budget.p95OvershootMs.toFixed(2)}`);
  lines.push(`capability gpu=${capabilities.gpu.source ?? 'null'} (${capabilities.gpu.evidence})`);
  lines.push(`capability raf=${capabilities.cpu.raf} performanceMarks=${capabilities.cpu.performanceMarks} KHR_parallel_shader_compile=${capabilities.parallelShaderCompile}`);
  lines.push(`capability LoAF=${capabilities.longAnimationFrame} longTask=${capabilities.longTask}`);
  if (capabilities.unknown.length > 0) lines.push(`unknown: ${capabilities.unknown.join('; ')}`);
  const assessment = assessBottleneck(input);
  lines.push(`bottleneck=${assessment.kind} confidence=${assessment.confidence} reason=${assessment.reason}`);
  lines.push('NOT a real-device gate: bucket quantiles are approximate; GPU results are async and frame-paired only; unknown values stay null.');
  return lines.join('\n');
}
