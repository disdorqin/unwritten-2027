import {ChunkRegistry} from './registry';
import {ChunkSpatialIndex} from './spatial-index';
import {planChunk} from './planner';
import {drawableTier, initialPerfPolicy} from '../residency';
import type {PerfPolicy, PerfTier} from '../residency';
import {ResourceCache} from '../cache/resource-cache';
import {BuildCoordinator} from '../streaming/build-coordinator';
import {BudgetQueue} from '../streaming/budget-queue';
import {meshKey} from './contracts';
import type {
  ChunkDescriptor,
  FrameBudget,
  FrameInput,
  MeshBuilder,
  MeshKey,
  RenderPort,
  RenderTier,
  Resource,
} from './contracts';

/**
 * Residency executor: turns a plan into resident geometry.
 *
 * One frame is two steps with different risk profiles:
 *
 *  - `prepareFrame` plans desired residency from the foot position only (yaw is
 *    never an input), schedules asynchronous builds and prunes work whose tier
 *    stopped being wanted. It never uploads and never blocks on a builder.
 *  - `commitReady` spends a bounded per-frame budget on uploads, then swaps the
 *    visible representation. A tier that is not ready keeps the previous tier on
 *    screen; only if nothing is ready does the chunk report `unloaded`, which
 *    tells the host to fall back to the original renderer.
 *
 * The engine owns no world truth: it never moves a player, never answers
 * collision and never removes the only ground under the camera.
 */
export type PerfEngineStage = 'build' | 'upload' | 'warm' | 'show' | 'hide';

export type PerfEngineError = Readonly<{
  stage: PerfEngineStage;
  chunkId?: string;
  key?: MeshKey;
  error: string;
}>;

export type PerfEngineOptions<T, G> = Readonly<{
  builder: MeshBuilder<T>;
  port: RenderPort<T, G>;
  /** CPU-side decoded geometry budget. GPU memory stays the port's business. */
  cacheBytes: number;
  policy?: PerfPolicy;
  /** Initial upload allowance; hosts adapt it from measured frame data. */
  budget?: FrameBudget;
  /** Builds started per frame. Workers are finite; the default is conservative. */
  maxBuildsPerFrame?: number;
  maxBuildsInFlight?: number;
  retryDelayMs?: number;
  /** Upper bound for a tier's make-draw-ready step; expiry shows the tier anyway. */
  warmTimeoutMs?: number;
  /**
   * Keep the previous tier's GPU resource after a swap. Dual buffering costs
   * memory but avoids a re-upload when the player crosses the hysteresis band
   * again; hosts turn it on only where memory headroom is known.
   */
  keepTiers?: boolean;
  onError?: (error: PerfEngineError) => void;
  now?: () => number;
}>;

export type FramePlanReport = Readonly<{
  queried: number;
  desired: Readonly<Record<PerfTier, number>>;
  scheduled: number;
  pruned: number;
  unloaded: number;
  elapsedMs: number;
}>;

export type CommitReport = Readonly<{
  uploadsCompleted: number;
  uploadBytes: number;
  overshootMs: number;
  failures: readonly string[];
  pendingUploads: number;
  shows: number;
  hides: number;
  gpuBytes: number;
  warmsStarted: number;
  warmsCompleted: number;
  warmFailures: number;
  warmTimeouts: number;
}>;

export type PerfEngineStats = Readonly<{
  chunks: number;
  resident: number;
  shown: number;
  buildsInFlight: number;
  uploadsPending: number;
  cpuBytes: number;
  cpuBudgetBytes: number;
  gpuBytes: number;
  cacheHits: number;
  cacheMisses: number;
  buildsCompleted: number;
  uploadsCompleted: number;
  showCount: number;
  hideCount: number;
  failures: number;
  warmsStarted: number;
  warmsCompleted: number;
  warmFailures: number;
  warmTimeouts: number;
  warming: number;
}>;

