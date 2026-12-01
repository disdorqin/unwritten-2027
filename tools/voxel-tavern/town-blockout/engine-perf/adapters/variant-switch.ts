import type {BuildRequest, MeshKey, RenderTier, Resource} from '../core/contracts';
import {meshKey} from '../core/contracts';
import type {ResourceCache} from '../cache/resource-cache';
import {BuildCoordinator} from '../streaming/build-coordinator';
import {
  disposeThreeObject,
  estimateThreeBytes,
  type ThreeHandle,
  type ThreePayload,
  type ThreeRenderPort,
} from './three-render-port';
import type {VariantRejection, VariantSet, VariantStateMessage, VariantId} from '../assets/variant-set';
import {variantResourceKey} from '../assets/variant-set';

export type VariantBuild = () => Promise<ThreePayload> | ThreePayload;

export interface VariantSwitchOptions {
  readonly set: VariantSet;
  readonly cache: ResourceCache<ThreeHandle>;
  readonly port: ThreeRenderPort;
  /** Owner written into every MeshKey; identifies the presenting host. */
  readonly owner: string;
  /** Tier used for variant payloads; variants are usually near scenery. */
  readonly tier?: RenderTier;
  readonly now?: () => number;
}

export type VariantSwitchResult = Readonly<{
  applied: boolean;
  reason: VariantRejection | 'superseded' | 'aborted' | null;
  slotKey: string;
  variantId: string;
  previousVariantId: string | null;
  /** True only when the variant id actually differs from the previous one. */
  changed: boolean;
  rebuilt: boolean;
  cacheHit: boolean;
  switched: boolean;
  superseded: boolean;
  bytes: number;
  buildMs: number | null;
}>;

type Entry = {
  readonly meshKey: MeshKey;
  readonly cacheKey: string;
  readonly variantId: VariantId;
  readonly handle: ThreeHandle;
  readonly bytes: number;
  /** Present when the handle is cache-owned and this controller holds a pin. */
  readonly lease: {release: () => void} | null;
  /** Present when the handle is not cached and this controller owns it. */
  readonly resource: Resource<ThreeHandle> | null;
  readonly rebuilt: boolean;
  readonly cacheHit: boolean;
};

export type VariantSwitchStats = Readonly<{
  slots: number;
  active: number;
  builds: number;
  cacheHits: number;
  switches: number;
  uploads: number;
  shownBytes: number;
  /** Keyed by `${slotKey}|${variantId}`; base parts never appear here. */
  buildsByKey: Readonly<Record<string, number>>;
}>;

/**
 * Applies discrete state changes to one render port.
 *
 * Guarantees, all covered by the fixtures in `town-engine-perf-variant.test.ts`:
 * - A state change builds and uploads at most the parts of the target variant.
 *   Shared base parts are never part of any build key, so a resident base keeps
 *   its revision and buffers while a lamp or hatch flips.
 * - The old variant stays visible until the new handle has passed the port's
 *   warm step; a failed or aborted build leaves the previous variant on screen.
 * - Re-visiting a variant whose revision did not change is a cache hit: no
 *   build, no upload.
 * - Stale sequences are rejected before any work starts, and a switch that was
 *   superseded by a newer state while its build ran never shows its result.
 *
 * The controller never touches collision, pick targets or the state authority;
 * hosts keep those untouched and call `apply()` with authoritative messages.
 */
export class VariantSwitchController {
  private readonly set: VariantSet;
  private readonly cache: ResourceCache<ThreeHandle>;
  private readonly port: ThreeRenderPort;
  private readonly owner: string;
  private readonly tier: RenderTier;
  private readonly now: () => number;
  private readonly builders = new Map<string, {slotKey: string; variantId: VariantId; build: VariantBuild}>();
  private readonly uploads = new Map<string, Promise<Entry | null>>();
  private readonly active = new Map<string, Entry>();
  private readonly generations = new Map<string, number>();
  private readonly buildCounts = new Map<string, number>();
  private readonly counters = {builds: 0, cacheHits: 0, switches: 0, uploads: 0};
  private readonly coordinator: BuildCoordinator<ThreePayload>;

  constructor(options: VariantSwitchOptions) {
    this.set = options.set;
    this.cache = options.cache;
    this.port = options.port;
    this.owner = options.owner;
    this.tier = options.tier ?? 'near';
    this.now = options.now ?? (() => Date.now());
    this.coordinator = new BuildCoordinator<ThreePayload>({
      build: (request: BuildRequest) => this.buildPayload(request.key),
    });
  }

