import { parseCollisionSidecar, toSupportColliders, type CollisionSidecar } from './collision-sidecar';
import type { SupportCollider, SupportIndex } from './support';
import type { Transform } from '../../../shared/world-v4/schema';
import { createSourceBspCellProvider, createSourceBspModelProvider, parseSourceBspCellMap, parseSourceBspCollision,
  type SourceBspCellMap, type SourceBspCollision } from './source-bsp';

export interface SupportResourceSpec {
  assetId: string;
  revision: string;
  uri: string;
  domainId: string;
  chunkId: string;
  instanceId: string;
  transform?: Transform;
  roomId?: string;
  layerId?: string;
  signal?: AbortSignal;
}

export interface SupportResourceLease {
  readonly key: string;
  readonly colliderIds: readonly string[];
  readonly surfaceIds: readonly string[];
  release(): boolean;
}

export interface SourceBspSupportCellSpec extends Omit<SupportResourceSpec, 'transform'> {
  cell: readonly [east: number, north: number, height: number];
  assembly: { translationENH: readonly [east: number, north: number, height: number]; yawRadians: number };
  roomId?: string;
  layerId?: string;
}

export interface SourceBspMovingModelLease extends SupportResourceLease {
  /** Only invoke from an accepted authoritative dynamic-state update. */
  setMotionOffsetFromAuthority(offset: readonly [east: number, north: number, height: number]): void;
}

/** Independent S-only resource path for shared housing/terrain support. It
 * consumes the same v1/v2 sidecars and SupportIndex as visual chunks, without
 * loading, instantiating, or leasing any GLB. */
export class SupportResourceRegistry {
  private readonly parsed = new Map<string, Promise<CollisionSidecar>>();
  private readonly sidecarRefs = new Map<string, number>();
  private readonly sidecarUse = new Map<string, number>();
  private readonly leases = new Map<string, SupportResourceLease>();
  private readonly pendingPlacements = new Map<string, AbortController>();
  private readonly pendingSources = new Map<string, AbortController>();
  private readonly bspSources = new Map<string, { collision: SourceBspCollision; cells?: SourceBspCellMap; refs: number; used: number }>();
  private useStamp = 0;

  private bspSource(cacheKey: string, source: { collision: unknown; cells?: unknown }, needCells: boolean) {
    let record = this.bspSources.get(cacheKey);
    if (!record) {
      record = { collision: parseSourceBspCollision(source.collision),
        cells: source.cells === undefined ? undefined : parseSourceBspCellMap(source.cells), refs: 0, used: ++this.useStamp };
      this.bspSources.set(cacheKey, record);
    } else if (needCells && !record.cells) {
      if (source.cells === undefined) throw new Error('BSP cell map required');
      record.cells = parseSourceBspCellMap(source.cells);
    }
    record.used = ++this.useStamp;
    return record;
  }

  private releaseBspSource(cacheKey: string): void {
    const record = this.bspSources.get(cacheKey);
    if (record) { record.refs = Math.max(0, record.refs - 1); record.used = ++this.useStamp; }
    this.trimIdleBspSources();
  }

  private trimIdleBspSources(): void {
    const idle = [...this.bspSources.entries()].filter(([, v]) => v.refs === 0).sort((a, b) => a[1].used - b[1].used);
    while (idle.length > this.maxIdleSidecars) this.bspSources.delete(idle.shift()![0]);
  }

  constructor(
    private readonly support: SupportIndex,
    private readonly fetchSidecar: (uri: string, signal?: AbortSignal) => Promise<unknown>,
    private readonly maxIdleSidecars = 24,
  ) {
    if (!Number.isSafeInteger(maxIdleSidecars) || maxIdleSidecars < 0) throw new RangeError('invalid S-only idle cache cap');
  }

