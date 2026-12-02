import assert from 'node:assert/strict';
import test from 'node:test';
import {
  impostorTierMemory,
  planImpostorLod,
  type ImpostorCameraSample,
  type ImpostorTreePlacement,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/impostor-lod';
import {IMPOSTOR_LOD_RULES, projectedHeightPx} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';

const HEIGHT = 9.2;
const VIEWPORT = 720;
const FOV = Math.PI / 3;
const COLUMNS = 8;

function camera(distance: number, options: {x?: number; z?: number; forwardX?: number; forwardZ?: number} = {}): ImpostorCameraSample {
  return {
    x: options.x ?? 0,
    y: 3,
    z: options.z ?? 0,
    forwardX: options.forwardX ?? 0,
    forwardY: 0,
    forwardZ: options.forwardZ ?? 1,
    fovYRadians: FOV,
    viewportHeightPx: VIEWPORT,
  };
}

function treeAt(id: string, distance: number, extra: Partial<ImpostorTreePlacement> = {}): ImpostorTreePlacement {
  return {id, prototypeId: 'pine', x: 0, y: 0, z: distance, height: HEIGHT, ...extra};
}

function distanceForPixels(px: number, height = HEIGHT): number {
  return (height * VIEWPORT) / (2 * px * Math.tan(FOV / 2));
}

test('near trees stay 3D and far trees become impostors', () => {
  const near = planImpostorLod([treeAt('near', 40)], camera(0));
  const far = planImpostorLod([treeAt('far', 400)], camera(0));
  assert.equal(near.trees[0]?.tier, 'near');
  assert.ok((near.trees[0]?.projectedPx ?? 0) > IMPOSTOR_LOD_RULES.impostorPx);
  assert.equal(far.trees[0]?.tier, 'impostor');
  assert.ok((far.trees[0]?.projectedPx ?? 0) < IMPOSTOR_LOD_RULES.impostorPx);
  assert.equal(far.stats.near, 0);
  assert.equal(far.stats.impostor, 1);
  assert.equal(far.stats.tiles, 1);
});

test('the hysteresis band keeps the previous representation on both sides', () => {
  const px = IMPOSTOR_LOD_RULES.impostorPx * 1.03;
  const tree = treeAt('t', distanceForPixels(px));
  const wasFull = planImpostorLod([tree], camera(0), new Map([['t', 'full']]));
  const wasImpostor = planImpostorLod([tree], camera(0), new Map([['t', 'impostor']]));
  assert.equal(wasFull.trees[0]?.tier, 'near');
  assert.equal(wasFull.trees[0]?.heldByHysteresis, true);
  assert.equal(wasImpostor.trees[0]?.tier, 'impostor');
  assert.equal(wasImpostor.trees[0]?.heldByHysteresis, true);
  // Well below the band both directions agree.
  const wellInside = treeAt('t', distanceForPixels(IMPOSTOR_LOD_RULES.impostorPx * 0.5));
  assert.equal(planImpostorLod([wellInside], camera(0), new Map([['t', 'full']])).trees[0]?.tier, 'impostor');
  assert.equal(planImpostorLod([wellInside], camera(0), new Map([['t', 'impostor']])).trees[0]?.tier, 'impostor');
});

test('trees behind the camera are culled before any threshold math', () => {
  const behind = treeAt('behind', -500);
  const plan = planImpostorLod([behind], camera(0));
  assert.equal(plan.trees[0]?.tier, 'culled');
  assert.equal(plan.trees[0]?.projectedPx, 0);
  assert.equal(plan.trees[0]?.tileIndex, -1);
  assert.equal(plan.stats.culled, 1);
  assert.equal(plan.byPrototype.size, 0);
  // A permissive cull cosine lets the same tree through.
  const rear = planImpostorLod([behind], {...camera(0), cullCosine: -1});
  assert.equal(rear.trees[0]?.tier, 'impostor');
});

test('scale changes the projected height and therefore the tier', () => {
  const distance = distanceForPixels(IMPOSTOR_LOD_RULES.impostorPx * 1.2);
  const full = planImpostorLod([treeAt('t', distance)], camera(0));
  const half = planImpostorLod([treeAt('t', distance, {scale: 0.5})], camera(0));
  assert.equal(full.trees[0]?.tier, 'near');
  assert.equal(half.trees[0]?.tier, 'impostor');
  assert.ok((half.trees[0]?.height ?? 0) < HEIGHT);
});

test('atlas columns follow the camera azimuth and the prototype column count', () => {
  const tree = treeAt('t', 400, {x: 0, z: 0});
  // Camera always faces the tree at the origin; azimuth = atan2(camera.x, camera.z).
  const fromSouthLookingNorth = planImpostorLod([tree], camera(0, {z: -400}), new Map(), {columnsByPrototype: {pine: COLUMNS}});
  const fromNorthLookingSouth = planImpostorLod([tree], camera(0, {z: 400, forwardZ: -1}), new Map(), {columnsByPrototype: {pine: COLUMNS}});
  const fromWestLookingEast = planImpostorLod([tree], camera(0, {x: -400, forwardX: 1, forwardZ: 0}), new Map(), {columnsByPrototype: {pine: COLUMNS}});
  const fromEastLookingWest = planImpostorLod([tree], camera(0, {x: 400, forwardX: -1, forwardZ: 0}), new Map(), {columnsByPrototype: {pine: COLUMNS}});
  assert.equal(fromSouthLookingNorth.trees[0]?.tileIndex, 4);
  assert.equal(fromNorthLookingSouth.trees[0]?.tileIndex, 0);
  assert.equal(fromWestLookingEast.trees[0]?.tileIndex, 6);
  assert.equal(fromEastLookingWest.trees[0]?.tileIndex, 2);
  // Unknown prototypes fall back to 8 columns, which still keeps the index in range.
  const fallback = planImpostorLod([{...tree, prototypeId: 'unknown'}], camera(0, {x: -400, forwardX: 1, forwardZ: 0}));
  assert.equal(fallback.trees[0]?.tileIndex, 6);
});

test('planning is deterministic and groups only impostor trees by prototype', () => {
  const trees = [
    treeAt('a', 400),
    treeAt('b', 40, {x: 20}),
    treeAt('c', 500, {prototypeId: 'flagpine', x: -10}),
    treeAt('d', 60, {x: -20}),
  ];
  const first = planImpostorLod(trees, camera(0));
  const second = planImpostorLod(trees, camera(0));
  assert.deepEqual(first.trees, second.trees);
  assert.equal(first.stats.total, 4);
  assert.equal(first.stats.near, 2);
  assert.equal(first.stats.impostor, 2);
  assert.deepEqual([...(first.byPrototype.get('pine') ?? [])].map(t => t.id), ['a']);
  assert.deepEqual([...(first.byPrototype.get('flagpine') ?? [])].map(t => t.id), ['c']);
});

test('committed memory keeps only visible trees', () => {
  const trees = [treeAt('near', 40), treeAt('far', 400), treeAt('behind', -400)];
  const plan = planImpostorLod(trees, camera(0));
  const memory = impostorTierMemory(plan);
  assert.equal(memory.get('near'), 'full');
  assert.equal(memory.get('far'), 'impostor');
  assert.equal(memory.has('behind'), false);
  assert.equal(memory.size, 2);
});
