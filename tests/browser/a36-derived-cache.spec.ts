import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('A36 IndexedDB derived cache persists content-addressed results and enforces byte LRU', async ({ page }) => {
  test.setTimeout(30000);
  await page.goto('/healthz');
  const result = await page.evaluate(async () => {
    const moduleUrl = '/src/client/engine/assets/derived-data-cache.ts';
    const { DerivedDataCache } = await import(/* @vite-ignore */ moduleUrl);
    const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
    const name = `uw4-derived-test-${crypto.randomUUID()}`;
    const key = { namespace: 'terrain', key: 'chunk-1', sourceHash: 'a'.repeat(64), algorithm: 'triangle-s-v1' };
    const cache = new DerivedDataCache({ name, budgetBytes: 8 });
    assert(await cache.put(key, new Uint8Array([1, 2, 3, 4])), 'write should fit');
    cache.close();
    await new Promise(resolve => setTimeout(resolve, 30));

    const reopened = new DerivedDataCache({ name, budgetBytes: 8 });
    assert(JSON.stringify(Array.from(await reopened.get(key) ?? [])) === '[1,2,3,4]', 'entry should survive close/reopen');
    const other = { namespace: 'terrain', key: 'chunk-2', sourceHash: 'b'.repeat(64), algorithm: 'triangle-s-v1' };
    assert(await reopened.put(other, new Uint8Array([5, 6, 7, 8, 9])), 'new entry should fit after LRU eviction');
    assert(await reopened.get(key) === undefined, 'least-recently-used entry should be evicted');
    assert(JSON.stringify(Array.from(await reopened.get(other) ?? [])) === '[5,6,7,8,9]', 'new payload should remain');
    assert(await reopened.get({ ...other, algorithm: 'triangle-s-v2' }) === undefined, 'algorithm version must be in identity');
    assert(await reopened.put({ ...other, key: 'oversized' }, new Uint8Array(9)) === false, 'oversized payload must be rejected');
    const populatedStats = await reopened.stats();
    assert(populatedStats.entries === 1 && populatedStats.bytes === 5, 'stats should report actual persisted bytes');
    await reopened.clear('terrain');
    const clearedStats = await reopened.stats();
    assert(clearedStats.entries === 0 && clearedStats.bytes === 0, 'namespace clear should release all derived rows');
    reopened.close();
    return { name, populatedStats, clearedStats };
  });
  const deletion = await page.evaluate((dbName) => new Promise<string>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve('deleted');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('test database deletion blocked'));
  }), result.name);
  expect(result.populatedStats).toEqual({ entries: 1, bytes: 5, budgetBytes: 8 });
  expect(result.clearedStats).toEqual({ entries: 0, bytes: 0, budgetBytes: 8 });
  expect(deletion).toBe('deleted');
});

test('A36 production town support hydrates and reuses the canonical terrain grid from IndexedDB', async ({ page }) => {
  test.setTimeout(45000);
  await page.goto('/healthz');
  const registry = JSON.parse(await readFile(resolve('assets-source/world-v4/legacy/legacy-world.registry.json'), 'utf8'));
  const result = await page.evaluate(async (registryData) => {
    const cacheUrl = '/src/client/engine/assets/derived-data-cache.ts';
    const terrainUrl = '/src/client/engine/physics/legacy-town-terrain.ts';
    const [{ DerivedDataCache }, { legacyTownTerrainSourceRevision, prepareLegacyTownTerrainSamples }] = await Promise.all([
      import(/* @vite-ignore */ cacheUrl), import(/* @vite-ignore */ terrainUrl),
    ]);
    const sourceRevision = legacyTownTerrainSourceRevision(registryData);
    if (!sourceRevision) throw new Error('real legacy registry lacks complete canonical terrain provenance');
    const cache = new DerivedDataCache({ budgetBytes: 8 * 1024 * 1024 });
    await cache.clear('uw4.legacy-town.terrain');
    const options = { cache, sourceRevision };
    const cold = await prepareLegacyTownTerrainSamples(options);
    const warm = await prepareLegacyTownTerrainSamples(options);
    const exact = cold.samples.elevation.length === warm.samples.elevation.length
      && cold.samples.surfaces.length === warm.samples.surfaces.length
      && cold.samples.elevation.every((height: number, index: number) => height === warm.samples.elevation[index])
      && cold.samples.surfaces.every((surface: number, index: number) => surface === warm.samples.surfaces[index]);
    const stats = await cache.stats();
    await cache.clear('uw4.legacy-town.terrain');
    cache.close();
    return { coldHit: cold.cacheHit, warmHit: warm.cacheHit, exact, stats, sourceAssets: sourceRevision.split('|').length };
  }, registry);
  expect(result).toMatchObject({ coldHit: false, warmHit: true, exact: true });
  expect(result.sourceAssets).toBe(13);
  expect(result.stats.entries).toBe(1);
  expect(result.stats.bytes).toBeGreaterThan(0);
  expect(result.stats.bytes).toBeLessThanOrEqual(8 * 1024 * 1024);
});
