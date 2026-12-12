import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { originalFrontForestPlacements as forest } from '../../src/client/engine/world/original-front-forest-placements';
import {
  LEGACY_FRONT_RIDGE_SOURCE as r1, LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as r2,
  prepareLegacyFrontRidgeSupport, prepareLegacyFrontRidgeConnectorSupport,
} from '../../src/client/engine/physics/legacy-front-ridge';
import { northRidgeCableAnchors, northRidgeNorthWall } from '../../tools/voxel-tavern/town-blockout/north-ridge-350-terrain';
import { ridgeForestRouteClearance } from '../../tools/voxel-tavern/town-blockout/town-d-r30-forest';

test('all 121 retained placements keep production order, exact transforms and both pinned terrain heights', async () => {
  const bytes = (uri: string) => Uint8Array.from(readFileSync('public' + uri)).buffer;
  const source = await prepareLegacyFrontRidgeSupport(bytes(r1.supportUri), r1.visualSha256);
  const target = await prepareLegacyFrontRidgeConnectorSupport(bytes(r2.supportUri), r2.reviewSha256);
  assert.equal(forest.length, 121);
  assert.equal(createHash('sha256').update(JSON.stringify(forest)).digest('hex'),
    'db48527bcc1db547247e5541f448e8653c45331a926474b61fb01af579d7161c');
  const tiles = new Set<string>();
  for (const { east, north, height } of forest) {
    assert.equal(source.sample(east, north)?.heightH, height);
    assert.equal(target.sample(east, north)?.heightH, height);
    tiles.add(Math.floor(east / 64) + ',' + Math.floor(north / 64));
  }
  assert.equal(tiles.size, 29);
});

test('full envelopes clear the three frozen routes, both cable spans, station pads, wall and cloud apron', () => {
  const { roads } = JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json', 'utf8'));
  assert.equal(roads.length, 3);
  const clear = ridgeForestRouteClearance(roads.map((r: { points: { east: number; north: number }[] }) => r.points));
  const pads = [[526, 329, 19, 16], [440, 520, 20, 17], [336, 640, 36, 34]];
  const wall = northRidgeNorthWall;
  for (const { east: e, north: n, radius: r } of forest) {
    assert(clear(e, n, r));
    assert(e - r >= 2 && e + r <= 638 && n - r >= 272 && n + r <= 798);
    assert(e + r <= wall.west || e - r >= wall.east || n + r <= wall.south || n - r >= wall.north);
    assert(e + r < 284 || e - r > 355 || n + r < 628 || n - r > 670);
    for (const [x, z, w, d] of pads) assert(Math.abs(e - x) >= w + r || Math.abs(n - z) >= d + r);
    for (let i = 1; i < northRidgeCableAnchors.length; i++) {
      const [x, z] = northRidgeCableAnchors[i - 1], [u, v] = northRidgeCableAnchors[i];
      const dx = u - x, dz = v - z;
      const along = ((e - x) * dx + (n - z) * dz) / (dx * dx + dz * dz);
      const t = Math.max(0, Math.min(1, along));
      assert(Math.hypot(e - x - t * dx, n - z - t * dz) >= 10 + r);
    }
  }
});
