/**
 * Q2 network latency budget — where a delivered remote pose's milliseconds go.
 *
 * Pure analysis, no I/O, no scheduling decision and no second scheduler. The module exists to
 * split a *measured* delivery latency into three additive parts so that "structural floor" and
 * "scheduling waste" can be argued separately instead of lumped together:
 *
 *   total = floor + scheduling + interpolation
 *
 *   floor          one authoritative tick (world-update quantum) plus the measured transport
 *                  round trip. Tick-quantized simulation state cannot be observed before the
 *                  authority has advanced one tick and the bytes have crossed the wire. Set
 *                  `tickQuantized: false` for an event-driven pose path.
 *   scheduling     the wait for the next publication pass that actually contains this actor:
 *                  a phase fraction of the pass period, plus any extra fast-lane rotation
 *                  passes, plus POLL quantization for polling clients.
 *   interpolation  the client-side history buffer added on top of the delivered sample. Zero
 *                  when the renderer paints snapshots directly (the current live path does).
 *
 * Important caveat, measured: presence pose publication is *not* tick-gated. The server accepts
 * a 12-byte pose per WebSocket message and the near fast lane publishes on its own interval, so a
 * delivered pose can be younger than one tick. The committed same-harness receipt
 * assets-source/world-v4/review-d6-pre/d-a05-64-near-latency-noon-receipt.json records a
 * burst-B wsToNearObserver P95 of 32.42 ms, below the 50 ms tick. For pose delivery, pass
 * `tickQuantized: false`; keep the tick term for tick-quantized world state only.
 *
 * Calibration notes (model constants, not measurements):
 *   - 20 Hz authority  -> tickMs = 50.
 *   - Presence publishes a full roster at tier.hz and, for negotiated candidate clients, a
 *     near fast lane at most every 100 ms with `candidateNearLimit = 6` records per pass
 *     (2 priority slots + rotating slots). Those constants are mirrored here for analysis only;
 *     this module never imports or mutates server code.
 *   - POLL clients sample the world once per 500 ms request.
 *
 * Every public entry point validates its input and throws {@link NetScheduleError} with a stable
 * `code`; nothing is silently coerced.
 */

import {
  NetScheduleError,
  describe,
  isPlainObject,
  requireInteger,
  requireNonNegative,
  requirePositive,
  type NetScheduleErrorCode,
} from './net-schedule-core';

/** 20 Hz authoritative tick. Mirrors the documented world cadence, not a wire constant. */
export const AUTHORITATIVE_TICK_MS = 50;

/** Upper bound on how often the presence near fast lane may publish (server interval floor). */
export const PRESENCE_NEAR_CADENCE_MS = 100;

/** POLL clients send one request and read one response per interval. Mirrors protocol.ts. */
export const PRESENCE_POLL_INTERVAL_MS = 500;

/** Fast-lane records per pass. Mirrors candidate-motion-wire.ts `candidateNearLimit`. */
export const PRESENCE_NEAR_RECORD_LIMIT = 16;

/** Within one pass, the two closest dirty actors are refreshed before any rotation. */
export const PRESENCE_NEAR_PRIORITY_SLOTS = 2;

export const DEFAULT_SNAPSHOT_HZ = 10;
export const DEFAULT_INTERPOLATION_BUFFER_MS = 0;
export const DEFAULT_TRANSPORT_MS = 0;

export type AoiLayer = 'near' | 'mid' | 'far';
export type LatencyPhase = 'mean' | 'p95' | 'worst';
export type LatencyTransport = 'ws' | 'poll';

const AOI_LAYERS: readonly AoiLayer[] = ['near', 'mid', 'far'];
const PHASES: readonly LatencyPhase[] = ['mean', 'p95', 'worst'];
const PHASE_FACTOR: Readonly<Record<LatencyPhase, number>> = { mean: 0.5, p95: 0.95, worst: 1 };

