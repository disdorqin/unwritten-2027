import { SAMPLE_PHASES, type SamplePhase } from './frame-window';
import { STAGE_NAMES, StageWindow, type BudgetSummaryInput, type StageSample } from './stage-window';

export type ScenarioPhase = 'cold-start' | 'cold-turn' | 'hot-turn' | 'steady' | 'roundtrip';
type Reading = number | null | undefined;

/**
 * Driver calls issued by this frame alone. WebGPU render-pipeline creation and shader-module
 * creation stay apart because only the former blocks the draw that needs it.
 * CPU time here is only the JS call into the command buffer, never the GPU-process cost.
 */
export interface DriverSample {
  uploadCalls?: Reading;
  uploadCpuMs?: Reading;
  compileCalls?: Reading;
  compileCpuMs?: Reading;
  shaderModuleCalls?: Reading;
  renderPipelineCalls?: Reading;
  writeBufferCalls?: Reading;
  writeTextureCalls?: Reading;
  externalImageCalls?: Reading;
  bufferDataCalls?: Reading;
  texImageCalls?: Reading;
  glCompileCalls?: Reading;
}

export const DRIVER_SAMPLE_KEYS = [
  'uploadCalls', 'uploadCpuMs', 'compileCalls', 'compileCpuMs', 'shaderModuleCalls', 'renderPipelineCalls',
  'writeBufferCalls', 'writeTextureCalls', 'externalImageCalls', 'bufferDataCalls', 'texImageCalls', 'glCompileCalls',
] as const satisfies readonly (keyof DriverSample)[];

export interface ScenarioFrame {
  frame: number;
  frameMs: number;
  phase?: SamplePhase;
  cpuUpdateMs?: Reading;
  cpuRenderMs?: Reading;
  draws?: Reading;
  triangles?: Reading;
  vramBytes?: Reading;
  rttMs?: Reading;
  driver?: DriverSample;
}

export interface MemoryCheckpoint {
  checkpoint: 'before' | 'occupied' | 'peak' | 'after-release' | 'after-return';
  /** Use the same counter/source at every checkpoint. Heap/VRAM estimates are proxies. */
  cpuBytes?: Reading;
  gpuBytes?: Reading;
  objects?: Reading;
  leases?: Reading;
}

export interface ScenarioInput {
  phase: ScenarioPhase;
  iteration: number;
  sessionId: string;
  frames: readonly ScenarioFrame[];
  /** Results identified by the submitted frame, never by the frame that polled the query. */
  gpuSamples?: readonly { frame: number; ms: number }[];
  stages?: readonly (StageSample & { frame?: number })[];
  memory?: readonly MemoryCheckpoint[];
  /** Supply only observations from a successful owner-side release. */
  releases?: readonly { resource: string; cpuBytes?: Reading; gpuBytes?: Reading }[];
  budget?: BudgetSummaryInput;
  /** Group identical build/manifest, backend/device, resolution, quality and route. */
  conditionId?: string;
  /** Actual route anchors at departure, destination and return. */
  trip?: { from: string; via: string; returnedTo: string };
}

function available(value: Reading): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Nearest-rank of the complete samples in this bounded capture, including >1s stalls. */
function distribution(readings: readonly Reading[]) {
  const values = readings.filter(available).sort((a, b) => a - b);
  if (!values.length) return null;
  const rank = (percentile: number) => values[Math.ceil(values.length * percentile) - 1]!;
  return {
    count: values.length, p50: rank(0.50), p95: rank(0.95), p99: rank(0.99),
    max: values[values.length - 1]!, sum: values.reduce((sum, v) => sum + v, 0),
  };
}

