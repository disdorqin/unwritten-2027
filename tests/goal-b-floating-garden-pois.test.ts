import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGoalBFloatingGardenPois, goalBFloatingGardenPoiAnchors } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-pois';

// Explicit unit fixture: flat canonical ground plus the already-separated
// 72 m floating-isle top support. It is not a production terrain claim.
const fixture = () => ({
  supportAt: (_east: number, _north: number) => 12,
  blocked: (_east: number, _north: number, _feet: number, _radius: number, _height: number) => false,
  islandSupportAt: (_east: number, _north: number, feet: number) => Math.abs(feet - 72) <= .55 ? 72 : undefined,
  islandBlocked: (_east: number, _north: number, _feet: number, _radius: number, _height: number) => false,
});

test('floating garden POIs use the frozen local anchors and inject terrain/island support independently', () => {
  const samples: Array<[number, number]> = [];
  const input = fixture();
  const pois = buildGoalBFloatingGardenPois({ ...input, supportAt: (e, n) => { samples.push([e, n]); return input.supportAt(e, n); } });
  assert.deepEqual(goalBFloatingGardenPoiAnchors, {
    entry: { east: 64, north: 64 }, return: { east: 80, north: 64 },
    floatingIsle: { east: 250, north: 280 }, glideRing: { east: 380, north: 360 },
  });
  assert.equal(pois.anchors.entry.height, 12);
  assert.equal(pois.anchors.return.height, 12);
  assert.equal(pois.anchors.glideRing.height, 12);
  assert.equal(pois.anchors.floatingIsle.height, 72);
  assert.ok(samples.some(([e, n]) => e === 380 && n === 360), 'ground POI uses the injected real sampler');
  assert.equal(pois.supportAt(380, 360, 12), 12, 'visual POIs do not invent their own support');
  assert.equal(pois.blocked(80, 64, 12), false, 'return passage center stays open');
  assert.equal(pois.blocked(78.45, 64, 12), true, 'return frame post is solid');
  assert.ok(pois.group.getObjectByName('glide-ring-visual-only'));
  pois.dispose();
  assert.equal(pois.supportAt(380, 360, 12), undefined);
});

test('missing canonical support, blocked approaches, or missing floating-isle support fail closed', () => {
  const base = fixture();
  assert.throws(() => buildGoalBFloatingGardenPois({ ...base, supportAt: () => undefined }), /Canonical terrain support missing/);
  assert.throws(() => buildGoalBFloatingGardenPois({ ...base, blocked: (e) => e > 379 && e < 381 }), /anchor blocked/);
  assert.throws(() => buildGoalBFloatingGardenPois({ ...base, islandSupportAt: () => undefined }), /independent island-top support/);
  assert.throws(() => buildGoalBFloatingGardenPois({ ...base, islandBlocked: () => true }), /independent island-top support/);
});

test('entry and return remain separate clear ground anchors and the glide landing has an uncluttered apron', () => {
  const calls: Array<{ east: number; north: number; feet: number }> = [];
  const base = fixture();
  const pois = buildGoalBFloatingGardenPois({ ...base, blocked: (east, north, feet) => {
    calls.push({ east, north, feet }); return false;
  } });
  assert.equal(Math.hypot(pois.anchors.entry.east - pois.anchors.return.east,
    pois.anchors.entry.north - pois.anchors.return.north), 16);
  assert.ok(calls.some(call => Math.abs(call.east - 380) > 3.4 && Math.abs(call.north - 360) < 1),
    'ring landing apron checks surrounding canonical support');
  assert.ok(calls.every(call => call.feet === 12));
  pois.dispose();
});