export interface LatencyBudgetInput {
  /** Authoritative tick period in ms. 50 at 20 Hz. Must be finite and > 0. */
  readonly tickMs: number;
  /** AOI layer the actor is delivered in. Only `near` uses the WS fast lane. */
  readonly aoi: AoiLayer;
  /** True when the actor's version was selected in the current publication pass. */
  readonly sentThisTick: boolean;
  /** Visible history buffer in ms. Defaults to 0 (snapshot painting, no interpolation). */
  readonly interpolationBufferMs?: number;
  /** True for a POLL client; false/absent for a WebSocket client. */
  readonly poll?: boolean;
  /** Full-roster publication rate for the current tier. Defaults to the T0 10 Hz. */
  readonly snapshotHz?: number;
  /** Near fast-lane period. Defaults to {@link PRESENCE_NEAR_CADENCE_MS}. */
  readonly nearCadenceMs?: number;
  /**
   * Extra fast-lane passes this actor waits through before its rotation slot comes up. Only
   * meaningful for `near` and when the actor was not sent this pass; 0 means a priority slot.
   */
  readonly rotationPasses?: number;
  /** Measured transport floor (one-way delivery beyond the tick). Defaults to 0. */
  readonly transportMs?: number;
  /**
   * True (default) when the measured path is gated by the authoritative tick. Pass false for an
   * event-driven pose path whose publication is not tick-quantized (the live presence near lane).
   */
  readonly tickQuantized?: boolean;
  /** Which quantile of the publication phase to model. Defaults to `mean`. */
  readonly phase?: LatencyPhase;
}

export interface LatencyDecomposition {
  /** `tickMs + transportMs` (the tick term is omitted when `tickQuantized` is false). */
  readonly floorMs: number;
  /** Publication phase wait + rotation passes. Zero when the actor was sent this pass. */
  readonly schedulingMs: number;
  /** Visible interpolation buffer. */
  readonly interpolationMs: number;
  /** Exact sum of the three segments, in this order. */
  readonly totalMs: number;
  readonly tickMs: number;
  readonly aoi: AoiLayer;
  readonly transport: LatencyTransport;
  readonly sentThisTick: boolean;
  /** True when the tick term is part of the floor; false for event-driven pose delivery. */
  readonly tickQuantized: boolean;
  /** Pass period used for scheduling: fast lane, full roster, or POLL interval. */
  readonly periodMs: number;
  readonly rotationPasses: number;
  readonly phase: LatencyPhase;
  readonly phaseFactor: number;
  /** Human-readable derivation, one entry per non-trivial term. */
  readonly notes: readonly string[];
}

interface ResolvedLatencyInput {
  tickMs: number;
  aoi: AoiLayer;
  sentThisTick: boolean;
  interpolationBufferMs: number;
  poll: boolean;
  snapshotHz: number;
  nearCadenceMs: number;
  rotationPasses: number;
  transportMs: number;
  tickQuantized: boolean;
  phase: LatencyPhase;
}

function requireBoolean(
  value: unknown,
  code: NetScheduleErrorCode,
  label: string,
): boolean {
  if (typeof value !== 'boolean') {
    throw new NetScheduleError(code, `${label} must be a boolean, received ${describe(value)}`);
  }
  return value;
}

function requireAoi(value: unknown, label: string): AoiLayer {
  if (typeof value !== 'string' || !AOI_LAYERS.includes(value as AoiLayer)) {
    throw new NetScheduleError(
      'invalid-option',
      `${label} must be one of ${AOI_LAYERS.join('|')}, received ${describe(value)}`,
    );
  }
  return value as AoiLayer;
}

function requirePhase(value: unknown, label: string): LatencyPhase {
  if (typeof value !== 'string' || !PHASES.includes(value as LatencyPhase)) {
    throw new NetScheduleError(
      'invalid-option',
      `${label} must be one of ${PHASES.join('|')}, received ${describe(value)}`,
    );
  }
  return value as LatencyPhase;
}

