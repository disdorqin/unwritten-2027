import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getGoalBExpeditionManifest, goalBAnchorSamplingPoint, goalBExpeditionManifests,
  validateGoalBExpeditionManifest } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest';

test('the fixed Goal-B directory defines six independent 512 m rooms without enabling new wire authority', () => {
  assert.deepEqual(goalBExpeditionManifests.map(manifest => manifest.domainId), [
    'alien-red-landing', 'alien-red-quarry', 'alien-garden-dome', 'alien-garden-isles',
    'alien-signal-relay', 'alien-signal-observatory',
  ]);
  assert.equal(new Set(goalBExpeditionManifests.map(manifest => manifest.domainId)).size, 6);
  for (const manifest of goalBExpeditionManifests) {
    assert.deepEqual(validateGoalBExpeditionManifest(manifest), []);
    assert.deepEqual(manifest.bounds, { width: 512, depth: 512, maxHeight: 512 });
    assert.equal(manifest.status, 'candidate-unverified');
    assert.equal(manifest.wireEnabled, false);
    assert.equal(manifest.pois.length, 2);
  }
});

test('entry and return anchors remain at frozen coordinates and use sampled support for height', () => {
  for (const manifest of goalBExpeditionManifests) {
    assert.deepEqual([manifest.entry.east, manifest.entry.north], [64, 64]);
    assert.deepEqual([manifest.return.east, manifest.return.north], [80, 64]);
    assert.equal(manifest.entry.heightSource, 'canonical-support');
    assert.equal(manifest.return.heightSource, 'canonical-support');
  }
  const quarry = getGoalBExpeditionManifest('alien-red-quarry')!;
  assert.deepEqual(goalBAnchorSamplingPoint(quarry, quarry.entry), {
    east: 1088, north: 1088, yaw: Math.PI / 4, heightSource: 'canonical-support',
  });
});

test('only the two floating-garden domains are B-owned and all fixed POIs fit their local bounds', () => {
  assert.deepEqual(goalBExpeditionManifests.filter(manifest => manifest.owner === 'B').map(item => item.domainId), [
    'alien-garden-dome', 'alien-garden-isles',
  ]);
  for (const manifest of goalBExpeditionManifests) {
    for (const poi of manifest.pois) {
      assert.ok(poi.anchor.east >= 0 && poi.anchor.east <= 512, `${manifest.domainId}/${poi.id} east`);
      assert.ok(poi.anchor.north >= 0 && poi.anchor.north <= 512, `${manifest.domainId}/${poi.id} north`);
    }
  }
});

test('directory lookup cannot synthesize an unregistered room', () => {
  assert.equal(getGoalBExpeditionManifest('alien-garden-isles')?.planetId, 'alien-garden');
  assert.equal(getGoalBExpeditionManifest('alien-unlisted'), undefined);
});