  /** Register how one variant payload is produced. Every variant needs a builder. */
  register(slotKey: string, variantId: VariantId, build: VariantBuild): this {
    const slot = this.set.slot(slotKey);
    if (!slot) throw new TypeError(`unknown variant slot ${slotKey}`);
    if (!slot.variants[variantId]) throw new TypeError(`unknown variant ${variantId} for ${slotKey}`);
    const id = meshKey(this.meshKeyFor(slotKey, variantId));
    if (this.builders.has(id)) throw new TypeError(`variant builder already registered: ${id}`);
    this.builders.set(id, {slotKey, variantId, build});
    return this;
  }

  /** Build and show every slot's initial variant. Await before the first frame. */
  async initialize(): Promise<readonly VariantSwitchResult[]> {
    const results: VariantSwitchResult[] = [];
    for (const slot of this.set.list()) {
      const slotKey = slot.slotKey;
      results.push(await this.switchTo(slotKey, slot.initialVariantId, slot.initialVariantId, false, null));
    }
    return results;
  }

  /** Apply one authoritative state message. Stale messages do no work at all. */
  async apply(message: VariantStateMessage): Promise<VariantSwitchResult> {
    const decision = this.set.apply(message);
    const slotKey = String(decision.slotKey);
    if (!decision.applied) {
      return {
        applied: false,
        reason: decision.reason,
        slotKey,
        variantId: decision.currentVariantId ?? '',
        previousVariantId: decision.currentVariantId,
        changed: false,
        rebuilt: false,
        cacheHit: false,
        switched: false,
        superseded: false,
        bytes: 0,
        buildMs: null,
      };
    }
    const generation = (this.generations.get(slotKey) ?? 0) + 1;
    this.generations.set(slotKey, generation);
    if (!decision.changed) {
      const active = this.active.get(slotKey);
      return {
        applied: true,
        reason: null,
        slotKey,
        variantId: decision.variantId,
        previousVariantId: decision.previousVariantId,
        changed: false,
        rebuilt: false,
        cacheHit: active !== undefined,
        switched: false,
        superseded: false,
        bytes: active?.bytes ?? 0,
        buildMs: null,
      };
    }
    return this.switchTo(slotKey, decision.variantId, decision.previousVariantId, decision.changed, generation);
  }

  current(slotKey: string): {variantId: VariantId; meshKey: MeshKey; bytes: number} | undefined {
    const entry = this.active.get(slotKey);
    return entry ? {variantId: entry.variantId, meshKey: entry.meshKey, bytes: entry.bytes} : undefined;
  }

