/** Host-side driver for the PF03-B retention warmup scheduler.
 *
 * `RetentionWarmup` decides *what* may be warmed and *how much* per frame; this
 * driver owns the asynchronous part that a real host needs:
 *  - at most one build in flight (two overlapping compiles would spike frames),
 *  - cancellation when the player moves again (release the batch instead of
 *    showing a half-built stream),
 *  - telemetry in the units the profile tool reads (batches, seams, bytes,
 *    programs, wall-clock milliseconds, cancellations),
 *  - deterministic bookkeeping so tests can assert without a GPU.
 *
 * The driver never decides tiers or visibility itself: the host feeds residency
 * changes (normally `deriveWarmupFeed`) and passes the current idle time.
 */
import type {RetentionSeam, RetentionWarmup} from './retention-warmup';

export type WarmupTickStatus = 'busy' | 'idle-blocked' | 'empty' | 'warmed' | 'failed' | 'cancelled';

export type WarmupTick = Readonly<{
  status: WarmupTickStatus;
  ids: readonly string[];
  bytes: number;
  programs: number;
  ms: number;
}>;

export type WarmupDriverOptions = Readonly<{
  queue: RetentionWarmup;
  /** Real warm work; throw or return false to mark the seams failed. */
  warm: (ids: readonly string[]) => boolean | void | Promise<boolean | void>;
  /** Monotonic clock in milliseconds; defaults to `performance.now` when present. */
  now?: () => number;
}>;

export type WarmupDriverStats = Readonly<{
  ticks: number;
  busyTicks: number;
  warmedBatches: number;
  warmedSeams: number;
  failedSeams: number;
  cancelledBatches: number;
  bytesWarmed: number;
  programsWarmed: number;
  msWarming: number;
}>;

type InFlight = {
  generation: number;
  ids: readonly string[];
  bytes: number;
  programs: number;
  startedAt: number;
};

const defaultNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

export class RetentionWarmupDriver {
  private readonly queue: RetentionWarmup;
  private readonly warm: WarmupDriverOptions['warm'];
  private readonly clock: () => number;
  private inFlight: InFlight | null = null;
  private cancelRequested = false;
  private generation = 0;
  private counters = {
    ticks: 0,
    busyTicks: 0,
    warmedBatches: 0,
    warmedSeams: 0,
    failedSeams: 0,
    cancelledBatches: 0,
    bytesWarmed: 0,
    programsWarmed: 0,
    msWarming: 0,
  };

  constructor(options: WarmupDriverOptions) {
    this.queue = options.queue;
    this.warm = options.warm;
    this.clock = options.now ?? defaultNow;
  }

  /** Adds derived seams; returns how many were new (dedupe is by id). */
  feed(feed: readonly RetentionSeam[]): number {
    let added = 0;
    for (const seam of feed) if (this.queue.add(seam)) added += 1;
    return added;
  }

  get busy(): boolean {
    return this.inFlight !== null;
  }

  stats(): WarmupDriverStats {
    return {...this.counters};
  }

  /**
   * One host frame: schedules at most one warm batch. Never overlaps a build.
   * `idleMs` is the time the player has been standing still; `visible` lists
   * seams the resolver is already displaying (they are dropped, not warmed).
   */
  async tick(input: {idleMs?: number; visible?: readonly string[]} = {}): Promise<WarmupTick> {
    this.counters.ticks += 1;
    if (this.inFlight) {
      this.counters.busyTicks += 1;
      return {status: 'busy', ids: this.inFlight.ids, bytes: this.inFlight.bytes, programs: this.inFlight.programs, ms: 0};
    }
    const idleBlockedBefore = this.queue.stats().idleBlocked;
    const batch = this.queue.next({idleMs: input.idleMs ?? Infinity, visible: input.visible});
    if (!batch) {
      const blocked = this.queue.stats().idleBlocked > idleBlockedBefore;
      return {status: blocked ? 'idle-blocked' : 'empty', ids: [], bytes: 0, programs: 0, ms: 0};
    }
    const generation = this.generation;
    this.cancelRequested = false;
    const startedAt = this.clock();
    this.inFlight = {generation, ids: batch.ids, bytes: batch.bytes, programs: batch.programs, startedAt};
    let ok = true;
    try {
      const result = await this.warm(batch.ids);
      if (result === false) ok = false;
    } catch {
      ok = false;
    }
    const elapsed = Math.max(0, this.clock() - startedAt);
    this.counters.msWarming += elapsed;
    this.inFlight = null;
    // A cancel() during the build bumps the generation: the result is stale and
    // the batch goes back to the pool instead of being shown as warmed.
    if (generation !== this.generation) {
      this.queue.release(batch.ids);
      this.counters.cancelledBatches += 1;
      return {status: 'cancelled', ids: batch.ids, bytes: batch.bytes, programs: batch.programs, ms: elapsed};
    }
    if (!ok) {
      this.queue.fail(batch.ids);
      this.counters.failedSeams += batch.ids.length;
      return {status: 'failed', ids: batch.ids, bytes: batch.bytes, programs: batch.programs, ms: elapsed};
    }
    this.queue.complete(batch.ids);
    this.counters.warmedBatches += 1;
    this.counters.warmedSeams += batch.ids.length;
    this.counters.bytesWarmed += batch.bytes;
    this.counters.programsWarmed += batch.programs;
    return {status: 'warmed', ids: batch.ids, bytes: batch.bytes, programs: batch.programs, ms: elapsed};
  }

  /**
   * The player moved (or the region unloaded): asks the running build to be
   * discarded. Returns true when there was something to cancel.
   */
  cancel(): boolean {
    if (!this.inFlight || this.cancelRequested) return false;
    this.cancelRequested = true;
    this.generation += 1;
    return true;
  }
}
