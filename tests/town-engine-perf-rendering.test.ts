import test from 'node:test';
import assert from 'node:assert/strict';
import {planBatches} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/batch-planner';
import type {BatchCandidate} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/batch-planner';
import {cullInteriorFaces} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/face-culling';
import type {Cell} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/face-culling';
import {findOccluder, isAabbOccluded, rectCovers} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/occlusion';
import type {Aabb, OcclusionCamera} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/occlusion';

function candidate(id: string, overrides: Partial<BatchCandidate> = {}): BatchCandidate {
  return {
    id,
    chunk: 'chunk-a',
    material: 'stone',
    staticGeometry: true,
    transparent: false,
    interactive: false,
    skinned: false,
    triangles: 10,
    vertices: 20,
    bytes: 100,
    ...overrides,
  };
}

test('batching: static same-material candidates merge into one draw', () => {
  const plan = planBatches([candidate('a'), candidate('b'), candidate('c')]);
  assert.equal(plan.batches.length, 1);
  assert.deepEqual(plan.batches[0]?.members, ['a', 'b', 'c']);
  assert.equal(plan.batches[0]?.triangles, 30);
  assert.equal(plan.drawsBefore, 3);
  assert.equal(plan.drawsAfter, 1);
  assert.equal(plan.savedDraws, 2);
  assert.equal(plan.skipped.length, 0);
});

test('batching: unsafely mergeable chunks keep their original render path', () => {
  const plan = planBatches([
    candidate('interactive', {interactive: true}),
    candidate('transparent', {transparent: true}),
    candidate('skinned', {skinned: true}),
    candidate('dynamic', {staticGeometry: false}),
    candidate('safe-1'),
    candidate('safe-2'),
  ]);
  assert.deepEqual(plan.batches[0]?.members, ['safe-1', 'safe-2']);
  const reasons = new Map(plan.skipped.map((skip) => [skip.id, skip.reason]));
  assert.equal(reasons.get('interactive'), 'ineligible');
  assert.equal(reasons.get('transparent'), 'ineligible');
  assert.equal(reasons.get('skinned'), 'ineligible');
  assert.equal(reasons.get('dynamic'), 'ineligible');
  assert.equal(plan.drawsAfter, 1 + 4);
  assert.equal(plan.savedDraws, 1);
});

test('batching: a lone eligible chunk is not merged', () => {
  const plan = planBatches([candidate('only')]);
  assert.equal(plan.batches.length, 0);
  assert.deepEqual(plan.skipped, [{id: 'only', reason: 'single-member'}]);
  assert.equal(plan.drawsAfter, 1);
  assert.equal(plan.savedDraws, 0);
});

test('batching: large groups split to keep one batch cullable', () => {
  const members = ['a', 'b', 'c'].map((id) => candidate(id, {triangles: 25_000}));
  const plan = planBatches(members, {maxTrianglesPerBatch: 60_000});
  assert.equal(plan.batches.length, 2);
  assert.deepEqual(plan.batches[0]?.members, ['a', 'b']);
  assert.deepEqual(plan.batches[1]?.members, ['c']);
  assert.equal(plan.batches[1]?.key, `${plan.batches[0]?.group}#1`);
});

test('batching: member cap and determinism', () => {
  const members = ['c', 'a', 'b'].map((id) => candidate(id));
  const plan = planBatches(members, {maxMembersPerBatch: 2});
  assert.equal(plan.batches.length, 2);
  assert.deepEqual(plan.batches[0]?.members, ['a', 'b']);
  assert.deepEqual(plan.batches[1]?.members, ['c']);
  assert.deepEqual(planBatches([candidate('b'), candidate('a')]), planBatches([candidate('a'), candidate('b')]));
});

test('face culling: a lone block keeps all six faces', () => {
  const result = cullInteriorFaces([[0, 0, 0]]);
  assert.equal(result.visibleFaces, 6);
  assert.equal(result.hiddenFaces, 0);
  assert.equal(result.truncated, false);
});

test('face culling: two touching blocks hide the shared face', () => {
  const result = cullInteriorFaces([[0, 0, 0], [1, 0, 0]]);
  assert.equal(result.visibleFaces, 10);
  assert.equal(result.hiddenFaces, 2);
});

test('face culling: a 2x2 slab hides its four internal seams', () => {
  const slab: Cell[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]];
  const result = cullInteriorFaces(slab);
  assert.equal(result.visibleFaces, 16);
  assert.equal(result.hiddenFaces, 8);
});

test('face culling: result stays bounded and reports truncation', () => {
  const result = cullInteriorFaces([[0, 0, 0]], {maxFaces: 2});
  assert.equal(result.visibleFaces, 2);
  assert.equal(result.truncated, true);
});

const camera: OcclusionCamera = {position: [0, 0, 0], forward: [0, 0, -1], fovYRadians: Math.PI / 2, aspect: 1, near: 0.1};
const wall: Aabb = {center: [0, 0, -10], half: [10, 10, 0.5]};
const target: Aabb = {center: [0, 0, -30], half: [1, 1, 1]};

test('occlusion: a nearer wall that covers the whole box culls it', () => {
  assert.equal(isAabbOccluded(target, [wall], camera), true);
  assert.equal(findOccluder(target, [wall], camera), wall);
});

test('occlusion: a wall that does not cover the silhouette fails open', () => {
  const beside: Aabb = {center: [40, 0, -30], half: [1, 1, 1]};
  assert.equal(isAabbOccluded(beside, [wall], camera), false);
  const shortWall: Aabb = {center: [0, 0, -10], half: [10, 2, 0.5]};
  assert.equal(isAabbOccluded({center: [0, 0, -30], half: [1, 8, 1]}, [shortWall], camera), false);
});

test('occlusion: a target in front of the wall is never culled', () => {
  const near: Aabb = {center: [0, 0, -5], half: [1, 1, 1]};
  assert.equal(isAabbOccluded(near, [wall], camera), false);
});

test('occlusion: boxes behind the camera or with a degenerate camera fail open', () => {
  const behind: Aabb = {center: [0, 0, 5], half: [1, 1, 1]};
  assert.equal(isAabbOccluded(behind, [wall], camera), false);
  assert.equal(isAabbOccluded(target, [wall], {...camera, fovYRadians: 0}), false);
  assert.equal(isAabbOccluded(target, [wall], {...camera, forward: [0, 0, 0]}), false);
});

test('occlusion: margin maths is monotonic', () => {
  const outer = {minX: 0, minY: 0, maxX: 1, maxY: 1};
  const inner = {minX: 0.1, minY: 0.1, maxX: 0.9, maxY: 0.9};
  assert.equal(rectCovers(outer, inner, 0), true);
  assert.equal(rectCovers(outer, inner, 0.2), false);
  assert.equal(rectCovers(outer, {minX: -0.1, minY: 0, maxX: 0.9, maxY: 0.9}, 0), false);
});
