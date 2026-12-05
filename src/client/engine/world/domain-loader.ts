/**
 * A-R01/R02: the ONLY seam B/C/D content uses to enter the 4.0 runtime.
 *
 * This is a REAL asynchronous mount state machine — not a CLI counter. A chunk
 * reaches `mounted` only after: container resolved -> semantic root instantiated
 * -> ENH transform applied -> required collision sidecar resolved + registered.
 * Anything unresolved/broken is `blocked` and grants NO walkable support.
 *
 * Atomicity: build the new tier entirely off-scene; only when every gate passes
 * do we swap the scene children + support colliders in one synchronous step.
 * On failure/cancel the old tier stays mounted and the staged tier is destroyed.
 *
 * Coordinates (A-R01): chunk/asset/instance arrays are authoritative E/N/H
 * [east,north,height] (indices 0/1/2). Render is X=E,Y=H,Z=-N. Collision
 * sidecars are raw THREE [x,y,z] and are converted once in collision-sidecar.ts.
 */
import { Entity, type Application } from 'playcanvas';
import { chunkBoundsToFootprint, enToRender, quatToRender } from '../../../shared/world-v4/coordinates';
import type { Bounds, Quat, Transform, Vec3 } from '../../../shared/world-v4/schema';
import { ChunkStreamPlanner, type ResidencyPlan } from './streaming';
import { SupportIndex, type SupportCollider } from '../physics/support';
import { isUnresolvedUri, parseCollisionSidecar, toSupportColliders, type ResolvedSupport } from '../physics/collision-sidecar';
import { ContainerRegistry, createSemanticRoot, LoadCancelledError, type LoadedContainer } from '../assets/registry';

export interface CompiledAsset {
  assetId: string;
  kind: string;
  revision: string;
  visual: { lods: Array<{ level: number; uri: string }>; materialFamily: string; bounds?: Bounds };
  collision: { uri: string; supportRequired: boolean };
  anchors?: Array<{ id: string; position: Vec3 }>;
  stateBinding?: string;
}
export interface CompiledInstance {
  instanceId: string;
  assetId: string;
  domainId: string;
  chunkId: string;
  transform: Transform;
  stateBinding?: string;
}
export interface CompiledChunk {
  chunkId: string;
  domainId: string;
  bounds: Bounds;
  assets: CompiledAsset[];
  instances: CompiledInstance[];
}
export interface CompiledRegistry {
  schemaVersion: number;
  domainId: string;
  chunks: CompiledChunk[];
}

export type ChunkState = 'indexed' | 'loading' | 'mounted' | 'blocked' | 'failed' | 'unloaded';

export interface ChunkRuntime {
  chunkId: string;
  state: ChunkState;
  /** Structural counts come from the manifest; runtime counts are real scene facts. */
  structural: { assets: number; instances: number };
  runtime: { sceneEntities: number; colliders: number; blockers: number; lod: number };
  blocked: string[];
  error?: string;
}

export interface DomainLoadReport {
  domainId: string;
  structural: { chunks: number; assets: number; instances: number };
  runtime: { chunks: number; sceneEntities: number; colliders: number };
  blocked: string[];
  chunks: ChunkRuntime[];
}

export interface DomainLoaderDeps {
  app: Application;
  planner: ChunkStreamPlanner;
  support: SupportIndex;
  containers: ContainerRegistry;
  assetBaseUrl: string;
  /** Fetch a sidecar by manifest URI; injected for tests / custom transports. */
  fetchSidecar?: (uri: string) => Promise<unknown>;
  /** Highest visual LOD level we are willing to build (default 2). */
  maxLod?: number;
}

interface StagedTier {
  chunkId: string;
  lod: number;
  roots: Entity[];
  entities: Entity[];
  colliders: SupportCollider[];
  loads: Array<{ key: Parameters<ContainerRegistry['load']>[0]; entry: LoadedContainer }>;
}

interface ChunkSlot {
  chunk: CompiledChunk;
  state: ChunkState;
  mounted?: StagedTier;
  inFlight?: AbortController;
  generation: number;
  blocked: string[];
  error?: string;
  lastLod: number;
}

function joinUrl(base: string, uri: string): string {
  // C/D canonical assets may be served from the project-root public namespace
  // (e.g. `/models/world-v4/...`). Do not silently relocate those into the
  // legacy asset base; ordinary legacy relative URIs remain base-relative.
  if (uri.startsWith('/')) return uri;
  return `${base.replace(/\/$/, '')}/${uri.replace(/^\//, '')}`;
}

