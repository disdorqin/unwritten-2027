/**
 * Idle-time retention warmup for the town view batches (PF03-B).
 *
 * Measured problem (`.evidence/engine-perf/pf03-crater-trace.json`): at the
 * crater rim the first turn still carries a single ~1.2–2.0 s frame with
 * 298–692 ms of `getProgramInfoLog`, 58 shader compiles / 29 links, 1210 upload
 * calls and ~55 MB of buffers. Spinning the camera at the loading gate
 * (`spinWarm` arm) removes p95 (100.0 → 16.8 ms) but not the spike (max 1199.8
 * → 1166.3 ms) because the retention streams only get created once the player
 * actually moves; the spin never enters that state. Disabling shader error
 * reflection does not move the spike either (1232.9 → 1166.4 ms) and the
 * offscreen sweep only cuts already-created buffers (20.0 MB → 3.1 MB while
 * max stays 1099.7 ms).
 *
 * This module is the host-agnostic scheduler for the missing step: after
 * arrival, while the player is still, create the retention streams a few at a
 * time under a hard per-frame budget instead of letting the first walk build
 * all of them inside one gameplay frame. It does not create buffers itself and
 * does not know about three.js — the host reports byte/program costs per seam,
 * runs `next()` once per frame and calls `complete()` / `fail()` when the work
 * settles. Deterministic, resumable and cancellable.
 */

export type RetentionSeam = {
  /** Stable id, e.g. `${owner}/${chunkId}/${streamKey}`. */
  id: string;
  /** Estimated GPU bytes created by this stream (0 when unknown). */
  bytes: number;
  /** Estimated new shader programs/material variants (0 when unknown). */
  programs: number;
  /** Distance from the player at the time the seam enters retention, metres. */
  distance: number;
  /** Extra ordering bias; lower runs first. Default 0. */
  priority?: number;
};

export type RetentionWarmupOptions = {
  /** Byte budget per frame. Default 2 MiB. */
  maxBytesPerFrame?: number;
  /** Program budget per frame. Default 2. */
  maxProgramsPerFrame?: number;
  /** Item cap per frame regardless of budgets. Default 6. */
  maxItemsPerFrame?: number;
  /** Only warm after the player has been still this long. Default 600 ms. */
  minIdleMs?: number;
  /** Allow a single oversized item to run alone. Default true. */
  allowOversize?: boolean;
};

export type RetentionWarmupInput = {
  /** Milliseconds the player has been still; `Infinity` when unknown. */
  idleMs?: number;
  /** Seams that are already on screen and must not be warmed. */
  visible?: Iterable<string>;
};

export type RetentionWarmupBatch = {
  ids: string[];
  bytes: number;
  programs: number;
};

export type RetentionWarmupStats = {
  pending: number;
  warming: number;
  done: number;
  failed: number;
  batches: number;
  bytesQueued: number;
  bytesWarmed: number;
  programsWarmed: number;
  skippedVisible: number;
  idleBlocked: number;
};

type Entry = {
  seam: RetentionSeam;
  state: 'pending' | 'warming' | 'done' | 'failed';
};

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function sortKey(entry: Entry): [number, number, string] {
  return [entry.seam.distance, entry.seam.priority ?? 0, entry.seam.id];
}

function compareEntries(a: Entry, b: Entry): number {
  const ka = sortKey(a);
  const kb = sortKey(b);
  if (ka[0] !== kb[0]) return ka[0] - kb[0];
  if (ka[1] !== kb[1]) return ka[1] - kb[1];
  return ka[2] < kb[2] ? -1 : ka[2] > kb[2] ? 1 : 0;
}

export class RetentionWarmup {
  private readonly entries = new Map<string, Entry>();
  private readonly visibleSeen = new Set<string>();
  private readonly maxBytesPerFrame: number;
  private readonly maxProgramsPerFrame: number;
  private readonly maxItemsPerFrame: number;
  private readonly minIdleMs: number;
  private readonly allowOversize: boolean;
  private counters = {
    batches: 0,
    bytesWarmed: 0,
    programsWarmed: 0,
    skippedVisible: 0,
    idleBlocked: 0,
  };

  constructor(seams: readonly RetentionSeam[] = [], options: RetentionWarmupOptions = {}) {
    this.maxBytesPerFrame = Math.max(0, options.maxBytesPerFrame ?? 2 * 1024 * 1024);
    this.maxProgramsPerFrame = Math.max(0, options.maxProgramsPerFrame ?? 2);
    this.maxItemsPerFrame = Math.max(1, options.maxItemsPerFrame ?? 6);
    this.minIdleMs = Math.max(0, options.minIdleMs ?? 600);
    this.allowOversize = options.allowOversize ?? true;
    for (const seam of seams) this.add(seam);
  }