type ChunkState = {
  descriptor: ChunkDescriptor;
  id: string;
  previous: PerfTier;
  desired: PerfTier;
  distance: number;
  shown?: RenderTier;
  /** Every mesh key this chunk ever created, so removal can clean all of them. */
  keys: Set<string>;
};

type WarmEntry = {key: MeshKey; startedAt: number; timedOut: boolean};

type GpuEntry<G> = {key: MeshKey; resource: Resource<G>};
type CpuLease<T> = {value: T; bytes: number; release: () => void};

const DEFAULT_BUDGET: FrameBudget = Object.freeze({ms: 3, bytes: 2 * 1024 * 1024});

function chunkIdOf(owner: string, id: string): string {
  return JSON.stringify([owner, id]);
}

export class PerfEngine<T, G> {
  private readonly registry = new ChunkRegistry();
  private readonly index = new ChunkSpatialIndex();
  private readonly states = new Map<string, ChunkState>();
  private readonly dirty = new Set<ChunkState>();
  private readonly cpu: ResourceCache<T>;
  private readonly coordinator: BuildCoordinator<T>;
  private readonly uploadQueue: BudgetQueue;
  private readonly policy: PerfPolicy;
  private readonly budget: FrameBudget;
  private readonly now: () => number;
  private readonly gpu = new Map<string, GpuEntry<G>>();
  private readonly warm = new Map<string, WarmEntry>();
  private readonly builds = new Map<string, MeshKey>();
  private readonly uploads = new Map<string, MeshKey>();
  private readonly retryAt = new Map<string, number>();
  private readonly counters = {cacheHits: 0, cacheMisses: 0, buildsCompleted: 0, uploadsCompleted: 0, showCount: 0, hideCount: 0, failures: 0, warmsStarted: 0, warmsCompleted: 0, warmFailures: 0, warmTimeouts: 0};
  private gpuBytes = 0;
  private frameUploadBytes = 0;
  private camera: unknown;
  private disposed = false;

  constructor(private readonly options: PerfEngineOptions<T, G>) {
    if (!Number.isSafeInteger(options.cacheBytes) || options.cacheBytes < 0) throw new RangeError('cacheBytes');
    this.policy = options.policy ?? initialPerfPolicy;
    this.budget = options.budget ?? DEFAULT_BUDGET;
    this.now = options.now ?? (() => performance.now());
    this.cpu = new ResourceCache<T>(options.cacheBytes);
    this.coordinator = new BuildCoordinator<T>(options.builder);
    this.uploadQueue = new BudgetQueue({now: this.now});
  }

  register(chunk: ChunkDescriptor): void {
    this.assertLive();
    const id = chunkIdOf(chunk.owner, chunk.id);
    const state = this.states.get(id);
    const previousRevision = state?.descriptor.revision;
    this.registry.register(chunk);
    if (state && previousRevision !== chunk.revision) this.releaseChunkState(id);
    if (state) this.index.remove(state.descriptor);
    this.index.insert(chunk);
    if (state) {
      state.descriptor = chunk;
      state.desired = 'unloaded';
      state.distance = Number.POSITIVE_INFINITY;
      this.dirty.add(state);
    } else {
      this.states.set(id, {descriptor: chunk, id, previous: 'unloaded', desired: 'unloaded', distance: Number.POSITIVE_INFINITY, keys: new Set()});
    }
  }

  remove(owner: string, id: string): boolean {
    this.assertLive();
    const chunkId = chunkIdOf(owner, id);
    const state = this.states.get(chunkId);
    if (state) this.index.remove(state.descriptor);
    this.releaseChunkState(chunkId);
    this.states.delete(chunkId);
    this.coordinator.cancelFor(owner, id);
    return this.registry.remove(owner, id);
  }

