import { parseCollisionSidecar, toSupportColliders, type CollisionSidecar } from './collision-sidecar';
import type { SupportCollider, SupportIndex } from './support';
import type { Transform } from '../../../shared/world-v4/schema';
import { createSourceBspCellProvider, parseSourceBspCellMap, parseSourceBspCollision } from './source-bsp';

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

/** Independent S-only resource path for shared housing/terrain support. It
 * consumes the same v1/v2 sidecars and SupportIndex as visual chunks, without
 * loading, instantiating, or leasing any GLB. */
export class SupportResourceRegistry {
  private readonly parsed = new Map<string, Promise<CollisionSidecar>>();
  private readonly sidecarRefs = new Map<string, number>();
  private readonly sidecarUse = new Map<string, number>();
  private readonly leases = new Map<string, SupportResourceLease>();
  private useStamp = 0;

  constructor(
    private readonly support: SupportIndex,
    private readonly fetchSidecar: (uri: string, signal?: AbortSignal) => Promise<unknown>,
    private readonly maxIdleSidecars = 24,
  ) {}

  async acquire(spec: SupportResourceSpec): Promise<SupportResourceLease> {
    if (!spec.assetId || !spec.revision || !spec.uri || !spec.domainId || !spec.chunkId || !spec.instanceId) {
      throw new Error('S-only resource requires asset/revision/uri/domain/chunk/instance identity');
    }
    if (spec.signal?.aborted) throw new Error('S-only resource request aborted before fetch');
    const key = JSON.stringify([spec.assetId, spec.revision, spec.uri, spec.domainId, spec.chunkId, spec.instanceId]);
    if (this.leases.has(key)) throw new Error(`S-only placement lease already exists: ${spec.instanceId}`);
    const cacheKey = JSON.stringify([spec.assetId, spec.revision, spec.uri]);
    let sidecar = this.parsed.get(cacheKey);
    if (!sidecar) {
      sidecar = this.fetchSidecar(spec.uri, spec.signal).then((raw) => parseCollisionSidecar(raw, spec.assetId));
      this.parsed.set(cacheKey, sidecar);
      void sidecar.catch(() => { if (this.parsed.get(cacheKey) === sidecar) this.parsed.delete(cacheKey); });
    }
    const parsed = await sidecar;
    if (spec.signal?.aborted) throw new Error('S-only resource request aborted after fetch');
    this.sidecarRefs.set(cacheKey, (this.sidecarRefs.get(cacheKey) ?? 0) + 1);
    this.sidecarUse.set(cacheKey, ++this.useStamp);
    let colliders: SupportCollider[] = [];
    let surfaceLeases: Array<() => void> = [];
    let surfaceIds: string[] = [];
    try {
      const resolved = toSupportColliders(parsed, spec.instanceId, spec.transform, { ...spec, domainId: spec.domainId });
      colliders = [...resolved.floors, ...resolved.blockers].map((c) => ({
        ...c, domainId: spec.domainId, chunkId: spec.chunkId, instanceId: spec.instanceId,
      }));
      if (parsed.floors.length && resolved.floors.length === 0 && resolved.surfaces.length === 0) {
        throw new Error(`S-only resource produced no floors: ${spec.assetId}`);
      }
      for (const collider of colliders) this.support.insert(collider);
      for (const surface of resolved.surfaces) {
        surfaceLeases.push(this.support.registerSurface(surface));
        surfaceIds.push(surface.id);
      }
    } catch (error) {
      for (const collider of colliders) this.support.remove(collider.id);
      for (const release of surfaceLeases.splice(0)) release();
      this.releaseSidecarRef(cacheKey);
      throw error;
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
    const collision = parseSourceBspCollision(source.collision);
    const cells = parseSourceBspCellMap(source.cells);
    const provider = createSourceBspCellProvider({ id: `source-bsp:${key}`, domainId: spec.domainId,
      collision, cells, cell: spec.cell, assembly: spec.assembly, roomId: spec.roomId, layerId: spec.layerId });
    if (spec.signal?.aborted) throw new Error('BSP S-only resource request aborted during validation');
    const releaseSurface = this.support.registerSurface(provider);
    let released = false;
    const lease: SupportResourceLease = {
      key, colliderIds: [], surfaceIds: [provider.id],
      release: () => {
        if (released || this.leases.get(key) !== lease) return false;
        released = true;
        releaseSurface();
        this.leases.delete(key);
        return true;
      },
    };
    this.leases.set(key, lease);
    return lease;
  }

  releaseDomain(domainId: string): number {
    let count = 0;
    for (const lease of [...this.leases.values()]) {
      const parsed = JSON.parse(lease.key) as string[];
      if (parsed[3] === domainId && lease.release()) count++;
    }
    return count;
  }

  get activeLeaseCount(): number { return this.leases.size; }
  get parsedSidecarCount(): number { return this.parsed.size; }

  private releaseSidecarRef(cacheKey: string): void {
    const refs = this.sidecarRefs.get(cacheKey) ?? 0;
    if (refs <= 1) this.sidecarRefs.delete(cacheKey); else this.sidecarRefs.set(cacheKey, refs - 1);
    this.sidecarUse.set(cacheKey, ++this.useStamp);
    this.trimParsed();
  }

  private trimParsed(): void {
    const idle = [...this.parsed.keys()].filter((key) => !this.sidecarRefs.has(key))
      .sort((a, b) => (this.sidecarUse.get(a) ?? 0) - (this.sidecarUse.get(b) ?? 0));
    while (idle.length > this.maxIdleSidecars) {
      const key = idle.shift()!;
      this.parsed.delete(key); this.sidecarUse.delete(key);
    }
  }
}