  async acquire(spec: SupportResourceSpec): Promise<SupportResourceLease> {
    if (!spec.assetId || !spec.revision || !spec.uri || !spec.domainId || !spec.chunkId || !spec.instanceId) {
      throw new Error('S-only resource requires asset/revision/uri/domain/chunk/instance identity');
    }
    if (spec.signal?.aborted) throw new Error('S-only resource request aborted before fetch');
    const key = JSON.stringify([spec.assetId, spec.revision, spec.uri, spec.domainId, spec.chunkId, spec.instanceId]);
    if (this.leases.has(key) || this.pendingPlacements.has(key)) throw new Error(`S-only placement lease already exists: ${spec.instanceId}`);
    const placement = new AbortController();
    this.pendingPlacements.set(key, placement);
    const forwardAbort = () => placement.abort();
    spec.signal?.addEventListener('abort', forwardAbort, {once:true});
    if(spec.signal?.aborted) placement.abort();
    const cacheKey = JSON.stringify([spec.assetId, spec.revision, spec.uri]);
    // References cover waiting consumers as well as active leases. A caller
    // cancelling must not abort another placement sharing the same raw S.
    this.sidecarRefs.set(cacheKey, (this.sidecarRefs.get(cacheKey) ?? 0) + 1);
    this.sidecarUse.set(cacheKey, ++this.useStamp);
    let colliders: SupportCollider[] = [];
    const inserted: string[] = [];
    const surfaceLeases: Array<() => void> = [];
    const surfaceIds: string[] = [];
    try {
      placement.signal.throwIfAborted();
      let sidecar = this.parsed.get(cacheKey);
      if (!sidecar) {
        const source = new AbortController();
        this.pendingSources.set(cacheKey, source);
        const created = Promise.resolve().then(() => this.fetchSidecar(spec.uri, source.signal))
          .then(raw => parseCollisionSidecar(raw, spec.assetId));
        sidecar = created;
        this.parsed.set(cacheKey, created);
        void created.then(() => {
          if (this.pendingSources.get(cacheKey) === source) this.pendingSources.delete(cacheKey);
          this.trimParsed();
        }, () => {
          if (this.pendingSources.get(cacheKey) === source) this.pendingSources.delete(cacheKey);
          if (this.parsed.get(cacheKey) === created) this.parsed.delete(cacheKey);
        });
      }
      const parsed = await new Promise<CollisionSidecar>((resolve, reject) => {
        const cleanup = () => placement.signal.removeEventListener('abort',aborted);
        const aborted = () => { cleanup(); reject(new DOMException('S-only placement aborted','AbortError')); };
        placement.signal.addEventListener('abort',aborted,{once:true});
        sidecar!.then(v=>{cleanup();resolve(v)},e=>{cleanup();reject(e)});
        if(placement.signal.aborted) aborted();
      });
      placement.signal.throwIfAborted();
      const resolved = toSupportColliders(parsed, spec.instanceId, spec.transform, { ...spec, domainId: spec.domainId });
      colliders = [...resolved.floors, ...resolved.blockers].map((c) => ({
        ...c, domainId: spec.domainId, chunkId: spec.chunkId, instanceId: spec.instanceId,
      }));
      if (parsed.floors.length && resolved.floors.length === 0 && resolved.surfaces.length === 0) {
        throw new Error(`S-only resource produced no floors: ${spec.assetId}`);
      }
      for (const collider of colliders) {
        if (this.support.hasCollider(collider.id)) throw new Error(`S-only collider already leased: ${collider.id}`);
        this.support.insert(collider); inserted.push(collider.id);
      }
      for (const surface of resolved.surfaces) {
        surfaceLeases.push(this.support.registerSurface({ ...surface, chunkId: spec.chunkId, instanceId: spec.instanceId }));
        surfaceIds.push(surface.id);
      }
    } catch (error) {
      for (const id of inserted) this.support.remove(id);
      for (const release of surfaceLeases.splice(0)) release();
      this.releaseSidecarRef(cacheKey);
      throw error;
    } finally {
      spec.signal?.removeEventListener('abort',forwardAbort);
      this.pendingPlacements.delete(key);
    }
    let released = false;
    const lease: SupportResourceLease = {
      key,
      colliderIds: colliders.map((c) => c.id),
      surfaceIds,
      release: () => {
        if (released || this.leases.get(key) !== lease) return false;
        released = true;
        for (const collider of colliders) this.support.remove(collider.id);
        for (const release of surfaceLeases.splice(0)) release();
        this.leases.delete(key);
        this.releaseSidecarRef(cacheKey);
        return true;
      },
    };
    this.leases.set(key, lease);
    return lease;
  }

