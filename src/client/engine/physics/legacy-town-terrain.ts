import { bridgeAt, createTerrainGrid, gridStep, sampleTerrainGrid, worldBounds, type TerrainGridSamples } from '../../../../tools/voxel-tavern/town-blockout/terrain';
import { DerivedDataCache, type DerivedCacheKey } from '../assets/derived-data-cache';
import type { SupportSurfaceProvider } from './support';

// Invalidate previous synchronous-generation cache entries on rollout.
const ALGORITHM_REVISION = 'town-triangle-grid-v2-worker';
const CACHE_NAMESPACE = 'uw4.legacy-town.terrain';
const CACHE_KEY = 'canonical-1m-elevation-and-surfaces';

export interface TerrainSampleCache {
  get(key: DerivedCacheKey): Promise<Uint8Array | undefined>;
  put(key: DerivedCacheKey, value: ArrayBuffer | ArrayBufferView): Promise<boolean>;
}

export interface PreparedLegacyTownTerrainSamples {
  samples: TerrainGridSamples;
  cacheHit: boolean;
  source: 'cache' | 'worker' | 'main-thread';
  workerComputeMs?: number;
}

/** Build a cache source fingerprint from every canonical terrain source in
 * the compiled registry. Missing source evidence disables caching rather than
 * reusing samples whose builder data revision cannot be proven.
 */
export function legacyTownTerrainSourceRevision(registry: {
  chunks: ReadonlyArray<{ assets?: ReadonlyArray<{ assetId: string; revision?: string; source?: { sourceRevision?: string } }>;
    assetIds?: ReadonlyArray<string> }>;
  sharedAssets?: Record<string, { assetId: string; revision?: string; source?: { sourceRevision?: string } }>;
  sharedAssetDigests?: Record<string, string>;
}): string | undefined {
  const definitions = new Map<string, { revision?: string; source?: { sourceRevision?: string } }>();
  for (const [assetId, asset] of Object.entries(registry.sharedAssets ?? {})) definitions.set(assetId, asset);
  for (const chunk of registry.chunks) for (const asset of chunk.assets ?? []) definitions.set(asset.assetId, asset);
  const entries: string[] = [];
  for (const assetId of LEGACY_TOWN_TERRAIN_SOURCES) {
    const asset = definitions.get(assetId);
    const digest = registry.sharedAssetDigests?.[assetId];
    if (!asset || !asset.revision || !asset.source?.sourceRevision || !digest) return undefined;
    entries.push(`${assetId}:${asset.revision}:${asset.source.sourceRevision}:${digest}`);
  }
  return entries.join('|');
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function packSamples(samples: TerrainGridSamples): Uint8Array {
  const bytes = new Uint8Array(samples.elevation.byteLength + samples.surfaces.byteLength);
  bytes.set(new Uint8Array(samples.elevation.buffer, samples.elevation.byteOffset, samples.elevation.byteLength));
  bytes.set(samples.surfaces, samples.elevation.byteLength);
  return bytes;
}

function unpackSamples(bytes: Uint8Array, sampleCount: number): TerrainGridSamples | undefined {
  const elevationBytes = sampleCount * Float32Array.BYTES_PER_ELEMENT;
  if (bytes.byteLength !== elevationBytes + sampleCount) return undefined;
  const aligned = bytes.slice(0, elevationBytes);
  const elevation = new Float32Array(aligned.buffer, aligned.byteOffset, sampleCount).slice();
  const surfaces = bytes.slice(elevationBytes);
  if (elevation.some(value => !Number.isFinite(value))) return undefined;
  return { elevation, surfaces };
}

function sampleInWorker(sampleCount: number, signal?: AbortSignal): Promise<PreparedLegacyTownTerrainSamples> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./legacy-town-terrain.worker.ts', import.meta.url), { type: 'module' });
    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;
    const finish = (error?: unknown, result?: PreparedLegacyTownTerrainSamples) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      if (result) resolve(result); else reject(error ?? new Error('Terrain worker failed'));
    };
    const onAbort = () => finish(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    timeout = setTimeout(() => finish(new Error('Terrain worker timed out')), 60_000);
    worker.onerror = () => finish(new Error('Terrain worker failed'));
    worker.onmessageerror = () => finish(new Error('Terrain worker payload could not be decoded'));
    worker.onmessage = ({ data }) => {
      if (data?.type !== 'town-terrain-samples-v1' ||
          !(data.elevation instanceof Float32Array) || !(data.surfaces instanceof Uint8Array) ||
          data.elevation.length !== sampleCount || data.surfaces.length !== sampleCount ||
          data.elevation.some((value: number) => !Number.isFinite(value)) ||
          !Number.isFinite(data.computeMs) || data.computeMs < 0) {
        finish(new Error('Invalid canonical terrain worker payload'));
        return;
      }
      finish(undefined, { samples: { elevation: data.elevation, surfaces: data.surfaces },
        cacheHit: false, source: 'worker', workerComputeMs: data.computeMs });
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) { onAbort(); return; }
    try { worker.postMessage({ type: 'sample-town-terrain-v1' }); } catch (error) { finish(error); }
  });
}

/** Hydrate the exact original 1m builder grid from a bounded persistent cache.
 * Cold browser misses use the canonical builder in a disposable module Worker.
 * Unsupported workers and failed cache transactions retain the exact fallback.
 */
