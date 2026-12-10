/**
 * E04 world streaming port. Reuses the proven renderer-independent core from
 * engine-perf (planResidency / ChunkRegistry / ResourceCache / BudgetQueue)
 * instead of reimplementing residency, hysteresis or cache leasing.
 *
 * The PlayCanvas-specific part is only the RenderPort adapter: it uploads a
 * ready tier and keeps the previous visible tier on screen until replacement
 * is ready (atomic swap), so turning the camera never regenerates static
 * geometry or drops the ground under the player.
 */
import {
  planResidency,
  initialPerfPolicy,
  type PerfChunk,
  type PerfFoot,
  type PerfTier,
  type PerfPolicy,
} from '../../../../tools/voxel-tavern/town-blockout/engine-perf/residency';
import { ChunkRegistry } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/core/registry';
import type { ChunkDescriptor } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import { planChunk } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/core/planner';
import { ResourceCache } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/cache/resource-cache';
import { BudgetQueue } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/streaming/budget-queue';
import type { Resource, FrameBudget, Clock } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import type { BudgetJob } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/streaming/budget-queue';

export interface ResidencyPlan {
  chunkId: string;
  tier: PerfTier;
  simulate: boolean;
  distance: number;
}

export interface StreamFoot2D { east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }

/** Predict only from the real elapsed interval between submitted stream plans. */
export function predictStreamFoot(current: StreamFoot2D, previous: StreamFoot2D,
  elapsedSeconds: number, horizonSeconds = 1.5): StreamFoot2D {
  if (![current.east, current.north, previous.east, previous.north, elapsedSeconds, horizonSeconds].every(Number.isFinite)
    || elapsedSeconds <= 0 || horizonSeconds < 0) return { ...current };
  const east = current.east + (current.east - previous.east) / elapsedSeconds * horizonSeconds;
  const north = current.north + (current.north - previous.north) / elapsedSeconds * horizonSeconds;
  const height = Number.isFinite(current.height) && Number.isFinite(previous.height)
    ? current.height! + (current.height! - previous.height!) / elapsedSeconds * horizonSeconds : current.height;
  return Number.isFinite(east) && Number.isFinite(north)
    ? { ...current, east, north, ...(height === undefined ? {} : { height }) } : { ...current };
}

export interface StreamingWorldOptions {
  policy?: PerfPolicy;
  cacheBytes: number;
  frameBudget: FrameBudget;
  clock?: Clock;
}

export interface FrameBudgetSummary {
  samples: number;
  completed: number;
  failed: number;
  p95DrainMs: number;
  p95OvershootMs: number;
}

/** Windowed, bounded budget controller. It reacts only to caller-supplied
 * active-frame intervals; hidden/loading frames must be excluded by caller. */
export class AdaptiveStreamingBudget {
  private readonly samples: number[] = [];
  private current: FrameBudget;
  private readonly max: FrameBudget;
  private readonly min: FrameBudget;
  constructor(initial: FrameBudget, private readonly targetFrameMs = 16.67,
    bounds: { minMs?: number; minBytes?: number; maxMs?: number; maxBytes?: number } = {}) {
    if (![initial.ms, initial.bytes, targetFrameMs].every(Number.isFinite) || initial.ms <= 0 || initial.bytes < 0 || targetFrameMs <= 0) {
      throw new RangeError('invalid adaptive streaming budget');
    }
    this.min = { ms: bounds.minMs ?? Math.min(0.25, initial.ms), bytes: bounds.minBytes ?? Math.min(64 * 1024, initial.bytes) };
    this.max = { ms: bounds.maxMs ?? initial.ms, bytes: bounds.maxBytes ?? initial.bytes };
    if (![this.min.ms, this.min.bytes, this.max.ms, this.max.bytes].every(Number.isFinite)
      || this.min.ms <= 0 || this.min.bytes < 0 || this.max.ms < initial.ms || this.max.bytes < initial.bytes
      || this.min.ms > initial.ms || this.min.bytes > initial.bytes) throw new RangeError('invalid adaptive streaming budget bounds');
    this.current = { ms: initial.ms, bytes: initial.bytes };
  }

  get budget(): FrameBudget { return { ...this.current }; }
  reset(): void { this.samples.length = 0; this.current = { ...this.max }; }
  /** Drop an incomplete observation window without changing the chosen budget.
   * Use across visibility/device suspension so pre-suspension frames cannot be
   * combined with unrelated post-resume samples. */
  resetWindow(): void { this.samples.length = 0; }

  observe(frameMs: number, active = true): FrameBudget {
    if (!active || !Number.isFinite(frameMs) || frameMs <= 0) return this.budget;
    this.samples.push(frameMs);
    if (this.samples.length < 30) return this.budget;
    const slow = this.samples.filter((sample) => sample > this.targetFrameMs).length;
    const fast = this.samples.filter((sample) => sample < this.targetFrameMs * 0.65).length;
    if (slow >= 9) this.scale(0.8);
    else if (fast >= 27) this.scale(1.05);
    this.samples.length = 0;
    return this.budget;
  }