/** Tier -> desired visual LOD. Near is always full detail. */
function tierToLod(tier: ResidencyPlan['tier'], maxLod: number): number {
  if (tier === 'near') return 0;
  if (tier === 'middle') return Math.min(1, maxLod);
  return Math.min(2, maxLod);
}

/**
 * DomainLoader indexes registries (cheap) and mounts tiers on demand (expensive).
 * All mutating operations are serialized per chunk by `generation` + `inFlight`.
 */
export class DomainLoader {
  private readonly slots = new Map<string, ChunkSlot>();
  private readonly maxLod: number;
  private readonly fetchSidecar: (uri: string) => Promise<unknown>;
  private readonly sceneRoot: Entity;
  private domainGeneration = 0;

  constructor(private readonly deps: DomainLoaderDeps) {
    this.maxLod = deps.maxLod ?? 2;
    this.sceneRoot = deps.app.root;
    this.fetchSidecar = deps.fetchSidecar ?? (async (uri) => {
      const res = await fetch(joinUrl(deps.assetBaseUrl, uri));
      if (!res.ok) throw new Error(`sidecar fetch ${uri} -> HTTP ${res.status}`);
      return res.json();
    });
  }

  /** Index a compiled registry. NO network, NO scene mutation. */
  index(registry: CompiledRegistry): void {
    if (registry.schemaVersion !== 1) throw new Error(`unsupported registry schema ${registry.schemaVersion}`);
    const footprint = (chunk: CompiledChunk) => chunkBoundsToFootprint(chunk.bounds);
    for (const chunk of registry.chunks) {
      if (this.slots.has(chunk.chunkId)) continue; // idempotent re-index
      // coverageRequired comes from the REAL support contract, never a blanket false.
      const coverageRequired = chunk.assets.some((a) => !isUnresolvedUri(a.collision.uri));
      this.deps.planner.register({
        owner: chunk.domainId,
        id: chunk.chunkId,
        revision: 'compiled',
        ...footprint(chunk),
        staticGeometry: chunk.assets.every((a) => a.kind !== 'dynamic-interactive'),
        coverageRequired,
      });
      this.slots.set(chunk.chunkId, {
        chunk, state: 'indexed', generation: 0, blocked: [], lastLod: -1,
      });
    }
  }

  getSlot(chunkId: string): ChunkSlot | undefined { return this.slots.get(chunkId); }

