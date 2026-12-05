import assert from 'node:assert/strict';
import { test } from 'node:test';
import { staticCacheControl } from '../../src/server/static-cache-policy.ts';

test('A36 only immutable-hashes emitted build assets and keeps mutable world data revalidated', () => {
  assert.equal(staticCacheControl('/assets/town-B47zlknR.js'), 'public, max-age=31536000, immutable');
  assert.equal(staticCacheControl('/assets/model.glb'), 'no-cache');
  assert.equal(staticCacheControl('/world-v4/legacy-world.registry.json'), 'no-cache');
  assert.equal(staticCacheControl('/town-static-cache-manifest.json'), 'no-cache');
  assert.equal(staticCacheControl('/town.html'), 'no-store');
  assert.equal(staticCacheControl('/'), 'no-store');
});