  private scale(factor: number): void {
    this.current = {
      ms: Math.max(this.min.ms, Math.min(this.max.ms, this.current.ms * factor)),
      bytes: Math.max(this.min.bytes, Math.min(this.max.bytes, Math.round(this.current.bytes * factor))),
    };
  }
}

const wallClock: Clock = { now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) };

/**
 * Domain/chunk registry + desired-state planner. Pure state; no GPU calls,
 * no scene mutation. Coverage-required chunks never unload (engine-perf rule).
 */
export class ChunkStreamPlanner {
  private readonly registry = new ChunkRegistry();
  private readonly tiers = new Map<string, PerfTier>();
  // Index by owner for scoped observations and cancellation of a single mount.
  private readonly byOwner = new Map<string, Map<string, ChunkDescriptor>>();
  readonly policy: PerfPolicy;
  private distanceScale = 1;
  private visualPolicy: PerfPolicy;

  constructor(policy: PerfPolicy = initialPerfPolicy) { this.policy = Object.freeze({...policy});this.visualPolicy=this.policy; }

  /** Bias only near/middle visual selection. Never shrink the far residency
   * boundary, simulation radius, protected coverage, or collision scope. */
  setVisualDistanceScale(scale:number):void {
    if(!Number.isFinite(scale)||scale<=0||scale>1)throw new RangeError('invalid visual LOD scale');
    this.distanceScale=scale;
    const near=Math.max(Math.min(this.policy.simulation,this.policy.near),this.policy.near*scale);
    this.visualPolicy=Object.freeze({...this.policy,near,middle:Math.max(near,this.policy.middle*scale)});
  }
  visualDistanceScale():number{return this.distanceScale;}
  visualResidencyPolicy():PerfPolicy{return this.visualPolicy;}

  register(chunk: ChunkDescriptor): void {
    this.registry.register(chunk);
    let entries = this.byOwner.get(chunk.owner);
    if (!entries) this.byOwner.set(chunk.owner, entries = new Map());
    entries.set(chunk.id, Object.freeze({...chunk}));
  }
  remove(owner: string, id: string): boolean {
    this.tiers.delete(JSON.stringify([owner, id]));
    const entries = this.byOwner.get(owner);
    entries?.delete(id);
    if (entries?.size === 0) this.byOwner.delete(owner);
    return this.registry.remove(owner, id);
  }
  owners(): ReadonlySet<string> { return new Set(this.byOwner.keys()); }
  observeChunk(owner: string, id: string, foot: PerfFoot): ResidencyPlan | undefined {
    const chunk = this.byOwner.get(owner)?.get(id);
    return chunk && this.observeDescriptor(chunk, foot);
  }
  private observeDescriptor(c: ChunkDescriptor, foot: PerfFoot): ResidencyPlan {
    const previous = this.tiers.get(JSON.stringify([c.owner, c.id])) ?? 'unloaded';
    const result = planChunk(c, foot, previous, this.visualPolicy);
    return { chunkId: c.id, tier: result.tier, simulate: result.simulate, distance: result.distance };
  }

  list(): readonly ChunkDescriptor[] { return this.registry.list(); }

  /** Observe from the last committed state without mutating hysteresis. */
  observe(foot: PerfFoot, owners?: ReadonlySet<string>): ResidencyPlan[] {
    // Preserve global registration order for multi-owner callers.
    if (owners?.size === 1) {
      const owner = owners.values().next().value!;
      return Array.from(this.byOwner.get(owner)?.values() ?? [], c => this.observeDescriptor(c, foot));
    }
    return this.registry.list().filter(c => !owners || owners.has(c.owner)).map(c => this.observeDescriptor(c, foot));
  }

  /** Commit the merged desired state once after current/predicted observations. */
  commit(owner: string, plan: Pick<ResidencyPlan, 'chunkId' | 'tier'>): void {
    if (!owner || !this.registry.has(owner,plan.chunkId)) {
      throw new Error(`unknown planner chunk ${owner}/${plan.chunkId}`);
    }
    this.tiers.set(JSON.stringify([owner, plan.chunkId]), plan.tier);
  }

  /** Compatibility helper for one-foot callers: observe and commit atomically. */
  plan(foot: PerfFoot, owners?: ReadonlySet<string>): ResidencyPlan[] {
    const chunks = this.registry.list().filter((c) => !owners || owners.has(c.owner));
    const result = this.observe(foot, owners);
    result.forEach((plan, index) => this.commit(chunks[index]!.owner, plan));
    return result;
  }

  /** Direct residency helper for a single chunk (uses engine-perf hysteresis). */
  static residency(chunk: PerfChunk, foot: PerfFoot, previous: PerfTier = 'unloaded', policy: PerfPolicy = initialPerfPolicy) {
    return planResidency(chunk, foot, previous, policy);
  }
}

/**
 * GPU-resource side: lease → build within frame budget → atomic swap.
 * Exposes the pure cache and queue so tests can assert eviction/pinning and
 * overshoot without a browser.
 */