  /** Desired-state planning and build scheduling. Never uploads or blocks. */
  prepareFrame(input: FrameInput): FramePlanReport {
    this.assertLive();
    if (![input.east, input.north, input.frameMs, input.nowMs].every(Number.isFinite)) throw new RangeError('invalid frame input');
    const started = this.now();
    this.camera = input.camera;
    const reach = this.policy.far + this.policy.hysteresis;
    const candidates = new Set(this.index.query(input, reach));
    const desired: Record<PerfTier, number> = {near: 0, middle: 0, far: 0, unloaded: 0};
    let scheduled = 0;
    let unloaded = 0;
    let buildsStarted = 0;
    const maxBuildsPerFrame = this.options.maxBuildsPerFrame ?? 6;
    const maxBuildsInFlight = this.options.maxBuildsInFlight ?? 8;

    for (const state of this.states.values()) {
      const previousTier = state.desired;
      const plan = candidates.has(state.descriptor)
        ? planChunk(state.descriptor, input, previousTier, this.policy)
        : {tier: 'unloaded' as PerfTier, distance: Number.POSITIVE_INFINITY};
      state.previous = previousTier;
      state.desired = plan.tier;
      state.distance = plan.distance;
      desired[plan.tier] += 1;
      if (plan.tier === 'unloaded') {
        unloaded += 1;
        if (state.shown !== undefined) this.dirty.add(state);
        continue;
      }
      if (state.shown === plan.tier) continue;
      const key = this.key(state, plan.tier);
      const ks = meshKey(key);
      if (this.gpu.has(ks)) {
        state.keys.add(ks);
        this.counters.cacheHits += 1;
        this.dirty.add(state);
        continue;
      }
      if (this.uploads.has(ks) || this.builds.has(ks)) continue;
      const cached = this.cpu.acquire(ks);
      if (cached) {
        this.counters.cacheHits += 1;
        state.keys.add(ks);
        this.scheduleUpload(state, key, cached);
        continue;
      }
      this.counters.cacheMisses += 1;
      const retryAt = this.retryAt.get(ks);
      if (retryAt !== undefined && retryAt > input.nowMs) continue;
      if (buildsStarted >= maxBuildsPerFrame || this.builds.size >= maxBuildsInFlight) continue;
      scheduled += 1;
      buildsStarted += 1;
      this.startBuild(state, key);
    }
    const pruned = this.pruneStale();
    return {queried: candidates.size, desired, scheduled, pruned, unloaded, elapsedMs: this.now() - started};
  }

  /** Spend the upload budget, then swap every chunk whose better tier is ready. */
  commitReady(budget: FrameBudget = this.budget): CommitReport {
    this.assertLive();
    this.settleExpiredWarms();
    this.frameUploadBytes = 0;
    const drained = this.uploadQueue.drain(budget);
    let shows = 0;
    let hides = 0;
    for (const state of this.dirty) {
      if (!this.states.has(state.id)) continue;
      const before = state.shown;
      this.applyDrawable(state);
      if (before === state.shown) continue;
      if (state.shown !== undefined) shows += 1;
      if (before !== undefined) hides += 1;
    }
    this.dirty.clear();
    return {
      uploadsCompleted: drained.completed,
      uploadBytes: this.frameUploadBytes,
      overshootMs: drained.overshootMs,
      failures: drained.failures,
      pendingUploads: this.uploadQueue.pending,
      shows,
      hides,
      gpuBytes: this.gpuBytes,
      warmsStarted: this.counters.warmsStarted,
      warmsCompleted: this.counters.warmsCompleted,
      warmFailures: this.counters.warmFailures,
      warmTimeouts: this.counters.warmTimeouts,
    };
  }

  stats(): PerfEngineStats {
    let resident = 0;
    let shown = 0;
    for (const state of this.states.values()) {
      if (state.desired !== 'unloaded') resident += 1;
      if (state.shown !== undefined) shown += 1;
    }
    return {
      chunks: this.states.size,
      resident,
      shown,
      buildsInFlight: this.builds.size,
      uploadsPending: this.uploadQueue.pending,
      cpuBytes: this.cpu.bytes,
      cpuBudgetBytes: this.options.cacheBytes,
      gpuBytes: this.gpuBytes,
      warming: this.warm.size,
      ...this.counters,
    };
  }