  stats(): VariantSwitchStats {
    const buildsByKey: Record<string, number> = {};
    for (const [key, count] of [...this.buildCounts.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      buildsByKey[key] = count;
    }
    let shownBytes = 0;
    for (const entry of this.active.values()) shownBytes += entry.bytes;
    return {
      slots: this.set.size,
      active: this.active.size,
      builds: this.counters.builds,
      cacheHits: this.counters.cacheHits,
      switches: this.counters.switches,
      uploads: this.counters.uploads,
      shownBytes,
      buildsByKey,
    };
  }

  /** Hide every managed variant and drop pins; the caller owns the cache. */
  dispose(): void {
    for (const [slotKey, entry] of [...this.active]) {
      this.port.hide(entry.meshKey);
      this.release(entry);
      this.active.delete(slotKey);
    }
    this.coordinator.dispose();
    this.uploads.clear();
  }

  private release(entry: Entry): void {
    if (entry.lease) entry.lease.release();
    else entry.resource?.dispose();
  }

  private meshKeyFor(slotKey: string, variantId: VariantId): MeshKey {
    const slot = this.set.slot(slotKey);
    if (!slot) throw new TypeError(`unknown variant slot ${slotKey}`);
    const definition = slot.variants[variantId];
    if (!definition) throw new TypeError(`unknown variant ${variantId} for ${slotKey}`);
    return {owner: this.owner, id: `${slotKey}#${variantId}`, revision: definition.revision, tier: this.tier};
  }

  private buildPayload(key: MeshKey): Promise<Resource<ThreePayload>> {
    const id = meshKey(key);
    const registration = this.builders.get(id);
    if (!registration) return Promise.reject(new Error(`no variant builder for ${id}`));
    this.counters.builds += 1;
    const bundle = `${registration.slotKey}|${registration.variantId}`;
    this.buildCounts.set(bundle, (this.buildCounts.get(bundle) ?? 0) + 1);
    return Promise.resolve()
      .then(() => registration.build())
      .then((payload) => {
        const object = payload.object;
        const bytes = payload.bytes ?? estimateThreeBytes(object);
        const owned = payload.owned === true;
        return {
          value: {...payload, bytes},
          bytes,
          dispose: () => {
            if (owned) disposeThreeObject(object);
          },
        };
      });
  }

  private async switchTo(
    slotKey: string,
    variantId: VariantId,
    previousVariantId: VariantId | null,
    changed: boolean,
    generation: number | null,
  ): Promise<VariantSwitchResult> {
    const started = this.now();
    const entry = await this.obtain(slotKey, variantId);
    const buildMs = entry ? Math.max(0, this.now() - started) : null;
    if (!entry) {
      return {
        applied: true,
        reason: 'aborted',
        slotKey,
        variantId,
        previousVariantId,
        changed,
        rebuilt: false,
        cacheHit: false,
        switched: false,
        superseded: false,
        bytes: 0,
        buildMs,
      };
    }
    if (generation !== null && this.generations.get(slotKey) !== generation) {
      // A newer state arrived while this build ran: keep the newest visible
      // payload, never flash this one, and let the cache keep it if it is cached.
      this.release(entry);
      return {
        applied: true,
        reason: 'superseded',
        slotKey,
        variantId,
        previousVariantId,
        changed,
        rebuilt: entry.rebuilt,
        cacheHit: entry.cacheHit,
        switched: false,
        superseded: true,
        bytes: entry.bytes,
        buildMs,
      };
    }
    const old = this.active.get(slotKey);
    this.port.warm(entry.meshKey, entry.handle);
    this.port.show(entry.meshKey, entry.handle);
    this.counters.switches += 1;
    if (old) {
      // The authority can name a variant that is already the active handle
      // (e.g. the superseded build never reached the screen). Showing then
      // hiding the same key would blank it, so only swap distinct handles.
      if (meshKey(old.meshKey) === meshKey(entry.meshKey)) {
        this.release(old);
      } else {
        this.port.hide(old.meshKey);
        this.release(old);
      }
    }
    this.active.set(slotKey, entry);
    return {
      applied: true,
      reason: null,
      slotKey,
      variantId,
      previousVariantId,
      changed,
      rebuilt: entry.rebuilt,
      cacheHit: entry.cacheHit,
      switched: true,
      superseded: false,
      bytes: entry.bytes,
      buildMs,
    };
  }

  private obtain(slotKey: string, variantId: VariantId): Promise<Entry | null> {
    const slot = this.set.slot(slotKey);
    if (!slot) return Promise.resolve(null);
    const cacheKey = variantResourceKey(slot, variantId);
    const hit = this.cache.acquire(cacheKey);
    if (hit) {
      this.counters.cacheHits += 1;
      return Promise.resolve(this.entryOf(slotKey, variantId, cacheKey, hit.value, hit.bytes, {release: hit.release}, null, false, true));
    }
    const pending = this.uploads.get(cacheKey);
    if (pending) return pending;
    const key = this.meshKeyFor(slotKey, variantId);
    const task = this.coordinator
      .request(key, 0)
      .then((built) => {
        if (!built) return null;
        const uploaded = this.port.upload(key, built.value);
        // The port marks newly uploaded objects visible, but a variant payload
        // is uploaded before it is switched in: keep it hidden until `show`
        // so a superseded or still-building variant can never flash.
        uploaded.value.object.visible = false;
        this.counters.uploads += 1;
        const put = this.cache.put(cacheKey, uploaded);
        if (put) {
          const lease = this.cache.acquire(cacheKey);
          if (!lease) {
            uploaded.dispose();
            return null;
          }
          return this.entryOf(slotKey, variantId, cacheKey, lease.value, lease.bytes, {release: lease.release}, null, true, false);
        }
        return this.entryOf(slotKey, variantId, cacheKey, uploaded.value, uploaded.bytes, null, uploaded, true, false);
      })
      .finally(() => {
        this.uploads.delete(cacheKey);
      });
    this.uploads.set(cacheKey, task);
    return task;
  }

  private entryOf(
    slotKey: string,
    variantId: VariantId,
    cacheKey: string,
    handle: ThreeHandle,
    bytes: number,
    lease: {release: () => void} | null,
    resource: Resource<ThreeHandle> | null,
    rebuilt: boolean,
    cacheHit: boolean,
  ): Entry {
    return {
      meshKey: this.meshKeyFor(slotKey, variantId),
      cacheKey,
      variantId,
      handle,
      bytes,
      lease,
      resource,
      rebuilt,
      cacheHit,
    };
  }
}