function validateLatencyInput(input: unknown): ResolvedLatencyInput {
  if (!isPlainObject(input)) {
    throw new NetScheduleError('invalid-option', `input must be an object, received ${describe(input)}`);
  }
  const tickMs = requirePositive(input.tickMs, 'invalid-option', 'tickMs');
  const aoi = requireAoi(input.aoi, 'aoi');
  const sentThisTick = requireBoolean(input.sentThisTick, 'invalid-option', 'sentThisTick');
  const interpolationBufferMs = input.interpolationBufferMs === undefined
    ? DEFAULT_INTERPOLATION_BUFFER_MS
    : requireNonNegative(input.interpolationBufferMs, 'invalid-option', 'interpolationBufferMs');
  const poll = input.poll === undefined
    ? false
    : requireBoolean(input.poll, 'invalid-option', 'poll');
  const snapshotHz = input.snapshotHz === undefined
    ? DEFAULT_SNAPSHOT_HZ
    : requirePositive(input.snapshotHz, 'invalid-option', 'snapshotHz');
  const nearCadenceMs = input.nearCadenceMs === undefined
    ? PRESENCE_NEAR_CADENCE_MS
    : requirePositive(input.nearCadenceMs, 'invalid-option', 'nearCadenceMs');
  const rotationPasses = input.rotationPasses === undefined
    ? 0
    : requireInteger(input.rotationPasses, 'invalid-option', 'rotationPasses');
  if (rotationPasses < 0) {
    throw new NetScheduleError(
      'invalid-option',
      `rotationPasses must be >= 0, received ${rotationPasses}`,
    );
  }
  const transportMs = input.transportMs === undefined
    ? DEFAULT_TRANSPORT_MS
    : requireNonNegative(input.transportMs, 'invalid-option', 'transportMs');
  const tickQuantized = input.tickQuantized === undefined
    ? true
    : requireBoolean(input.tickQuantized, 'invalid-option', 'tickQuantized');
  const phase = input.phase === undefined ? 'mean' : requirePhase(input.phase, 'phase');

  if (poll && sentThisTick) {
    throw new NetScheduleError(
      'invalid-state',
      'sentThisTick cannot be true for a POLL client: there is no per-tick send, only one response per request',
    );
  }
  if (rotationPasses > 0 && sentThisTick) {
    throw new NetScheduleError(
      'invalid-state',
      `rotationPasses (${rotationPasses}) must be 0 when sentThisTick is true; a selected record does not rotate`,
    );
  }
  if (rotationPasses > 0 && aoi !== 'near') {
    throw new NetScheduleError(
      'invalid-state',
      `rotationPasses is a near fast-lane term; aoi=${aoi} does not rotate`,
    );
  }
  if (rotationPasses > 0 && poll) {
    throw new NetScheduleError(
      'invalid-state',
      `rotationPasses is a WebSocket fast-lane term and cannot apply to a POLL client`,
    );
  }

  return {
    tickMs,
    aoi,
    sentThisTick,
    interpolationBufferMs,
    poll,
    snapshotHz,
    nearCadenceMs,
    rotationPasses,
    transportMs,
    tickQuantized,
    phase,
  };
}

/**
 * Splits a delivery latency into `floor + scheduling + interpolation`.
 *
 * The three segments are non-negative and `totalMs` is computed as their exact sum, so callers can
 * assert `totalMs === floorMs + schedulingMs + interpolationMs` without tolerance.
 */
export function decomposeLatency(input: LatencyBudgetInput): LatencyDecomposition {
  const resolved = validateLatencyInput(input);
  const fullSnapshotMs = 1000 / resolved.snapshotHz;
  const periodMs = resolved.poll
    ? Math.max(PRESENCE_POLL_INTERVAL_MS, fullSnapshotMs)
    : resolved.aoi === 'near'
      ? resolved.nearCadenceMs
      : fullSnapshotMs;
  const phaseFactor = PHASE_FACTOR[resolved.phase];

  const floorMs = (resolved.tickQuantized ? resolved.tickMs : 0) + resolved.transportMs;
  const rotationMs = resolved.aoi === 'near' && !resolved.sentThisTick
    ? resolved.rotationPasses * periodMs
    : 0;
  const schedulingMs = resolved.sentThisTick ? 0 : phaseFactor * periodMs + rotationMs;
  const interpolationMs = resolved.interpolationBufferMs;
  const totalMs = floorMs + schedulingMs + interpolationMs;

  const notes: string[] = [
    resolved.tickQuantized
      ? `floor: one authoritative tick ${resolved.tickMs}ms + transport ${resolved.transportMs}ms`
      : `floor: event-driven pose path, no tick term; transport ${resolved.transportMs}ms`,
  ];
  if (resolved.sentThisTick) {
    notes.push('schedule: record selected in the current publication pass, no cadence wait');
  } else if (resolved.poll) {
    notes.push(
      `schedule: POLL response period ${periodMs}ms x ${phaseFactor} phase `
      + `(full roster ${fullSnapshotMs}ms, poll ${PRESENCE_POLL_INTERVAL_MS}ms)`,
    );
  } else if (resolved.aoi === 'near') {
    notes.push(
      `schedule: near fast lane ${periodMs}ms x ${phaseFactor} phase`
      + (resolved.rotationPasses > 0
        ? ` + ${resolved.rotationPasses} rotation pass(es) (${PRESENCE_NEAR_RECORD_LIMIT} records/pass, `
          + `${PRESENCE_NEAR_PRIORITY_SLOTS} priority slots)`
        : ' (priority slot, no rotation)'),
    );
  } else {
    notes.push(
      `schedule: full roster ${periodMs}ms x ${phaseFactor} phase at ${resolved.snapshotHz}Hz`,
    );
  }
  notes.push(
    interpolationMs > 0
      ? `interp: ${interpolationMs}ms visible history buffer`
      : 'interp: none (snapshot pose painted directly)',
  );

  return {
    floorMs,
    schedulingMs,
    interpolationMs,
    totalMs,
    tickMs: resolved.tickMs,
    aoi: resolved.aoi,
    transport: resolved.poll ? 'poll' : 'ws',
    sentThisTick: resolved.sentThisTick,
    tickQuantized: resolved.tickQuantized,
    periodMs,
    rotationPasses: resolved.rotationPasses,
    phase: resolved.phase,
    phaseFactor,
    notes,
  };
}