  /** A chunk's visible tier, for host-side fallback decisions. */
  visibleTier(owner: string, id: string): RenderTier | undefined {
    return this.states.get(chunkIdOf(owner, id))?.shown;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.coordinator.dispose();
    for (const chunkId of [...this.states.keys()]) this.releaseChunkState(chunkId);
    this.states.clear();
    this.dirty.clear();
    this.uploadQueue.clear();
    this.index.clear();
    this.cpu.clear();
    this.gpu.clear();
    this.warm.clear();
    this.builds.clear();
    this.uploads.clear();
    this.retryAt.clear();
    this.gpuBytes = 0;
  }

  private key(state: ChunkState, tier: RenderTier): MeshKey {
    return {owner: state.descriptor.owner, id: state.descriptor.id, revision: state.descriptor.revision, tier};
  }

  private startBuild(state: ChunkState, key: MeshKey): void {
    const ks = meshKey(key);
    state.keys.add(ks);
    this.builds.set(ks, key);
    const priority = Math.max(1, 100_000 - Math.round(Number.isFinite(state.distance) ? state.distance : 100_000));
    this.coordinator.request(key, priority).then((resource) => {
      this.builds.delete(ks);
      if (!resource) return;
      if (this.disposed || !this.stillDesired(state, key)) {
        resource.dispose();
        return;
      }
      this.counters.buildsCompleted += 1;
      if (!this.cpu.put(ks, resource)) {
        resource.dispose();
        return;
      }
      const lease = this.cpu.acquire(ks);
      if (lease) this.scheduleUpload(state, key, lease);
    }).catch((error: unknown) => {
      this.builds.delete(ks);
      this.retryAt.set(ks, this.now() + (this.options.retryDelayMs ?? 5000));
      this.fail(this.errorOf('build', state, key, error));
    });
  }

  private scheduleUpload(state: ChunkState, key: MeshKey, cached: CpuLease<T>): void {
    const ks = meshKey(key);
    if (this.uploads.has(ks)) {
      cached.release();
      return;
    }
    this.uploads.set(ks, key);
    const priority = Math.max(1, 100_000 - Math.round(Number.isFinite(state.distance) ? state.distance : 100_000));
    const accepted = this.uploadQueue.enqueue({
      id: ks,
      priority,
      bytes: cached.bytes,
      estimatedMs: 0.25,
      run: () => {
        this.uploads.delete(ks);
        if (this.disposed) {
          cached.release();
          return;
        }
        try {
          const resource = this.options.port.upload(key, cached.value);
          this.gpu.set(ks, {key, resource});
          this.gpuBytes += resource.bytes;
          this.frameUploadBytes += resource.bytes;
          this.counters.uploadsCompleted += 1;
          this.beginWarm(state, key, resource);
          this.dirty.add(state);
        } catch (error) {
          this.retryAt.set(ks, this.now() + (this.options.retryDelayMs ?? 5000));
          this.fail(this.errorOf('upload', state, key, error));
          throw error;
        } finally {
          cached.release();
        }
      },
      cancel: () => {
        this.uploads.delete(ks);
        cached.release();
      },
    });
    if (!accepted) {
      this.uploads.delete(ks);
      cached.release();
    }
  }