function summarizeFrames(frames: readonly ScenarioFrame[], gpu: ReadonlyMap<number, number>) {
  const frameMs = distribution(frames.map(f => f.frameMs));
  const over = (ms: number) => frames.filter(f => f.frameMs > ms).length;
  const driver = Object.fromEntries(DRIVER_SAMPLE_KEYS.map(key =>
    [key, distribution(frames.map(f => f.driver?.[key]))])) as Record<keyof DriverSample, ReturnType<typeof distribution>>;
  return {
    count: frames.length, frameMs, fps: frameMs && frameMs.sum > 0 ? 1000 * frames.length / frameMs.sum : null,
    cpuUpdateMs: distribution(frames.map(f => f.cpuUpdateMs)), cpuRenderMs: distribution(frames.map(f => f.cpuRenderMs)),
    gpuMs: distribution(frames.map(f => gpu.get(f.frame))), draws: distribution(frames.map(f => f.draws)),
    triangles: distribution(frames.map(f => f.triangles)), vramBytes: distribution(frames.map(f => f.vramBytes)),
    rttMs: distribution(frames.map(f => f.rttMs)),
    longFrames: { over25: over(25), over50: over(50), over100: over(100), over1000: over(1000) },
    driver,
    /** Frames that issued any compile/pipeline call, and the worst frame by wall time. */
    framesWithCompileCalls: frames.filter(f => (f.driver?.compileCalls ?? 0) > 0).length,
    framesWithUploadCalls: frames.filter(f => (f.driver?.uploadCalls ?? 0) > 0).length,
    worstFrame: frames.reduce<ScenarioFrame | null>((worst, f) => (!worst || f.frameMs > worst.frameMs ? f : worst), null),
  };
}

/** For the local diagnostic capture only. Run aggregation after the measured window closes. */
export function summarizeScenario(input: ScenarioInput) {
  const seen = new Set<number>();
  const frames = input.frames.filter(f => {
    if (!Number.isSafeInteger(f.frame) || f.frame < 0 || seen.has(f.frame) || !available(f.frameMs) ||
      !SAMPLE_PHASES.includes(f.phase ?? 'active')) return false;
    seen.add(f.frame);
    return true;
  });
  const gpu = new Map<number, number>();
  for (const sample of input.gpuSamples ?? []) {
    if (seen.has(sample.frame) && available(sample.ms) && !gpu.has(sample.frame)) gpu.set(sample.frame, sample.ms);
  }
  const phases = (phase: SamplePhase) => summarizeFrames(frames.filter(f => (f.phase ?? 'active') === phase), gpu);
  const window = new StageWindow();
  const stages = (input.stages ?? []).filter(s => window.recordStage(s));
  if (input.budget) window.ingestBudgetSummary(input.budget);
  const stageStats = STAGE_NAMES.map(stage => {
    const entries = stages.filter(s => s.stage === stage);
    const bytes = entries.filter(s => Number.isSafeInteger(s.bytes) && s.bytes! >= 0);
    return [stage, {
      ms: distribution(entries.map(s => s.ms)),
      measuredBytes: bytes.length ? bytes.reduce((sum, sample) => sum + sample.bytes!, 0) : null,
      byteSamples: bytes.length,
    }] as const;
  });
  const memory = (input.memory ?? []).map(checkpoint => ({
    checkpoint: checkpoint.checkpoint,
    cpuBytes: available(checkpoint.cpuBytes) ? checkpoint.cpuBytes : null,
    gpuBytes: available(checkpoint.gpuBytes) ? checkpoint.gpuBytes : null,
    objects: available(checkpoint.objects) ? checkpoint.objects : null,
    leases: available(checkpoint.leases) ? checkpoint.leases : null,
  }));
  const before = memory.find(m => m.checkpoint === 'before');
  const after = memory.filter(m => m.checkpoint === 'after-release' || m.checkpoint === 'after-return').at(-1);
  const delta = (key: 'cpuBytes' | 'gpuBytes' | 'objects' | 'leases') => {
    const a = before?.[key], b = after?.[key];
    return available(a) && available(b) ? b - a : null;
  };
  const stageByFrame = new Map<number, StageSample[]>();
  for (const stage of stages) {
    if (stage.frame === undefined || !seen.has(stage.frame)) continue;
    const matching = stageByFrame.get(stage.frame) ?? [];
    matching.push(stage);
    stageByFrame.set(stage.frame, matching);
  }
  return {
    phase: input.phase, iteration: input.iteration, sessionId: input.sessionId, conditionId: input.conditionId ?? null,
    active: phases('active'), loading: phases('loading'), hidden: phases('hidden'), recovering: phases('recovering'),
    rejectedFrames: input.frames.length - frames.length,
    rejectedGpuResults: (input.gpuSamples?.length ?? 0) - gpu.size,
    rejectedStages: window.summary().droppedRecords,
    stages: Object.fromEntries(stageStats), budget: window.summary().budget,
    // These overlapping observations identify candidates for inspection, not a causal attribution.
    stalls: frames.filter(f => f.frameMs > 100).map(f => ({ ...f, gpuMs: gpu.get(f.frame) ?? null, stages: stageByFrame.get(f.frame) ?? [] })),
    memory, retainedDelta: { cpuBytes: delta('cpuBytes'), gpuBytes: delta('gpuBytes'), objects: delta('objects'), leases: delta('leases') },
    releases: input.releases ?? null, trip: input.trip ?? null,
  };
}