export interface MinimumLatencyOptions {
  /** POLL clients cannot observe faster than one request interval. */
  readonly poll?: boolean;
  /** Visible history buffer added on top of the sample. Defaults to 0. */
  readonly interpolationBufferMs?: number;
  /** Measured transport floor. Defaults to 0. */
  readonly transportMs?: number;
}

/**
 * Structural lower bound for tick-quantized state: one tick (or one POLL interval for POLL
 * clients) plus transport and interpolation, with zero scheduling wait. This is the best a change
 * can do when it lands in the very next publication pass; it is a floor, never an estimate of the
 * real P95. Event-driven pose delivery can be younger than this; see the module caveat.
 */
export function minimumDeliverableLatency(
  tickMs: number,
  options: MinimumLatencyOptions = {},
): number {
  const tick = requirePositive(tickMs, 'invalid-option', 'tickMs');
  if (!isPlainObject(options)) {
    throw new NetScheduleError(
      'invalid-option',
      `options must be an object, received ${describe(options)}`,
    );
  }
  const poll = options.poll === undefined
    ? false
    : requireBoolean(options.poll, 'invalid-option', 'options.poll');
  const interpolationBufferMs = options.interpolationBufferMs === undefined
    ? DEFAULT_INTERPOLATION_BUFFER_MS
    : requireNonNegative(
      options.interpolationBufferMs,
      'invalid-option',
      'options.interpolationBufferMs',
    );
  const transportMs = options.transportMs === undefined
    ? DEFAULT_TRANSPORT_MS
    : requireNonNegative(options.transportMs, 'invalid-option', 'options.transportMs');
  const observationFloor = poll ? Math.max(tick, PRESENCE_POLL_INTERVAL_MS) : tick;
  return observationFloor + transportMs + interpolationBufferMs;
}

function fixed(value: number): string {
  return value.toFixed(1);
}

/**
 * Renders a decomposition as a stable multi-line report. Deterministic for identical input; no
 * clock, no locale, no I/O.
 */
export function formatLatencyBudget(report: LatencyDecomposition): string {
  const rotation = report.aoi === 'near'
    ? ` + ${report.rotationPasses} rotation pass(es)`
    : '';
  const period = report.transport === 'poll'
    ? `poll ${fixed(report.periodMs)}ms`
    : report.aoi === 'near'
      ? `near ${fixed(report.periodMs)}ms`
      : `roster ${fixed(report.periodMs)}ms`;
  return [
    `[net-latency] ${report.transport.toUpperCase()} aoi=${report.aoi} tick=${fixed(report.tickMs)}ms `
    + `sentThisTick=${report.sentThisTick} phase=${report.phase} quantized=${report.tickQuantized}`,
    `  floor       ${fixed(report.floorMs)} ms = `
    + (report.tickQuantized ? `tick ${fixed(report.tickMs)} ms + transport` : 'transport (event-driven)'),
    `  scheduling  ${fixed(report.schedulingMs)} ms = ${period} x ${report.phaseFactor}${rotation}`,
    `  interp      ${fixed(report.interpolationMs)} ms = visible history buffer`,
    `  total       ${fixed(report.totalMs)} ms`,
  ].join('\n');
}