  /** Adds (or dedupes by id) a seam; returns false when it is already known. */
  add(seam: RetentionSeam): boolean {
    if (this.entries.has(seam.id)) return false;
    this.entries.set(seam.id, {
      seam: {
        id: seam.id,
        bytes: Math.max(0, finite(seam.bytes, 0)),
        programs: Math.max(0, finite(seam.programs, 0)),
        distance: Math.max(0, finite(seam.distance, 0)),
        priority: finite(seam.priority ?? 0, 0),
      },
      state: 'pending',
    });
    return true;
  }

  get size(): number {
    return this.entries.size;
  }

  pendingIds(): string[] {
    return [...this.entries.values()].filter((entry) => entry.state === 'pending').map((entry) => entry.seam.id);
  }

  warmingIds(): string[] {
    return [...this.entries.values()].filter((entry) => entry.state === 'warming').map((entry) => entry.seam.id);
  }

  /** Marks seams whose work settled; unknown ids are ignored. */
  complete(ids: Iterable<string>): number {
    let changed = 0;
    for (const id of ids) {
      const entry = this.entries.get(id);
      if (!entry || entry.state === 'done') continue;
      entry.state = 'done';
      this.counters.bytesWarmed += entry.seam.bytes;
      this.counters.programsWarmed += entry.seam.programs;
      changed += 1;
    }
    return changed;
  }

  /** Marks seams whose work failed; they are not retried by this scheduler. */
  fail(ids: Iterable<string>): number {
    let changed = 0;
    for (const id of ids) {
      const entry = this.entries.get(id);
      if (!entry || entry.state === 'failed') continue;
      entry.state = 'failed';
      changed += 1;
    }
    return changed;
  }

  /** Returns pending seams to the pool (e.g. a batch was cancelled). */
  release(ids: Iterable<string>): number {
    let changed = 0;
    for (const id of ids) {
      const entry = this.entries.get(id);
      if (!entry || entry.state !== 'warming') continue;
      entry.state = 'pending';
      changed += 1;
    }
    return changed;
  }

  /**
   * Picks the next batch. Returns null when idle, budgeted out, or empty.
   * Calling `next` moves the picked seams to `warming`; the host must later
   * call `complete`, `fail` or `release` for them.
   */
  next(input: RetentionWarmupInput = {}): RetentionWarmupBatch | null {
    const idleMs = input.idleMs ?? Infinity;
    if (idleMs < this.minIdleMs) {
      this.counters.idleBlocked += 1;
      return null;
    }
    if (input.visible) {
      for (const id of input.visible) this.visibleSeen.add(id);
    }
    const candidates = [...this.entries.values()]
      .filter((entry) => entry.state === 'pending')
      .sort(compareEntries);
    if (candidates.length === 0) return null;

    const ids: string[] = [];
    let bytes = 0;
    let programs = 0;
    for (const entry of candidates) {
      if (ids.length >= this.maxItemsPerFrame) break;
      if (this.visibleSeen.has(entry.seam.id)) {
        this.counters.skippedVisible += 1;
        entry.state = 'done';
        continue;
      }
      const nextBytes = bytes + entry.seam.bytes;
      const nextPrograms = programs + entry.seam.programs;
      const overBytes = nextBytes > this.maxBytesPerFrame;
      const overPrograms = nextPrograms > this.maxProgramsPerFrame;
      if (ids.length > 0 && (overBytes || overPrograms)) break;
      if (ids.length === 0 && (overBytes || overPrograms) && !this.allowOversize) break;
      ids.push(entry.seam.id);
      bytes = nextBytes;
      programs = nextPrograms;
      entry.state = 'warming';
      if (this.allowOversize && (overBytes || overPrograms)) break;
    }
    if (ids.length === 0) return null;
    this.counters.batches += 1;
    return {ids, bytes, programs};
  }

  stats(): RetentionWarmupStats {
    let pending = 0;
    let warming = 0;
    let done = 0;
    let failed = 0;
    let bytesQueued = 0;
    for (const entry of this.entries.values()) {
      bytesQueued += entry.seam.bytes;
      if (entry.state === 'pending') pending += 1;
      else if (entry.state === 'warming') warming += 1;
      else if (entry.state === 'done') done += 1;
      else failed += 1;
    }
    return {
      pending,
      warming,
      done,
      failed,
      batches: this.counters.batches,
      bytesQueued,
      bytesWarmed: this.counters.bytesWarmed,
      programsWarmed: this.counters.programsWarmed,
      skippedVisible: this.counters.skippedVisible,
      idleBlocked: this.counters.idleBlocked,
    };
  }
}