export class StreamingResources<T> {
  readonly cache: ResourceCache<T>;
  readonly queue: BudgetQueue;
  private activeBudget: FrameBudget;
  private paused = false;
  private sequence = 0;
  private lastDrainResult: ReturnType<BudgetQueue['drain']> | null = null;
  private readonly frameHistory: Array<{ elapsedMs: number; overshootMs: number; completed: number; failed: number }> = [];

  constructor(options: StreamingWorldOptions) {
    this.cache = new ResourceCache<T>(options.cacheBytes);
    this.activeBudget = { ...options.frameBudget };
    this.queue = new BudgetQueue(options.clock ?? wallClock);
  }

  /** Acquire a pinned lease; pinned resources are never evicted by the cache. */
  acquire(key: string) { return this.cache.acquire(key); }

  /** Drain cooperative work under this frame's budget; reports real overshoot. */
  drainFrame() {
    if (this.paused) return { completed: 0, bytes: 0, elapsedMs: 0, overshootMs: 0,
      pending: this.queue.pending, failures: [] as string[] };
    this.lastDrainResult = this.queue.drain(this.activeBudget);
    this.frameHistory.push({ elapsedMs: this.lastDrainResult.elapsedMs,
      overshootMs: this.lastDrainResult.overshootMs, completed: this.lastDrainResult.completed,
      failed: this.lastDrainResult.failures.length });
    if (this.frameHistory.length > 120) this.frameHistory.shift();
    return this.lastDrainResult;
  }

  setFrameBudget(budget: FrameBudget): void {
    if (![budget.ms, budget.bytes].every(Number.isFinite) || budget.ms < 0 || budget.bytes < 0) throw new RangeError('invalid frame budget');
    this.activeBudget = { ms: budget.ms, bytes: budget.bytes };
  }
  get budget(): FrameBudget { return { ...this.activeBudget }; }
  setPaused(paused: boolean): void { this.paused = paused; }
  get isPaused(): boolean { return this.paused; }

  /**
   * Run a synchronous, indivisible engine stage at a frame boundary. Network
   * fetch/decode remains owned by PlayCanvas Asset loading; this queue bounds
   * the main-thread instantiation/scene-staging work after a container is ready.
   */
  scheduleFrameTask<R>(task: Omit<BudgetJob, 'id' | 'run' | 'cancel'> & {
    id?: string; signal?: AbortSignal; run: () => R;
  }): Promise<R> {
    const id = task.id ?? `frame-task:${++this.sequence}`;
    const { signal, run, ...budget } = task;
    if (signal?.aborted) return Promise.reject(new DOMException('frame task aborted', 'AbortError'));
    return new Promise<R>((resolve, reject) => {
      const removeAbort = () => signal?.removeEventListener('abort', onAbort);
      const onAbort = () => {
        if (!this.queue.cancel(id)) {
          removeAbort();
          reject(new DOMException('frame task aborted', 'AbortError'));
        }
      };
      const job: BudgetJob = {
        ...budget,
        id,
        run: () => {
          removeAbort();
          try { resolve(run()); } catch (error) { reject(error); throw error; }
        },
        cancel: () => {
          removeAbort();
          reject(new DOMException('frame task cancelled', 'AbortError'));
        },
      };
      if (!this.queue.enqueue(job)) {
        reject(new Error(`duplicate or invalid frame task ${id}`));
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
    });
  }

  /** Store an uploaded resource; caller keeps ownership until this succeeds. */
  put(key: string, resource: Resource<T>): boolean { return this.cache.put(key, resource); }

  /** Release only unpinned resources; the only ground under a player stays. */
  remove(key: string): boolean { return this.cache.remove(key); }

  get bytes(): number { return this.cache.bytes; }
  get pending(): number { return this.queue.pending; }
  get lastFrameBudgetResult(): ReturnType<BudgetQueue['drain']> | null { return this.lastDrainResult; }
  get frameBudgetSummary(): FrameBudgetSummary {
    const percentile = (values: number[]) => {
      if (!values.length) return 0;
      values.sort((a, b) => a - b);
      return values[Math.max(0, Math.ceil(values.length * 0.95) - 1)]!;
    };
    return {
      samples: this.frameHistory.length,
      completed: this.frameHistory.reduce((n, sample) => n + sample.completed, 0),
      failed: this.frameHistory.reduce((n, sample) => n + sample.failed, 0),
      p95DrainMs: percentile(this.frameHistory.map(sample => sample.elapsedMs)),
      p95OvershootMs: percentile(this.frameHistory.map(sample => sample.overshootMs)),
    };
  }
  /** Reset sampled scheduler diagnostics without cancelling queued work or evicting resources. */
  resetDiagnostics(): void { this.lastDrainResult = null; this.frameHistory.length = 0; }
  clear(): void { this.queue.clear(); this.cache.clear(); this.lastDrainResult = null; this.frameHistory.length = 0; }
}

export type { PerfChunk, PerfFoot, PerfTier, PerfPolicy, ChunkDescriptor, Resource, FrameBudget };