export async function prepareLegacyTownTerrainSamples(options: { cache?: TerrainSampleCache; sourceRevision?: string; signal?: AbortSignal } = {}): Promise<PreparedLegacyTownTerrainSamples> {
  const { signal } = options;
  signal?.throwIfAborted();
  const canCache = !!options.sourceRevision;
  const ownedCache = canCache && !options.cache ? new DerivedDataCache({ budgetBytes: 8 * 1024 * 1024 }) : undefined;
  const store = canCache ? options.cache ?? ownedCache : undefined;
  const sampleCount = (worldBounds.width / gridStep + 1) * (worldBounds.depth / gridStep + 1);
  try {
    let key: DerivedCacheKey | undefined;
    if (store) {
      try {
        key = { namespace: CACHE_NAMESPACE, key: CACHE_KEY,
          sourceHash: await sha256Hex(`${options.sourceRevision}|${worldBounds.width}|${worldBounds.depth}|${gridStep}`),
          algorithm: ALGORITHM_REVISION };
        const cached = await store.get(key);
        signal?.throwIfAborted();
        const samples = cached && unpackSamples(cached, sampleCount);
        if (samples) return { samples, cacheHit: true, source: 'cache' };
      } catch { signal?.throwIfAborted(); }
    }
    let result: PreparedLegacyTownTerrainSamples | undefined;
    if (typeof Worker !== 'undefined') {
      try { result = await sampleInWorker(sampleCount, signal); }
      catch { signal?.throwIfAborted(); }
    }
    signal?.throwIfAborted();
    result ??= { samples: sampleTerrainGrid(), cacheHit: false, source: 'main-thread' };
    try { if (store && key) await store.put(key, packSamples(result.samples)); } catch { /* cache is opportunistic */ }
    signal?.throwIfAborted();
    return result;
  } finally {
    ownedCache?.close();
  }
}

/**
 * Coarse 4 m legacy walk boxes are retained as fallback/compatibility data,
 * but the original town builder's 1 m Float32 triangle grid is the canonical
 * S authority wherever those boxes came from terrain capture. This adapter
 * shares that exact source function and never extrapolates outside its domain.
 */
export const LEGACY_TOWN_TERRAIN_SOURCES = Object.freeze([
  'uw.town.town-street.original-town-walk.01',
  // This sidecar contains 1747 sampled terrain floors and zero prop blockers.
  // It is not the explicit pinewood or building collider source.
  'uw.town.town-street.street-props.01',
  'uw.town.town-core.town-fill-b1.01',
  'uw.town.town-core.town-fill-b3.01',
  'uw.town.town-core.town-fill-b3x.01',
  'uw.town.town-core.town-fill-b6.01',
  'uw.town.town-core.town-fill-east.01',
  'uw.town.town-core.town-fill-lake-east.01',
  'uw.town.town-core.town-fill-north-west.01',
  'uw.town.town-core.town-fill-north.01',
  'uw.town.town-core.town-fill-plum-slope.01',
  'uw.town.town-core.town-fill-reed-marsh.01',
  'uw.town.town-core.town-fill-rime-grove.01',
  'uw.town.town-core.town-fill-south-gate.01',
]);

/** Map only certified coarse terrain sources. The north capture has a half-meter
 * coarse-cell overhang past town-core's exact provider boundary into b3x. */
export function legacyTownTerrainOwnedSources(chunkId: string, assets: readonly string[]): string[] {
  const owned = assets.filter(id => LEGACY_TOWN_TERRAIN_SOURCES.includes(id));
  const north = 'uw.town.town-core.town-fill-north.01';
  if (chunkId === 'town-core-town-fill-b3x' && owned.includes('uw.town.town-core.town-fill-b3x.01') && !owned.includes(north)) owned.push(north);
  return owned;
}

export interface LegacyTownTerrainChunkScope {
  chunkId: string;
  bounds: { west: number; east: number; south: number; north: number; bottomH: number; topH: number };
  sourceCanonicalIds: ReadonlyArray<string>;
}

/** Builds one canonical 1 m sample grid; returned providers are cheap per-chunk views. */
export function createLegacyTownTerrainSupportFactory(samples?: TerrainGridSamples): (scope: LegacyTownTerrainChunkScope) => SupportSurfaceProvider {
  const grid = createTerrainGrid({ samples });
  const sample = (east: number, north: number) => {
    if (!Number.isFinite(east) || !Number.isFinite(north)
      || east < 0 || east > worldBounds.width || north < 0 || north > worldBounds.depth) return null;
    const heightH = grid.heightAt(east, north);
    if (!Number.isFinite(heightH)) return null;

    // Match createTerrainGrid.groundHeightAt's exact two-triangle cell split.
    // Bridge surfaces are flat and supplied by the canonical bridge authority.
    if (bridgeAt(east, north)) return { heightH, normal: [0, 0, 1] as const };
    const gx = east / gridStep, gn = north / gridStep;
    const i = Math.min(Math.floor(gx), grid.gridWidth - 2);
    const j = Math.min(Math.floor(gn), grid.gridDepth - 2);
    const u = gx - i, v = gn - j;
    const a = grid.elevation[j * grid.gridWidth + i]!;
    const b = grid.elevation[j * grid.gridWidth + i + 1]!;
    const c = grid.elevation[(j + 1) * grid.gridWidth + i]!;
    const d = grid.elevation[(j + 1) * grid.gridWidth + i + 1]!;
    const dhde = u + v <= 1 ? b - a : d - c;
    const dhdn = u + v <= 1 ? c - a : d - b;
    const inv = 1 / Math.hypot(dhde, dhdn, 1);
    return { heightH, normal: [-dhde * inv, -dhdn * inv, inv] as const };
  };
  return scope => ({ id: `legacy-town.canonical-terrain.v1:${scope.chunkId}`,
    // The mounted authority samples the heightfield under the centre foot.
    domainId: 'town', chunkId: scope.chunkId, centreFootOnly: true, replacesSourceCanonicalIds: scope.sourceCanonicalIds,
    bounds: scope.bounds, sample });
}
