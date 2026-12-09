/**
 * Bounded per-observer send diagnostics for the near fast path.
 *
 * The 64-online receipts report aggregate `nearFrames`/`nearRecords` but nothing per observer, so
 * a gap like "334 ms per-actor update" cannot be attributed: was that observer backpressured, out
 * of rotation slots, or simply had nothing changed? This records the three cases separately and,
 * critically, how long the oldest unsent actor has been waiting — the number that would settle
 * whether the near cadence or the roster period is the binding constraint.
 *
 * Designed to be cheap enough to run always: a fixed-size ring per observer, no allocation on the
 * hot path beyond the record itself, and a hard cap on how many observers are tracked.
 */

export interface ObserverSendSample {
  /** Actors whose new version was actually written this pass. */
  sent: number;
  /** Actors skipped because the socket was over the backlog limit. */
  backpressured: number;
  /** Actors skipped because they were outside this pass's rotation slots. */
  notRotated: number;
  /** Actors with no new version, so nothing to send. Excluded from every average. */
  unchanged: number;
  /** How long the oldest still-unsent actor has been waiting, in ms; null when none pending. */
  oldestUnsentMs: number | null;
  nowMs: number;
}

export interface ObserverSendSummary {
  observerId: string;
  samples: number;
  sentRecords: number;
  /** Passes where at least one actor was refused for backpressure. */
  backpressurePasses: number;
  backpressureRecords: number;
  rotationLimitedPasses: number;
  rotationLimitedRecords: number;
  /** Effective near passes per second over the measured window. */
  passesPerSecond: number | null;
  oldestUnsentP50Ms: number | null;
  oldestUnsentP95Ms: number | null;
  oldestUnsentMaxMs: number | null;
}

export interface SendDiagnosticsOptions {
  /** Ring capacity per observer. Older samples are dropped. Default 240. */
  window?: number;
  /** Hard cap on tracked observers; extra ids are ignored, not queued. Default 128. */
  maxObservers?: number;
}

export interface SendDiagnostics {
  record(observerId: string, sample: ObserverSendSample): void;
  summary(): ObserverSendSummary[];
  /** Aggregate across every tracked observer, for a single stats line. */
  totals(): {
    observers: number; samples: number; sentRecords: number;
    backpressurePasses: number; backpressureRecords: number;
    rotationLimitedPasses: number; rotationLimitedRecords: number;
    oldestUnsentP95Ms: number | null; oldestUnsentMaxMs: number | null;
    droppedObservers: number;
  };
  reset(): void;
}

const DEFAULT_WINDOW = 240;
const DEFAULT_MAX_OBSERVERS = 128;

function rank(values: readonly number[], percentile: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * percentile) - 1)]!;
}

function assertCount(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative integer, received ${value}`);
}

export function createSendDiagnostics(options: SendDiagnosticsOptions = {}): SendDiagnostics {
  const window = options.window ?? DEFAULT_WINDOW;
  const maxObservers = options.maxObservers ?? DEFAULT_MAX_OBSERVERS;
  if (!Number.isSafeInteger(window) || window < 1) throw new RangeError('window must be a positive integer');
  if (!Number.isSafeInteger(maxObservers) || maxObservers < 1) throw new RangeError('maxObservers must be a positive integer');

  const rings = new Map<string, ObserverSendSample[]>();
  let droppedObservers = 0;

  return {
    record(observerId, sample) {
      if (typeof observerId !== 'string' || !observerId) throw new TypeError('observerId must be a non-empty string');
      assertCount(sample.sent, 'sent');
      assertCount(sample.backpressured, 'backpressured');
      assertCount(sample.notRotated, 'notRotated');
      assertCount(sample.unchanged, 'unchanged');
      if (!Number.isFinite(sample.nowMs)) throw new TypeError('nowMs must be finite');
      if (sample.oldestUnsentMs !== null && (!Number.isFinite(sample.oldestUnsentMs) || sample.oldestUnsentMs < 0)) {
        throw new RangeError('oldestUnsentMs must be null or a non-negative finite number');
      }
      let ring = rings.get(observerId);
      if (!ring) {
        // Bounded: a flood of new observer ids must not grow this without limit.
        if (rings.size >= maxObservers) { droppedObservers += 1; return; }
        ring = [];
        rings.set(observerId, ring);
      }
      ring.push(sample);
      if (ring.length > window) ring.splice(0, ring.length - window);
    },
    summary() {
      const out: ObserverSendSummary[] = [];
      for (const [observerId, ring] of rings) {
        if (!ring.length) continue;
        const sentRecords = ring.reduce((n, s) => n + s.sent, 0);
        const bpPasses = ring.filter(s => s.backpressured > 0).length;
        const bpRecords = ring.reduce((n, s) => n + s.backpressured, 0);
        const rotPasses = ring.filter(s => s.notRotated > 0).length;
        const rotRecords = ring.reduce((n, s) => n + s.notRotated, 0);
        const ages = ring.map(s => s.oldestUnsentMs).filter((v): v is number => v !== null);
        const spanMs = ring.length > 1 ? ring[ring.length - 1]!.nowMs - ring[0]!.nowMs : 0;
        out.push({
          observerId, samples: ring.length, sentRecords,
          backpressurePasses: bpPasses, backpressureRecords: bpRecords,
          rotationLimitedPasses: rotPasses, rotationLimitedRecords: rotRecords,
          passesPerSecond: spanMs > 0 ? (ring.length - 1) / (spanMs / 1000) : null,
          oldestUnsentP50Ms: rank(ages, 0.5), oldestUnsentP95Ms: rank(ages, 0.95),
          oldestUnsentMaxMs: ages.length ? Math.max(...ages) : null,
        });
      }
      return out.sort((a, b) => a.observerId.localeCompare(b.observerId));
    },
    totals() {
      const all = this.summary();
      const ages = all.map(s => s.oldestUnsentP95Ms).filter((v): v is number => v !== null);
      return {
        observers: all.length,
        samples: all.reduce((n, s) => n + s.samples, 0),
        sentRecords: all.reduce((n, s) => n + s.sentRecords, 0),
        backpressurePasses: all.reduce((n, s) => n + s.backpressurePasses, 0),
        backpressureRecords: all.reduce((n, s) => n + s.backpressureRecords, 0),
        rotationLimitedPasses: all.reduce((n, s) => n + s.rotationLimitedPasses, 0),
        rotationLimitedRecords: all.reduce((n, s) => n + s.rotationLimitedRecords, 0),
        oldestUnsentP95Ms: rank(ages, 0.95),
        oldestUnsentMaxMs: ages.length ? Math.max(...ages) : null,
        droppedObservers,
      };
    },
    reset() { rings.clear(); droppedObservers = 0; },
  };
}