  /**
   * Lease one exact BSP S cell independently from its visual GLB. Caller owns
   * source fetching/hash verification; this registry owns only provider
   * validation, SupportIndex registration and placement-scoped release.
   */
  acquireSourceBspCell(spec: SourceBspSupportCellSpec, source: { collision: unknown; cells: unknown }): SupportResourceLease {
    if (!spec.assetId || !spec.revision || !spec.uri || !spec.domainId || !spec.chunkId || !spec.instanceId) {
      throw new Error('BSP S-only resource requires asset/revision/uri/domain/chunk/instance identity');
    }
    if (spec.signal?.aborted) throw new Error('BSP S-only resource request aborted before registration');
    const key = JSON.stringify([spec.assetId, spec.revision, spec.uri, spec.domainId, spec.chunkId,
      spec.instanceId, 'source-bsp-cell', spec.cell]);
    if (this.leases.has(key)) throw new Error(`BSP S-only placement lease already exists: ${spec.instanceId}/${spec.cell.join(',')}`);
    const cacheKey = JSON.stringify([spec.assetId, spec.revision, spec.uri]);
    const cached = this.bspSource(cacheKey, source, true);
    const collision = cached.collision, cells = cached.cells!;
    let releaseSurface: () => void;
    let provider: ReturnType<typeof createSourceBspCellProvider>;
    try {
      provider = createSourceBspCellProvider({ id: `source-bsp:${key}`, domainId: spec.domainId,
        collision, cells, cell: spec.cell, assembly: spec.assembly, roomId: spec.roomId, layerId: spec.layerId });
      if (spec.signal?.aborted) throw new Error('BSP S-only resource request aborted during validation');
      releaseSurface = this.support.registerSurface(Object.assign(provider, {chunkId: spec.chunkId, instanceId: spec.instanceId}));
    } catch (error) { this.trimIdleBspSources(); throw error; }
    cached.refs++;
    let released = false;
    const lease: SupportResourceLease = {
      key, colliderIds: [], surfaceIds: [provider.id],
      release: () => {
        if (released || this.leases.get(key) !== lease) return false;
        released = true;
        releaseSurface();
        this.leases.delete(key);
        this.releaseBspSource(cacheKey);
        return true;
      },
    };
    this.leases.set(key, lease);
    return lease;
  }

