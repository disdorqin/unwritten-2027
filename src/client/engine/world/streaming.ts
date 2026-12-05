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

export interface ResidencyPlan {
  chunkId: string;
  tier: PerfTier;
  simulate: boolean;
  distance: number;
}

export interface StreamingWorldOptions {
  policy?: PerfPolicy;
  cacheBytes: number;
  frameBudget: FrameBudget;
  clock?: Clock;
}

const wallClock: Clock = { now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) };

/**
 * Domain/chunk registry + desired-state planner. Pure state; no GPU calls,
 * no scene mutation. Coverage-required chunks never unload (engine-perf rule).
 */
export class ChunkStreamPlanner {
  private readonly registry = new ChunkRegistry();
  private readonly tiers = new Map<string, PerfTier>();
  readonly policy: PerfPolicy;

  constructor(policy: PerfPolicy = initialPerfPolicy) { this.policy = policy; }

  register(chunk: ChunkDescriptor): void { this.registry.register(chunk); }
  remove(owner: string, id: string): boolean {
    this.tiers.delete(JSON.stringify([owner, id]));
    return this.registry.remove(owner, id);
  }

  list(): readonly ChunkDescriptor[] { return this.registry.list(); }

  /** Plan every chunk from the player's E/N foot position; returns desired tiers. */
  plan(foot: PerfFoot, owners?: ReadonlySet<string>): ResidencyPlan[] {
    return this.registry.list().filter((c) => !owners || owners.has(c.owner)).map((c) => {
      const key = JSON.stringify([c.owner, c.id]);
      const previous = this.tiers.get(key) ?? 'unloaded';
      const result = planChunk(c, foot as PerfFoot, previous, this.policy);
      this.tiers.set(key, result.tier);
      return { chunkId: c.id, tier: result.tier, simulate: result.simulate, distance: result.distance };
    });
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
  readonly budget: FrameBudget;

  constructor(options: StreamingWorldOptions) {
    this.cache = new ResourceCache<T>(options.cacheBytes);
    this.budget = options.frameBudget;
    this.queue = new BudgetQueue(options.clock ?? wallClock);
  }

  /** Acquire a pinned lease; pinned resources are never evicted by the cache. */
  acquire(key: string) { return this.cache.acquire(key); }

  /** Drain cooperative work under this frame's budget; reports real overshoot. */
  drainFrame() { return this.queue.drain(this.budget); }

  /** Store an uploaded resource; caller keeps ownership until this succeeds. */
  put(key: string, resource: Resource<T>): boolean { return this.cache.put(key, resource); }

  /** Release only unpinned resources; the only ground under a player stays. */
  remove(key: string): boolean { return this.cache.remove(key); }

  get bytes(): number { return this.cache.bytes; }
  get pending(): number { return this.queue.pending; }
}

export type { PerfChunk, PerfFoot, PerfTier, PerfPolicy, ChunkDescriptor, Resource, FrameBudget };
