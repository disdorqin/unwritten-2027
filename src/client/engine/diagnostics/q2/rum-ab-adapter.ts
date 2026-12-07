/**
 * Q2 UW-RUM adapter for AB's REAL PlayCanvas frame samples.
 *
 * AB owns the host and RenderPipeline; Q2 never edits pipeline.ts. This module
 * only maps AB's first-hand FrameSample[] into Q2's FrameWindow + RumSession
 * pipeline. Structure is declared locally (no import from AB's single-writer
 * file) so Q2 stays independently testable and AB can call it by shape.
 *
 * Truth rules:
 *  - online telemetry is OFF by default; RumSession.consent starts false and
 *    this adapter never flips it. Only local envelopes are produced here.
 *  - no sample is invented: missing/NaN values are rejected with a reason and
 *    never turned into a plausible-looking number.
 *  - phase/backend/device metadata is caller-supplied and recorded verbatim.
 */
import { FrameWindow, type FrameTimingInput, type FrameWindowSummary, type SamplePhase } from './frame-window';
import { RumSession, validateEnvelope, type TelemetryEnvelope } from './rum-payload';

/** Structural mirror of AB's FrameSample (rendering/pipeline.ts). */
export interface AbFrameSample {
  frame: number;
  frameMs: number;
  cpuUpdateMs: number;
  cpuRenderMs: number;
  gpuMs: number | null;
  /** Actual submitted frame of the resolved GPU query, if known to the host. */
  gpuFrame?: number | null;
  draws: number;
  triangles: number | null;
  vramBytes: number | null;
  t: number;
}

export interface AbFrameMappingOptions {
  /** Map a sample's frame index to a phase; default all 'active'. */
  phaseOf?: (sample: AbFrameSample) => SamplePhase;
  /** Skip samples with duplicate frame indices (default true). */
  dedupe?: boolean;
  /** Capacity of the underlying fixed FrameWindow. */
  capacity?: number;
}

export interface AbFrameMappingResult {
  accepted: number;
  rejected: { frame: number; reason: string }[];
  summary: FrameWindowSummary;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Map AB real frames into a Q2 FrameWindow. This is pure/local: no network,
 * no consent change, no claim about a production FPS gate.
 */
export function mapAbFrames(
  samples: readonly AbFrameSample[],
  options: AbFrameMappingOptions = {},
): AbFrameMappingResult {
  const window = new FrameWindow(options.capacity ?? 4096);
  const seen = new Set<number>();
  const rejected: { frame: number; reason: string }[] = [];
  let accepted = 0;
  const gpuResults = new Map<number, number>();

  for (const sample of samples) {
    const frame = sample?.frame;
    if (!Number.isInteger(frame) || (frame as number) < 0) {
      rejected.push({ frame: -1, reason: 'invalid-frame-index' });
      continue;
    }
    if (!finite(sample.frameMs) || sample.frameMs < 0) {
      rejected.push({ frame, reason: 'invalid-frameMs' });
      continue;
    }
    if (!finite(sample.cpuUpdateMs) || sample.cpuUpdateMs < 0) {
      rejected.push({ frame, reason: 'invalid-cpuUpdateMs' });
      continue;
    }
    if (!finite(sample.cpuRenderMs) || sample.cpuRenderMs < 0) {
      rejected.push({ frame, reason: 'invalid-cpuRenderMs' });
      continue;
    }
    if (options.dedupe !== false && seen.has(frame)) {
      rejected.push({ frame, reason: 'duplicate-frame' });
      continue;
    }
    seen.add(frame);
    const input: FrameTimingInput = {
      frameMs: sample.frameMs,
      cpuUpdateMs: sample.cpuUpdateMs,
      cpuRenderMs: sample.cpuRenderMs,
      draws: finite(sample.draws) ? sample.draws : 0,
      triangles: finite(sample.triangles) ? sample.triangles : null,
      phase: options.phaseOf?.(sample) ?? 'active',
      frame,
      ...(finite(sample.t) ? { t: sample.t } : {}),
    };
    if (!window.record(input)) {
      rejected.push({ frame, reason: 'frame-window-rejected' });
      continue;
    }
    if (Number.isSafeInteger(sample.gpuFrame) && sample.gpuFrame! >= 0 &&
        finite(sample.gpuMs) && sample.gpuMs > 0 && !gpuResults.has(sample.gpuFrame!)) {
      gpuResults.set(sample.gpuFrame!, sample.gpuMs);
    }
    accepted += 1;
  }

  for (const [frame, ms] of gpuResults) window.ingestGpu(frame, ms);
  return { accepted, rejected, summary: window.summary() };
}

/** Build a local-only telemetry envelope from AB frames (no send). */
export interface AbRumEnvelopeResult {
  envelope: TelemetryEnvelope | null;
  reason: 'ok' | 'no-consent' | 'empty' | 'enqueue-rejected';
}

export function abFramesToLocalEnvelope(
  session: RumSession,
  samples: readonly AbFrameSample[],
  windowMs: number,
  options: AbFrameMappingOptions = {},
): AbRumEnvelopeResult {
  // Honour the default-off contract: no envelope is built without explicit
  // consent, and this module never calls session.setConsent().
  if (!session.consented) return { envelope: null, reason: 'no-consent' };
  const mapping = mapAbFrames(samples, options);
  if (mapping.accepted === 0) return { envelope: null, reason: 'empty' };
  const ok = session.frameWindow(mapping.summary, windowMs);
  if (!ok) return { envelope: null, reason: 'enqueue-rejected' };
  // drain() returns serialized packets (the transport layer owns sending).
  // We parse+validate locally only, to prove the envelope is schema-safe;
  // this function never sends anything and never re-enables consent.
  const drained = session.drain();
  const last = drained[drained.length - 1];
  if (!last) return { envelope: null, reason: 'enqueue-rejected' };
  let parsed: unknown;
  try { parsed = JSON.parse(last.text); } catch { return { envelope: null, reason: 'enqueue-rejected' }; }
  const checked = validateEnvelope(parsed);
  if (!checked.ok) return { envelope: null, reason: 'enqueue-rejected' };
  return { envelope: parsed as TelemetryEnvelope, reason: 'ok' };
}
