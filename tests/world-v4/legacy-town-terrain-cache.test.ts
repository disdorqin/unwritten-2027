import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLegacyTownTerrainSamples, type TerrainSampleCache } from '../../src/client/engine/physics/legacy-town-terrain';
import { sampleTerrainGrid } from '../../tools/voxel-tavern/town-blockout/terrain';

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
  const first = await prepareLegacyTownTerrainSamples(cache);
  const canonical = sampleTerrainGrid();
  assert.equal(first.cacheHit, false);
  assert.deepEqual(first.samples.elevation, canonical.elevation);
  assert.deepEqual(first.samples.surfaces, canonical.surfaces);
  assert.equal(cache.putCount, 1);

  const second = await prepareLegacyTownTerrainSamples(cache);
  assert.equal(second.cacheHit, true);
  assert.deepEqual(second.samples.elevation, canonical.elevation);
  assert.deepEqual(second.samples.surfaces, canonical.surfaces);
  assert.equal(cache.putCount, 1, 'cache hit avoids regenerating and rewriting the grid');

  // A structurally invalid payload is treated as a miss and replaced by the
  // exact builder result; dimensions are never guessed or padded.
  const key = [...cache.rows.keys()][0]!;
  cache.rows.set(key, new Uint8Array([1, 2, 3]));
  const recovered = await prepareLegacyTownTerrainSamples(cache);
  assert.equal(recovered.cacheHit, false);
  assert.deepEqual(recovered.samples.elevation, canonical.elevation);
  assert.equal(cache.putCount, 2);
});
