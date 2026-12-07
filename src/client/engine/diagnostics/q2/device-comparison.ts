import { FrameWindow, type FrameTimingInput } from './frame-window';
import { StageWindow, type BudgetSummaryInput, type StageSample } from './stage-window';
import type { DeviceClass } from './rum-payload';

export type RunPhase = 'cold' | 'warm' | 'steady' | 'roundtrip';

export interface DeviceRunInput {
  runId: string;
  deviceLabel: string;
  deviceClass: DeviceClass;
  backend: string;
  software: boolean | null;
  phase: RunPhase;
  iteration: number;
  samples: readonly FrameTimingInput[];
  stages?: readonly StageSample[];
  budget?: BudgetSummaryInput;
}

export interface DeviceRunStats {
  runId: string;
  deviceLabel: string;
  deviceClass: DeviceClass;
  backend: string;
  software: boolean | null;
  phase: RunPhase;
  iteration: number;
  frames: number;
  activeDurationMs: number;
  fps: number;
  p95: number;
  p99: number;
  maxMs: number;
  over25Pct: number;
  over100: number;
  drawsPeak: number;
  trianglesPeak: number | null;
  gpuP95: number | null;
  stageP95: number;
  evaluable: boolean;
  reason: string | null;
}

export type GateStatus = 'pass-bucket-approximate' | 'fail' | 'external-pending' | 'insufficient';

export interface DeviceGate {
  deviceClass: DeviceClass;
  status: GateStatus;
  target: string;
  missing: readonly string[];
  failedRuns: readonly string[];
  reason: string;
}

export interface DeviceComparison {
  runs: readonly DeviceRunStats[];
  gates: readonly DeviceGate[];
}

const REQUIRED: ReadonlyArray<{ phase: RunPhase; count: number }> = [
  { phase: 'cold', count: 3 },
  { phase: 'warm', count: 3 },
  { phase: 'steady', count: 1 },
  { phase: 'roundtrip', count: 5 },
];

function frameStats(input: DeviceRunInput): DeviceRunStats {
  const frames = new FrameWindow(10_000);
  for (const sample of input.samples) frames.record(sample);
  const stages = new StageWindow();
  for (const sample of input.stages ?? []) stages.recordStage(sample);
  if (input.budget) stages.ingestBudgetSummary(input.budget);
  const summary = frames.summary();
  const active = summary.active;
  const stageP95 = Math.max(0, ...Object.values(stages.summary().stages).map((entry) => entry?.p95 ?? 0));
  const software = input.software;
  const evaluable = software === false && active.frames >= 30;
  return {
    runId: input.runId,
    deviceLabel: input.deviceLabel,
    deviceClass: input.deviceClass,
    backend: input.backend,
    software,
    phase: input.phase,
    iteration: input.iteration,
    frames: active.frames,
    activeDurationMs: active.frameMs.sumMs,
    fps: active.fps,
    p95: active.frameMs.p95,
    p99: active.frameMs.p99,
    maxMs: active.frameMs.maxMs,
    over25Pct: active.frames > 0 ? active.longFrames.over25 / active.frames : 1,
    over100: active.longFrames.over100,
    drawsPeak: active.drawsPeak,
    trianglesPeak: active.trianglesPeak,
    gpuP95: active.gpuMs?.p95 ?? null,
    stageP95,
    evaluable,
    reason: software === null ? 'backend identity unknown' : software === true ? 'software backend, not hardware evidence' : active.frames < 30 ? 'fewer than 30 active frames' : null,
  };
}

function gateFor(deviceClass: DeviceClass, runs: readonly DeviceRunStats[]): DeviceGate {
  const target = deviceClass === 'mobile' ? '30FPS p95~33.3 p99<=66.7' : '60FPS p95<=18-20 p99<=33.4 >25ms<=1% no>100';
  const missing: string[] = [];
  const mine = runs.filter((run) => run.deviceClass === deviceClass);
  for (const requirement of REQUIRED) {
    if (requirement.phase === 'steady') {
      if (!mine.some((run) => run.phase === 'steady' && run.activeDurationMs >= 60_000)) missing.push(`${deviceClass}:steady:60s`);
      continue;
    }
    for (let iteration = 1; iteration <= requirement.count; iteration++) {
      if (!mine.some((run) => run.phase === requirement.phase && run.iteration === iteration)) {
        missing.push(`${deviceClass}:${requirement.phase}:${iteration}`);
      }
    }
  }
  if (missing.length > 0) {
    return { deviceClass, status: 'external-pending', target, missing, failedRuns: [], reason: 'required cold/warm/60s/roundtrip runs not supplied; real RTX4060 and phone are external pending unless real evidence is provided' };
  }
  const unevaluable = mine.filter((run) => !run.evaluable);
  if (unevaluable.length > 0) {
    return { deviceClass, status: 'external-pending', target, missing, failedRuns: [], reason: `non-hardware or too-short runs: ${unevaluable.map((run) => run.runId).join(',')}` };
  }
  const p95Limit = deviceClass === 'mobile' ? 33.4 : 20;
  const p99Limit = deviceClass === 'mobile' ? 66.7 : 33.4;
  const failed = mine.filter((run) => run.p95 > p95Limit || run.p99 > p99Limit || run.over25Pct > 0.01 || run.over100 > 0);
  if (failed.length > 0) {
    return { deviceClass, status: 'fail', target, missing, failedRuns: failed.map((run) => run.runId), reason: 'bucket-approximate metric exceeded target' };
  }
  return { deviceClass, status: 'pass-bucket-approximate', target, missing, failedRuns: [], reason: 'all required real-hardware runs within bucket-approximate targets; not a whole-game production gate' };
}

export function buildDeviceComparison(inputs: readonly DeviceRunInput[]): DeviceComparison {
  const runs = inputs.map(frameStats);
  const classes: DeviceClass[] = ['desktop', 'mobile'];
  return { runs, gates: classes.filter((deviceClass) => runs.some((run) => run.deviceClass === deviceClass)).map((deviceClass) => gateFor(deviceClass, runs)) };
}

export function formatDeviceComparisonReport(comparison: DeviceComparison): string {
  const lines = ['Q2-07 candidate device comparison (bucket-approximate, not a production gate)'];
  for (const run of comparison.runs) {
    lines.push(`${run.runId} device=${run.deviceLabel} class=${run.deviceClass} backend=${run.backend} software=${run.software} phase=${run.phase}#${run.iteration}`);
    lines.push(`  frames=${run.frames} durationMs=${run.activeDurationMs.toFixed(0)} fps=${run.fps.toFixed(1)} p95=${run.p95.toFixed(2)} p99=${run.p99.toFixed(2)} max=${run.maxMs.toFixed(2)} >25=${(run.over25Pct * 100).toFixed(2)}% >100=${run.over100} draws=${run.drawsPeak} tri=${run.trianglesPeak ?? 'null'} gpuP95=${run.gpuP95 ?? 'null'} stageP95=${run.stageP95.toFixed(2)}`);
    if (run.reason) lines.push(`  reason=${run.reason}`);
  }
  for (const gate of comparison.gates) {
    lines.push(`gate ${gate.deviceClass}: ${gate.status} (${gate.target})`);
    if (gate.missing.length > 0) lines.push(`  missing=${gate.missing.join(',')}`);
    if (gate.failedRuns.length > 0) lines.push(`  failedRuns=${gate.failedRuns.join(',')}`);
    lines.push(`  ${gate.reason}`);
  }
  lines.push('Real RTX4060/phone evidence is external pending until granted; no independent test equals the full-game production gate.');
  return lines.join('\n');
}