  /**
   * Mount (or hot-swap) one chunk at the requested LOD. Returns the resulting
   * runtime state; callers that need to observe rejection await this promise.
   */
  async mountChunk(chunkId: string, options: { lod?: number; signal?: AbortSignal } = {}): Promise<ChunkRuntime> {
    const slot = this.slots.get(chunkId);
    if (!slot) throw new Error(`chunk ${chunkId} not indexed`);
    const lod = Math.min(options.lod ?? 0, this.maxLod);
    if (slot.state === 'mounted' && slot.lastLod === lod) return this.reportChunk(slot);

    // Cancel a stale in-flight attempt for this chunk only.
    slot.inFlight?.abort();
    const controller = new AbortController();
    slot.inFlight = controller;
    const generation = ++slot.generation;
    slot.state = 'loading';
    slot.blocked = [];
    slot.error = undefined;
    if (options.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    const staged: StagedTier = {
      chunkId, lod, roots: [], entities: [], colliders: [], loads: [],
    };
    try {
      await this.buildTier(slot, staged, controller.signal, generation);

      if (controller.signal.aborted || generation !== slot.generation) {
        throw new LoadCancelledError(`mount ${chunkId} superseded`);
      }
      // A blocked chunk is still mounted visually (看得见) but is reported as
      // `blocked`, never `mounted`/traversable (走不了). Only assets with real
      // sidecars contribute support colliders. This is the honest split the
      // 续建令 requires: unresolved must not masquerade as walkable ground.
      this.atomicSwap(slot, staged, generation);
      if (slot.blocked.length > 0) slot.state = 'blocked';
      return this.reportChunk(slot);
    } catch (err) {
      // Rollback: destroy staged visuals, release leases, keep the old tier.
      this.rollback(staged);
      if (generation !== slot.generation) return this.reportChunk(slot); // superseded by a newer attempt
      slot.state = 'failed';
      slot.error = String(err);
      return this.reportChunk(slot);
    } finally {
      if (slot.inFlight === controller) slot.inFlight = undefined;
    }
  }

  /** Build everything off-scene. Any failure aborts the whole tier. */
  private async buildTier(slot: ChunkSlot, staged: StagedTier, signal: AbortSignal, generation: number): Promise<void> {
    const { chunk } = slot;
    const byAsset = new Map(chunk.assets.map((a) => [a.assetId, a]));
    const instances = chunk.instances.filter((i) => byAsset.has(i.assetId));
    const containerCache = new Map<string, Promise<LoadedContainer>>();

    for (const inst of instances) {
      if (signal.aborted) throw new LoadCancelledError(`mount ${chunk.chunkId} aborted`);
      const asset = byAsset.get(inst.assetId)!;
      const key = this.pickLod(asset, staged.lod);
      if (!key) { slot.blocked.push(`${asset.assetId}: no LOD for level <= ${staged.lod}`); continue; }
      // A-R05: the manifest LOD uri is relative to assetBaseUrl. PlayCanvas Asset
      // resolves a bare relative url against the PAGE, so we must hand it the
      // fully-qualified url (the token key still uses the manifest uri for dedupe).
      const resolvedKey = { ...key, uri: joinUrl(this.deps.assetBaseUrl, key.uri) };
      const keyId = JSON.stringify([key.assetId, key.revision, key.level, key.uri]);

      let containerPromise = containerCache.get(keyId);
      if (!containerPromise) {
        containerPromise = this.deps.containers.load(resolvedKey, {
          generation: this.deps.containers.currentGeneration,
          signal,
        });
        containerCache.set(keyId, containerPromise);
      }
      let container: LoadedContainer;
      try {
        container = await containerPromise;
      } catch (err) {
        slot.blocked.push(`${asset.assetId}: ${String(err)}`);
        continue;
      }
      if (generation !== slot.generation) throw new LoadCancelledError(`mount ${chunk.chunkId} superseded during load`);
      if (!staged.loads.some((l) => l.key === key)) staged.loads.push({ key, entry: container });
      this.deps.containers.acquire(key);

      // Consume every declared sidecar, including blocker-only assets where
      // supportRequired=false. Floors and blockers have independent readiness.
      if (!isUnresolvedUri(asset.collision.uri)) {
        try {
          const support = await this.resolveSupport(asset, inst.instanceId, inst.transform);
          staged.colliders.push(...support.floors, ...support.blockers);
          if (support.truncated) slot.blocked.push(`${asset.assetId}: blocker sidecar truncated at runtime cap`);
          if (asset.collision.supportRequired && support.floors.length === 0) {
            slot.blocked.push(`${asset.assetId}: supportRequired but sidecar contains no walkable floor`);
          }
        } catch (err) {
          slot.blocked.push(`${asset.assetId}: collision ${String(err)}`);
        }
      } else if (asset.collision.supportRequired) {
        slot.blocked.push(`${asset.assetId}: unresolved collision URI (support unavailable)`);
      }

      // Instantiate semantic root off-scene and apply the ENH transform.
      // This happens for every resolved visual, regardless of support, so a
      // support-blocked asset is still visible but never walkable.
      const semantic = createSemanticRoot(inst.instanceId);
      const visual = container.instantiate(`${inst.instanceId}:visual`);
      semantic.visual.addChild(visual);
      this.applyTransform(semantic.root, inst.transform);
      staged.roots.push(semantic.root);
      staged.entities.push(semantic.root, semantic.visual, semantic.collider, semantic.effect, visual);
    }

    if (signal.aborted) throw new LoadCancelledError(`mount ${chunk.chunkId} aborted`);
  }

  private pickLod(asset: CompiledAsset, desired: number): LoadKey | undefined {
    const lods = [...asset.visual.lods].sort((a, b) => a.level - b.level);
    const exact = lods.find((l) => l.level === desired);
    const chosen = exact ?? lods.filter((l) => l.level <= desired).pop() ?? lods[0];
    if (!chosen) return undefined;
    return { assetId: asset.assetId, revision: asset.revision, level: chosen.level, uri: chosen.uri };
  }

  private async resolveSupport(asset: CompiledAsset, instanceId: string, transform: Transform): Promise<ResolvedSupport> {
    const raw = await this.fetchSidecar(asset.collision.uri);
    const sidecar = parseCollisionSidecar(raw, asset.assetId);
    return toSupportColliders(sidecar, instanceId, transform);
  }

  private applyTransform(root: Entity, t: Transform): void {
    const [e, n, h] = t.position;
    const q: Quat = t.rotation;
    const r = enToRender([e, n, h]);
    root.setLocalPosition(r[0], r[1], r[2]);
    const rq = quatToRender(q);
    root.setLocalRotation(rq[0], rq[1], rq[2], rq[3]);
    // Manifest scale is E/N/H; render scale is X/Y/Z = E/H/N.
    root.setLocalScale(t.scale[0], t.scale[2], t.scale[1]);
  }

  /** One synchronous commit: scene children + support colliders swap together. */
  private atomicSwap(slot: ChunkSlot, staged: StagedTier, generation: number): void {
    if (slot.mounted) {
      for (const c of slot.mounted.colliders) this.deps.support.remove(c.id);
      for (const r of slot.mounted.roots) this.sceneRoot.removeChild(r);
      for (const l of slot.mounted.loads) this.deps.containers.release(l.key);
      for (const r of slot.mounted.roots) r.destroy();
    }
    for (const r of staged.roots) this.sceneRoot.addChild(r);
    for (const c of staged.colliders) this.deps.support.insert(c);
    slot.mounted = staged;
    slot.state = 'mounted';
    slot.lastLod = staged.lod;
    slot.generation = generation;
  }

  /** Destroy an uncommitted tier; the old mounted tier is untouched. */
  private rollback(staged: StagedTier): void {
    for (const r of staged.roots) r.destroy();
    for (const l of staged.loads) this.deps.containers.release(l.key);
  }

  /** Unmount one chunk and free all of its scene/support/lease resources. */
  unmountChunk(chunkId: string): boolean {
    const slot = this.slots.get(chunkId);
    if (!slot) return false;
    slot.inFlight?.abort();
    slot.generation++;
    if (slot.mounted) {
      for (const c of slot.mounted.colliders) this.deps.support.remove(c.id);
      for (const r of slot.mounted.roots) { this.sceneRoot.removeChild(r); r.destroy(); }
      for (const l of slot.mounted.loads) this.deps.containers.release(l.key);
      slot.mounted = undefined;
    }
    slot.state = 'unloaded';
    slot.lastLod = -1;
    return true;
  }

  /** Domain exit: advance generation, cancel in-flight, unmount every chunk. */
  exitDomain(domainId: string): number {
    this.domainGeneration++;
    let count = 0;
    for (const [id, slot] of this.slots) {
      if (slot.chunk.domainId !== domainId) continue;
      this.unmountChunk(id);
      count++;
    }
    return count;
  }

  /** Plan and mount/unmount tiers from a player foot position. */
  async updateFromFoot(foot: { east: number; north: number }): Promise<DomainLoadReport> {
    const plans = this.deps.planner.plan(foot);
    await Promise.all(plans.map(async (p) => {
      const slot = this.slots.get(p.chunkId);
      if (!slot) return;
      if (p.tier === 'unloaded' && !this.isCoverageRequired(p.chunkId)) {
        this.unmountChunk(p.chunkId);
      } else if (p.tier !== 'unloaded') {
        await this.mountChunk(p.chunkId, { lod: tierToLod(p.tier, this.maxLod) });
      }
    }));
    return this.report();
  }

  private isCoverageRequired(chunkId: string): boolean {
    // planner owns residency; a coverage-required chunk is kept mounted even
    // when the pure planner suggests unload, so the ground never disappears.
    const c = this.deps.planner.list().find((d) => d.id === chunkId);
    return c?.coverageRequired === true;
  }

  reportChunk(slot: ChunkSlot): ChunkRuntime {
    const m = slot.mounted;
    return {
      chunkId: slot.chunk.chunkId,
      state: slot.state,
      structural: { assets: slot.chunk.assets.length, instances: slot.chunk.instances.length },
      runtime: {
        sceneEntities: m?.roots.length ?? 0,
        colliders: m?.colliders.filter((c) => c.walkable).length ?? 0,
        blockers: m?.colliders.filter((c) => !c.walkable).length ?? 0,
        lod: m?.lod ?? -1,
      },
      blocked: [...slot.blocked],
      error: slot.error,
    };
  }

  report(): DomainLoadReport {
    let sa = 0, si = 0, se = 0, sc = 0;
    const blocked: string[] = [];
    const chunks: ChunkRuntime[] = [];
    for (const slot of this.slots.values()) {
      const r = this.reportChunk(slot);
      chunks.push(r);
      sa += r.structural.assets; si += r.structural.instances;
      se += r.runtime.sceneEntities; sc += r.runtime.colliders;
      blocked.push(...r.blocked.map((b) => `${slot.chunk.chunkId}: ${b}`));
    }
    const mounted = chunks.filter((c) => c.state === 'mounted').length;
    return {
      domainId: [...new Set([...this.slots.values()].map((s) => s.chunk.domainId))].join(','),
      structural: { chunks: this.slots.size, assets: sa, instances: si },
      runtime: { chunks: mounted, sceneEntities: se, colliders: sc },
      blocked, chunks,
    };
  }
}

// Local type alias kept out of the public surface to avoid a circular import.
type LoadKey = Parameters<ContainerRegistry['load']>[0];
