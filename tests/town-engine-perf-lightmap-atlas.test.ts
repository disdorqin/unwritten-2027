import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIGHTMAP_SCHEMA,
  encodeLightmapSidecar,
  lightmapAtlasFill,
  lightmapUvBounds,
  packLightmapAtlas,
  planarLightmapFrame,
  planarLightmapUv,
  validateLightmapSidecar,
  type LightmapSidecar,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/lightmap-atlas.ts';

test('shelf packing is deterministic and keeps wide surfaces together', () => {
  const a = packLightmapAtlas(
    [
      {id: 'wall', width: 96, height: 96},
      {id: 'floor', width: 96, height: 48},
      {id: 'ceiling', width: 96, height: 48},
    ],
    256,
  );
  const b = packLightmapAtlas(
    [
      {id: 'ceiling', width: 96, height: 48},
      {id: 'wall', width: 96, height: 96},
      {id: 'floor', width: 96, height: 48},
    ],
    256,
  );
  assert.deepEqual(a.placements, b.placements);
  assert.equal(a.placements.length, 3);
  assert.deepEqual(a.placements.map((placement) => placement.id), ['wall', 'ceiling', 'floor']);
  // Tallest surface is placed first at the atlas padding origin.
  assert.deepEqual(a.placements[0], {id: 'wall', x: 2, y: 2, width: 96, height: 96, axis: 'y', flipped: false});
});

test('rectangles never overlap and are separated by the padding', () => {
  const plan = packLightmapAtlas(
    [
      {id: 'a', width: 32, height: 32},
      {id: 'b', width: 32, height: 32},
      {id: 'c', width: 32, height: 32},
    ],
    128,
    4,
  );
  assert.equal(plan.placements.length, 3);
  const seen: {x: number; y: number; w: number; h: number; id: string}[] = [];
  for (const placement of plan.placements) {
    const rect = {x: placement.x, y: placement.y, w: placement.width, h: placement.height, id: placement.id};
    for (const other of seen) {
      const overlaps =
        rect.x < other.x + other.w && other.x < rect.x + rect.w && rect.y < other.y + other.h && other.y < rect.y + rect.h;
      assert.equal(overlaps, false, `${rect.id} overlaps ${other.id}`);
      const separated =
        rect.x >= other.x + other.w + 4 ||
        other.x >= rect.x + rect.w + 4 ||
        rect.y >= other.y + other.h + 4 ||
        other.y >= rect.y + rect.h + 4;
      assert.equal(separated, true, `${rect.id} is closer than the padding to ${other.id}`);
    }
    seen.push(rect);
  }
  assert.equal(plan.placements[0].x, 4);
  assert.equal(plan.placements[0].y, 4);
});

test('oversized surfaces are reported instead of silently dropped', () => {
  const plan = packLightmapAtlas(
    [
      {id: 'huge', width: 300, height: 40},
      {id: 'ok', width: 40, height: 40},
    ],
    128,
  );
  assert.deepEqual(plan.overflow, ['huge']);
  assert.deepEqual(plan.placements.map((placement) => placement.id), ['ok']);
});

test('UV bounds map a placement into three texture space', () => {
  const bounds = lightmapUvBounds({id: 'r', x: 16, y: 32, width: 64, height: 64, axis: 'y', flipped: false}, 256);
  assert.deepEqual(bounds, {u0: 0.0625, v0: 0.125, u1: 0.3125, v1: 0.375});
  assert.equal(lightmapAtlasFill(packLightmapAtlas([{id: 'r', width: 128, height: 128}], 256)), 0.25);
});

test('planar frames keep text readable from the lit side', () => {
  assert.deepEqual(planarLightmapFrame([1, 0, 0]), {axis: 'x', right: [0, 0, -1], up: [0, 1, 0], flipped: false});
  assert.deepEqual(planarLightmapFrame([-1, 0, 0]), {axis: 'x', right: [0, 0, 1], up: [0, 1, 0], flipped: true});
  assert.deepEqual(planarLightmapFrame([0, 1, 0]), {axis: 'y', right: [1, 0, 0], up: [0, 0, -1], flipped: false});
  assert.deepEqual(planarLightmapFrame([0, -1, 0]), {axis: 'y', right: [1, 0, 0], up: [0, 0, 1], flipped: false});
  assert.deepEqual(planarLightmapFrame([0, 0, 1]), {axis: 'z', right: [1, 0, 0], up: [0, 1, 0], flipped: false});
  assert.deepEqual(planarLightmapFrame([0, 0, -1]), {axis: 'z', right: [-1, 0, 0], up: [0, 1, 0], flipped: true});
});

test('world points project into rect-local UV', () => {
  const frame = planarLightmapFrame([0, 1, 0]);
  const uv = planarLightmapUv([3, 0, -4], [0, 0, 0], frame, 10, 10);
  assert.deepEqual(uv, [0.3, 0.4]);
});

test('sidecar revision and validation are deterministic', () => {
  const base = {
    atlasSize: 256,
    padding: 2,
    texelsPerMetre: 24,
    rooms: ['tavern', 'hall'],
    placements: [
      {id: 'floor', room: 'tavern', revision: 'r1', x: 2, y: 2, width: 96, height: 48, axis: 'y' as const, flipped: false},
      {id: 'wall', room: 'tavern', revision: 'r1', x: 2, y: 52, width: 96, height: 96, axis: 'z' as const, flipped: true},
    ],
    generatedAt: '2026-11-29T00:00:00.000Z',
  };
  const first = encodeLightmapSidecar(base);
  const second = encodeLightmapSidecar({...base, rooms: ['hall', 'tavern']});
  assert.equal(first.schema, LIGHTMAP_SCHEMA);
  assert.equal(first.revision, second.revision);
  assert.deepEqual(validateLightmapSidecar(first), []);
  assert.deepEqual(validateLightmapSidecar({...first, schema: 'other'}), [`schema must be ${LIGHTMAP_SCHEMA}`]);
  const outOfBounds = {
    ...first,
    placements: [{...first.placements[0], x: 250}],
  } as LightmapSidecar;
  assert.deepEqual(validateLightmapSidecar(outOfBounds), ['floor leaves the 256px atlas']);
});
