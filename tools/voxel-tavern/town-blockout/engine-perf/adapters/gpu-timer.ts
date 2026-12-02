/**
 * Asynchronous GPU timer for WebGL2 hosts.
 *
 * Uses `EXT_disjoint_timer_query_webgl2` only. Time queries are polled on later
 * frames, so enabling the timer never stalls the GPU or the main thread. When
 * the extension or the GL context is missing, `available` stays false and
 * `read()` returns null: callers must report "GPU time unavailable" instead of
 * substituting a CPU number. Disjoint or aborted queries are dropped.
 */

export type GpuTimerQueryTarget = {
  getExtension(name: string): unknown;
  createQuery(): unknown;
};

export type GpuTimerGl = GpuTimerQueryTarget & {
  beginQuery(target: number, query: unknown): void;
  endQuery(target: number): void;
  getQueryParameter(query: unknown, parameter: number): unknown;
  getParameter(parameter: number): unknown;
  deleteQuery(query: unknown): void;
  flush?(): void;
};

type TimerExtension = {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
};

type PendingQuery = {
  query: unknown;
  startedAtPixel: number;
};

const MAX_PENDING = 24;

/** WebGL2 query pnames (GL_QUERY_RESULT / GL_QUERY_RESULT_AVAILABLE). */
const QUERY_RESULT = 0x8866;
const QUERY_RESULT_AVAILABLE = 0x8867;

export class GpuTimer {
  private readonly gl: GpuTimerGl;
  private readonly extension: TimerExtension;
  private readonly pending: PendingQuery[] = [];
  private active: PendingQuery | undefined;
  private lastMs: number | null = null;
  private dropped = 0;
  private completed = 0;

  private constructor(gl: GpuTimerGl, extension: TimerExtension) {
    this.gl = gl;
    this.extension = extension;
  }

  static tryCreate(gl: GpuTimerQueryTarget | undefined): GpuTimer | undefined {
    if (!gl) return undefined;
    const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null | undefined;
    if (!extension || typeof extension.TIME_ELAPSED_EXT !== 'number') return undefined;
    return new GpuTimer(gl as GpuTimerGl, extension);
  }

  get available(): boolean {
    return true;
  }

  /** Milliseconds of the most recently completed query, or null. */
  read(): number | null {
    return this.lastMs;
  }

  get droppedQueries(): number {
    return this.dropped;
  }

  get completedQueries(): number {
    return this.completed;
  }

  get pendingQueries(): number {
    return this.pending.length + (this.active ? 1 : 0);
  }

  begin(): boolean {
    if (this.active) return false;
    this.poll(false);
    if (this.pending.length >= MAX_PENDING) {
      this.dropped += 1;
      return false;
    }
    let query: unknown;
    try {
      query = this.gl.createQuery();
      this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, query);
    } catch {
      this.dropped += 1;
      return false;
    }
    this.active = { query, startedAtPixel: 0 };
    return true;
  }

  end(): void {
    const active = this.active;
    if (!active) return;
    this.active = undefined;
    try {
      this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    } catch {
      this.dropped += 1;
      return;
    }
    this.pending.push(active);
  }

  /** Call once per frame (outside the timed span) to harvest finished queries. */
  poll(collectNewest = true): number | null {
    if (this.pending.length === 0) return this.lastMs;
    const disjoint = this.gl.getParameter(this.extension.GPU_DISJOINT_EXT) === true;
    if (disjoint) {
      for (const pending of this.pending.splice(0)) this.gl.deleteQuery(pending.query);
      this.dropped += 1;
      return this.lastMs;
    }
    // A flush lets the driver retire finished queries without waiting for the
    // next frame's command buffer submission; it does not block the GPU.
    this.gl.flush?.();
    let newest: number | null = null;
    for (let index = this.pending.length - 1; index >= 0; index -= 1) {
      const pending = this.pending[index]!;
      let ready = false;
      try {
        ready = this.gl.getQueryParameter(pending.query, QUERY_RESULT_AVAILABLE) === true;
      } catch {
        ready = false;
      }
      if (!ready) continue;
      this.pending.splice(index, 1);
      let nanoseconds: unknown;
      try {
        nanoseconds = this.gl.getQueryParameter(pending.query, QUERY_RESULT);
      } catch {
        nanoseconds = null;
      } finally {
        this.gl.deleteQuery(pending.query);
      }
      if (typeof nanoseconds !== 'number' || !Number.isFinite(nanoseconds)) {
        this.dropped += 1;
        continue;
      }
      this.completed += 1;
      const milliseconds = nanoseconds / 1e6;
      if (newest === null && collectNewest) newest = milliseconds;
    }
    if (newest !== null) this.lastMs = newest;
    return this.lastMs;
  }

  dispose(): void {
    if (this.active) {
      try {
        this.gl.deleteQuery(this.active.query);
      } catch {
        /* context may already be lost */
      }
      this.active = undefined;
    }
    for (const pending of this.pending.splice(0)) {
      try {
        this.gl.deleteQuery(pending.query);
      } catch {
        /* ignore */
      }
    }
    this.lastMs = null;
  }
}