export type ScenarioSummary = ReturnType<typeof summarizeScenario>;

export type ScenarioObservation = Omit<ScenarioInput, 'phase' | 'iteration' | 'sessionId' | 'conditionId'>;

export interface DiagnosticSession {
  sessionId: string;
  /** Opens before loading the world. The owner drives real camera/portal actions and observes actual frames. */
  capture(phase: ScenarioPhase, iteration: number, minimumActiveMs: number): Promise<ScenarioObservation>;
  close(): Promise<void>;
}

/** The host owns the browser, scene and route; each cold session gets a fresh isolated profile. */
export async function runScenarioDiagnostics(conditionId: string, openColdSession: (iteration: number) => Promise<DiagnosticSession>) {
  if (!conditionId.trim()) throw new Error('A common device/build/quality/route condition is required');
  const inputs: ScenarioInput[] = [];
  const known = new Set<string>();
  for (let round = 1; round <= 3; round++) {
    const session = await openColdSession(round);
    try {
      if (!session.sessionId || known.has(session.sessionId)) throw new Error('Each cold session requires a distinct identity');
      known.add(session.sessionId);
      const capture = async (phase: ScenarioPhase, iteration: number, minimumActiveMs = 0) => {
        const observation = await session.capture(phase, iteration, minimumActiveMs);
        inputs.push({ ...observation, phase, iteration, conditionId, sessionId: session.sessionId });
      };
      await capture('cold-start', round);
      await capture('cold-turn', round);
      await capture('hot-turn', round);
      if (round === 3) {
        await capture('steady', 1, 60_000);
        for (let trip = 1; trip <= 5; trip++) await capture('roundtrip', trip);
      }
    } finally {
      await session.close();
    }
  }
  const runs = inputs.map(summarizeScenario);
  return { runs, coverage: assessScenarioCoverage(runs) };
}

/** Evaluate collection coverage per condition; this does not award a production FPS gate. */
export function assessScenarioCoverage(runs: readonly ScenarioSummary[]) {
  const missing: string[] = [];
  const conditionId = runs[0]?.conditionId;
  if (!conditionId || runs.some(r => r.conditionId !== conditionId)) return { complete: false, missing: ['one identified capture condition required'] };
  const coldSessions = new Set<string>();
  const find = (phase: ScenarioPhase, i: number) => runs.filter(r => r.phase === phase && r.iteration === i);
  for (let i = 1; i <= 3; i++) {
    const starts = find('cold-start', i);
    const start = starts.length === 1 ? starts[0] : undefined;
    if (!start?.sessionId || coldSessions.has(start.sessionId) || !(start.active.count || start.loading.count)) {
      missing.push('cold-start#' + i);
    } else coldSessions.add(start.sessionId);
    for (const phase of ['cold-turn', 'hot-turn'] as const) {
      const turns = find(phase, i);
      if (turns.length !== 1 || !turns[0]?.active.count || turns[0].sessionId !== start?.sessionId) missing.push(phase + '#' + i);
    }
  }
  const steady = find('steady', 1);
  if (steady.length !== 1 || (steady[0]?.active.frameMs?.sum ?? 0) < 60_000) missing.push('steady:60s-active');
  const tripSession = find('roundtrip', 1)[0]?.sessionId;
  for (let i = 1; i <= 5; i++) {
    const trips = find('roundtrip', i);
    const r = trips.length === 1 ? trips[0] : undefined;
    if (!r?.active.count || !tripSession || r.sessionId !== tripSession ||
        !r.trip?.from || !r.trip.via || r.trip.from === r.trip.via || r.trip.from !== r.trip.returnedTo) missing.push('roundtrip#' + i);
  }
  return { complete: missing.length === 0, missing };
}