  /**
   * Make a freshly uploaded tier draw-ready before it becomes visible. The
   * previous tier keeps rendering until this settles, so a warming chunk never
   * leaves the ground empty. Failure or timeout is fail-open.
   */
  private beginWarm(state: ChunkState, key: MeshKey, resource: Resource<G>): void {
    const port = this.options.port;
    if (typeof port.warm !== 'function') return;
    const ks = meshKey(key);
    const record: WarmEntry = {key, startedAt: this.now(), timedOut: false};
    this.warm.set(ks, record);
    this.counters.warmsStarted += 1;
    const settle = (error?: unknown): void => {
      if (this.warm.get(ks) !== record) return;
      this.warm.delete(ks);
      if (error === undefined) {
        this.counters.warmsCompleted += 1;
      } else {
        this.counters.warmFailures += 1;
        if (!this.disposed) this.fail(this.errorOf('warm', state, key, error));
      }
      if (!this.disposed && this.states.has(state.id)) this.dirty.add(state);
    };
    try {
      Promise.resolve(port.warm(key, resource.value, this.camera)).then(() => settle(), (error: unknown) => settle(error));
    } catch (error) {
      settle(error);
    }
  }

  /** True while a tier must stay hidden; an expired warm becomes fail-open. */
  private stillWarming(ks: string): boolean {
    const entry = this.warm.get(ks);
    if (!entry) return false;
    const timeout = this.options.warmTimeoutMs ?? 3000;
    if (this.now() - entry.startedAt < timeout) return true;
    entry.timedOut = true;
    this.warm.delete(ks);
    this.counters.warmTimeouts += 1;
    return false;
  }

  /** Fail-open sweep so a stuck warm never hides a tier forever. */
  private settleExpiredWarms(): void {
    const timeout = this.options.warmTimeoutMs ?? 3000;
    for (const [ks, entry] of [...this.warm]) {
      if (this.now() - entry.startedAt < timeout) continue;
      entry.timedOut = true;
      this.warm.delete(ks);
      this.counters.warmTimeouts += 1;
      const state = this.states.get(chunkIdOf(entry.key.owner, entry.key.id));
      if (state) this.dirty.add(state);
    }
  }

  private applyDrawable(state: ChunkState): void {
    const ready = new Set<RenderTier>();
    for (const ks of state.keys) {
      const entry = this.gpu.get(ks);
      if (!entry || entry.key.revision !== state.descriptor.revision) continue;
      if (this.stillWarming(ks)) continue;
      ready.add(entry.key.tier);
    }
    const target = drawableTier(state.shown ?? 'unloaded', state.desired, ready);
    if (target !== state.shown) {
      if (state.shown !== undefined) {
        const oldKey = this.key(state, state.shown);
        const entry = this.gpu.get(meshKey(oldKey));
        if (entry) {
          try {
            this.options.port.hide(oldKey);
          } catch (error) {
            this.fail(this.errorOf('hide', state, oldKey, error));
          }
          this.counters.hideCount += 1;
          if (!this.options.keepTiers) this.dropEntry(entry);
        }
        state.shown = undefined;
      }
      if (target !== 'unloaded') {
        const key = this.key(state, target);
        const entry = this.gpu.get(meshKey(key));
        if (entry) {
          try {
            this.options.port.show(key, entry.resource.value);
            state.shown = target;
            this.counters.showCount += 1;
          } catch (error) {
            this.fail(this.errorOf('show', state, key, error));
          }
        }
      }
    }
    if (state.shown !== undefined) this.evictOtherTiers(state, state.shown);
  }

  /** Keep only the visible tier resident; hysteresis (32 m) damps oscillation. */
  private evictOtherTiers(state: ChunkState, keep: RenderTier): void {
    if (this.options.keepTiers) return;
    for (const ks of [...state.keys]) {
      const entry = this.gpu.get(ks);
      if (!entry || entry.key.revision !== state.descriptor.revision || entry.key.tier === keep) continue;
      if (this.warm.has(ks)) continue;
      try {
        this.options.port.hide(entry.key);
      } catch (error) {
        this.fail(this.errorOf('hide', state, entry.key, error));
      }
      this.dropEntry(entry);
    }
  }

  private dropEntry(entry: GpuEntry<G>): void {
    try {
      entry.resource.dispose();
    } catch {
      // Disposal failures must not leak the bookkeeping entry.
    }
    this.gpuBytes = Math.max(0, this.gpuBytes - entry.resource.bytes);
    this.gpu.delete(meshKey(entry.key));
  }

