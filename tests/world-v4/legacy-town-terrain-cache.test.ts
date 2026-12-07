import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_TOWN_TERRAIN_SOURCES, legacyTownTerrainSourceRevision, prepareLegacyTownTerrainSamples, type TerrainSampleCache } from '../../src/client/engine/physics/legacy-town-terrain';
import { sampleTerrainGrid } from '../../tools/voxel-tavern/town-blockout/terrain';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

class MemoryCache implements TerrainSampleCache {
  readonly rows = new Map<string, Uint8Array>();
  getCount = 0;
  putCount = 0;
  private id(key: Parameters<TerrainSampleCache['get']>[0]): string {
    return JSON.stringify([key.namespace, key.key, key.sourceHash, key.algorithm]);
  }
  async get(key: Parameters<TerrainSampleCache['get']>[0]) {
    this.getCount++;
    return this.rows.get(this.id(key))?.slice();
  }
  async put(key: Parameters<TerrainSampleCache['put']>[0], value: ArrayBuffer | ArrayBufferView) {
    this.putCount++;
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value.slice(0))
      : new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    this.rows.set(this.id(key), bytes);
    return true;
  }
}

test('legacy town derived cache hydrates exact builder Float32 samples and isolates revisions', async () => {
  const cache = new MemoryCache();
  const first = await prepareLegacyTownTerrainSamples({ cache, sourceRevision: 'manifest-source-a' });
  const canonical = sampleTerrainGrid();
  assert.equal(first.cacheHit, false);
  assert.deepEqual(first.samples.elevation, canonical.elevation);
  assert.deepEqual(first.samples.surfaces, canonical.surfaces);
  assert.equal(cache.putCount, 1);

  const second = await prepareLegacyTownTerrainSamples({ cache, sourceRevision: 'manifest-source-a' });
  assert.equal(second.cacheHit, true);
  assert.deepEqual(second.samples.elevation, canonical.elevation);
  assert.deepEqual(second.samples.surfaces, canonical.surfaces);
  assert.equal(cache.putCount, 1, 'cache hit avoids regenerating and rewriting the grid');

  // A structurally invalid payload is treated as a miss and replaced by the
  // exact builder result; dimensions are never guessed or padded.
  const key = [...cache.rows.keys()][0]!;
  cache.rows.set(key, new Uint8Array([1, 2, 3]));
  const recovered = await prepareLegacyTownTerrainSamples({ cache, sourceRevision: 'manifest-source-a' });
  assert.equal(recovered.cacheHit, false);
  assert.deepEqual(recovered.samples.elevation, canonical.elevation);
  assert.equal(cache.putCount, 2);

  const changedSource = await prepareLegacyTownTerrainSamples({ cache, sourceRevision: 'manifest-source-b' });
  assert.equal(changedSource.cacheHit, false, 'changed builder source identity must not reuse the previous cached grid');
  assert.equal(cache.putCount, 3);
});

test('terrain cache fingerprint requires every real registry source digest and changes with canonical revisions', () => {
  const registry = JSON.parse(readFileSync(resolve('assets-source/world-v4/legacy/legacy-world.registry.json'), 'utf8'));
  const sourceRevision = legacyTownTerrainSourceRevision(registry);
  assert.ok(sourceRevision);
  for (const id of LEGACY_TOWN_TERRAIN_SOURCES) {
    assert.ok(sourceRevision.includes(id));
    assert.ok(registry.sharedAssetDigests[id]);
  }
  const changed = structuredClone(registry);
  changed.sharedAssetDigests[LEGACY_TOWN_TERRAIN_SOURCES[0]!] = 'f'.repeat(64);
  assert.notEqual(legacyTownTerrainSourceRevision(changed), sourceRevision);
  delete changed.sharedAssets[LEGACY_TOWN_TERRAIN_SOURCES[1]!];
  assert.equal(legacyTownTerrainSourceRevision(changed), undefined, 'incomplete provenance disables caching');
});

test('legacy town source sampler remains available when persistent cache fails or lacks a version', async () => {
  const canonical = sampleTerrainGrid();
  const failingCache: TerrainSampleCache = {
    async get() { throw new Error('simulated IndexedDB quota/transaction failure'); },
    async put() { throw new Error('simulated quota exceeded'); },
  };
  const onFailure = await prepareLegacyTownTerrainSamples({ cache: failingCache, sourceRevision: 'valid-source' });
  assert.equal(onFailure.cacheHit, false);
  assert.deepEqual(onFailure.samples.elevation, canonical.elevation);
  assert.deepEqual(onFailure.samples.surfaces, canonical.surfaces);

  const cache = new MemoryCache();
  const unversioned = await prepareLegacyTownTerrainSamples({ cache });
  assert.equal(unversioned.cacheHit, false);
  assert.equal(cache.putCount, 0, 'unversioned source data must never create reusable persistent bytes');
  assert.deepEqual(unversioned.samples.elevation, canonical.elevation);
});