  acquireSourceBspModel(spec: Omit<SourceBspSupportCellSpec, 'cell'> & {
    modelId: number; brushIds: readonly number[]; supportBrushIds?: readonly number[];
    closedOffsetENH: readonly [number, number, number]; openOffsetENH: readonly [number, number, number];
    motionPathENH?: readonly (readonly [number, number, number])[];
  }, source: { collision: unknown }): SourceBspMovingModelLease {
    if (!spec.assetId || !spec.revision || !spec.uri || !spec.domainId || !spec.chunkId || !spec.instanceId) {
      throw new Error('BSP moving S-only resource requires asset/revision/uri/domain/chunk/instance identity');
    }
    if (spec.signal?.aborted) throw new Error('BSP moving resource request aborted before registration');
    const key = JSON.stringify([spec.assetId, spec.revision, spec.uri, spec.domainId, spec.chunkId,
      spec.instanceId, 'source-bsp-model', spec.modelId, spec.brushIds]);
    if (this.leases.has(key)) throw new Error(`BSP moving S-only lease already exists: ${spec.instanceId}/${spec.modelId}`);
    const cacheKey = JSON.stringify([spec.assetId, spec.revision, spec.uri]);
    const cached = this.bspSource(cacheKey, source, false);
    let releaseSurface: () => void;
    let moving: ReturnType<typeof createSourceBspModelProvider>;
    try {
      moving = createSourceBspModelProvider({ id: `source-bsp:${key}`, domainId: spec.domainId,
        collision: cached.collision, modelId: spec.modelId, brushIds: spec.brushIds, supportBrushIds: spec.supportBrushIds,
        assembly: spec.assembly, closedOffsetENH: spec.closedOffsetENH, openOffsetENH: spec.openOffsetENH,
        motionPathENH: spec.motionPathENH,
        roomId: spec.roomId, layerId: spec.layerId });
      if (spec.signal?.aborted) throw new Error('BSP moving resource request aborted during validation');
      releaseSurface = this.support.registerSurface(Object.assign(moving.provider, {chunkId: spec.chunkId, instanceId: spec.instanceId}));
    } catch (error) { this.trimIdleBspSources(); throw error; }
    cached.refs++;
    let released = false;
    const lease: SourceBspMovingModelLease = {
      key, colliderIds: [], surfaceIds: [moving.provider.id],
      setMotionOffsetFromAuthority: (offset) => { if (released) throw new Error('BSP moving lease is released'); moving.setMotionOffsetFromAuthority(offset); },
      release: () => {
        if (released || this.leases.get(key) !== lease) return false;
        released = true; releaseSurface(); this.leases.delete(key); this.releaseBspSource(cacheKey); return true;
      },
    };
    this.leases.set(key, lease);
    return lease;
  }

  releaseDomain(domainId: string): number {
    let count = 0;
    for (const [key, pending] of this.pendingPlacements) if (JSON.parse(key)[3] === domainId) pending.abort();
    for (const lease of [...this.leases.values()]) {
      const parsed = JSON.parse(lease.key) as string[];
      if (parsed[3] === domainId && lease.release()) count++;
    }
    return count;
  }

  get activeLeaseCount(): number { return this.leases.size; }
  get parsedSidecarCount(): number { return this.parsed.size; }
  /** Identity-accounting diagnostics, not decoded heap byte estimates. */
  get cacheDiagnostics() {
    return { parsed: this.parsed.size, referencedSources: this.sidecarRefs.size,
      pendingSources: this.pendingSources.size, useEntries: this.sidecarUse.size,
      pendingPlacements: this.pendingPlacements.size, activeLeases: this.leases.size,
      bspSources: this.bspSources.size };
  }

  private releaseSidecarRef(cacheKey: string): void {
    const refs = this.sidecarRefs.get(cacheKey) ?? 0;
    if (refs <= 1) {
      this.sidecarRefs.delete(cacheKey);
      const pending = this.pendingSources.get(cacheKey);
      if (pending) {
        this.pendingSources.delete(cacheKey); this.parsed.delete(cacheKey);
        pending.abort();
      }
    } else this.sidecarRefs.set(cacheKey, refs - 1);
    this.sidecarUse.set(cacheKey, ++this.useStamp);
    this.trimParsed();
  }

  private trimParsed(): void {
    const idle = [...this.parsed.keys()].filter((key) => !this.sidecarRefs.has(key) && !this.pendingSources.has(key))
      .sort((a, b) => (this.sidecarUse.get(a) ?? 0) - (this.sidecarUse.get(b) ?? 0));
    while (idle.length > this.maxIdleSidecars) {
      const key = idle.shift()!;
      this.parsed.delete(key); this.sidecarUse.delete(key);
    }
    // Rejected and final-consumer-aborted sources have no parsed cache row.
    // Retaining their LRU stamp forever would bypass the idle cache cap.
    for (const key of this.sidecarUse.keys()) {
      if (!this.parsed.has(key) && !this.sidecarRefs.has(key) && !this.pendingSources.has(key)) this.sidecarUse.delete(key);
    }
  }
}