  private pruneStale(): number {
    let pruned = 0;
    for (const [ks, key] of [...this.builds]) {
      const state = this.states.get(chunkIdOf(key.owner, key.id));
      if (!state || state.desired !== key.tier || state.descriptor.revision !== key.revision) {
        this.coordinator.cancel(key);
        this.builds.delete(ks);
        pruned += 1;
      }
    }
    for (const [ks, key] of [...this.uploads]) {
      const state = this.states.get(chunkIdOf(key.owner, key.id));
      if (!state || state.desired !== key.tier || state.descriptor.revision !== key.revision) {
        this.uploadQueue.cancel(ks);
        pruned += 1;
      }
    }
    return pruned;
  }

  private releaseChunkState(chunkId: string): void {
    const state = this.states.get(chunkId);
    if (!state) return;
    for (const ks of [...state.keys]) {
      this.uploads.delete(ks);
      this.uploadQueue.cancel(ks);
      this.builds.delete(ks);
      this.warm.delete(ks);
      const entry = this.gpu.get(ks);
      if (entry) {
        if (state.shown === entry.key.tier) {
          try {
            this.options.port.hide(entry.key);
            this.counters.hideCount += 1;
          } catch (error) {
            this.fail(this.errorOf('hide', state, entry.key, error));
          }
        }
        this.dropEntry(entry);
      }
      this.cpu.remove(ks);
      this.retryAt.delete(ks);
    }
    this.coordinator.cancelFor(state.descriptor.owner, state.descriptor.id);
    state.keys.clear();
    state.shown = undefined;
    state.desired = 'unloaded';
    state.previous = 'unloaded';
    this.dirty.delete(state);
  }

  private stillDesired(state: ChunkState, key: MeshKey): boolean {
    const current = this.states.get(state.id);
    return current === state && state.desired === key.tier && state.descriptor.revision === key.revision;
  }

  private errorOf(stage: PerfEngineStage, state: ChunkState, key: MeshKey | undefined, error: unknown): PerfEngineError {
    this.counters.failures += 1;
    return {stage, chunkId: state.id, key, error: error instanceof Error ? error.message : String(error)};
  }

  private fail(error: PerfEngineError): void {
    this.options.onError?.(error);
  }

  private assertLive(): void {
    if (this.disposed) throw new Error('PerfEngine is disposed');
  }
}

export type PlannedChunk = ReturnType<typeof planChunk>;

/**
 * Planning-only front end: desired residency for every registered chunk, with
 * no builds, uploads or host calls. Useful for hosts that already stream their
 * own geometry and only want the shared distance/hysteresis policy, and for
 * tests that assert residency without a renderer.
 */
export class PerformancePlanner {
  private readonly registry = new ChunkRegistry();
  private readonly previous = new Map<string, PerfTier>();

  constructor(private readonly policy: PerfPolicy = initialPerfPolicy) {}

  register(chunk: ChunkDescriptor): void {
    this.registry.register(chunk);
    const id = chunkIdOf(chunk.owner, chunk.id);
    if (!this.previous.has(id)) this.previous.set(id, 'unloaded');
  }

  remove(owner: string, id: string): boolean {
    this.previous.delete(chunkIdOf(owner, id));
    return this.registry.remove(owner, id);
  }

  plan(input: FrameInput): PlannedChunk[] {
    const plans: PlannedChunk[] = [];
    for (const chunk of this.registry.list()) {
      const id = chunkIdOf(chunk.owner, chunk.id);
      const plan = planChunk(chunk, input, this.previous.get(id) ?? 'unloaded', this.policy);
      this.previous.set(id, plan.tier);
      plans.push(plan);
    }
    return plans;
  }

  clear(): void {
    for (const chunk of this.registry.list()) this.remove(chunk.owner, chunk.id);
    this.previous.clear();
  }
}
