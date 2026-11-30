import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTerrainChunk, createTerrainSampler, PLANET_SPECS } from '../tools/voxel-tavern/town-blockout/alien-world/core/index';
import { createTerrainRenderMesh } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/chunk-mesh';

test('terrain render mesh uses fixed positions/indices for collision and disposes its owned buffers', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['red-gravel']);
  const chunk = buildTerrainChunk(sampler, { x: 0, z: 0 });
  const render = createTerrainRenderMesh(chunk);
  const position = render.geometry.getAttribute('position');
  const color = render.geometry.getAttribute('color');
  const uv = render.geometry.getAttribute('uv');
  const normal = render.geometry.getAttribute('normal');
  const index = render.geometry.getIndex();
  assert.ok(index);
  assert.equal(position.count, 33 * 33);
  assert.equal(color.count, position.count);
  assert.equal(uv.count, position.count);
  assert.ok(normal.getY(8) > 0, 'terrain mesh winding produces upward-facing normals');
  assert.equal(index.count, chunk.indices.length);
  assert.equal(render.collision.positions, position.array);
  assert.equal(render.collision.indices, index.array);
  assert.equal(render.collision.coverageRequired, true);
  assert.ok(render.geometry.boundingBox);
  for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0, `upward normal ${i}`);
  for (let i = 0; i < color.array.length; i++) assert.ok(Number.isFinite(color.array[i]));
  for (let i = 0; i < position.array.length; i++) assert.ok(Number.isFinite(position.array[i]));
  const renderFirstHeight = position.array[1];
  chunk.dispose();
  assert.equal(position.array[1], renderFirstHeight, 'render resource is not aliased to the sampler chunk lifecycle');
  assert.equal(chunk.positions[1], 0);
  render.dispose();
  render.dispose();
  assert.deepEqual(Array.from(position.array.slice(0, 3)), [0, 0, 0]);
});

test('terrain render normals remain bit-identical across shared chunk edges', () => {
  const sampler = createTerrainSampler(PLANET_SPECS['silent-signal']);
  const west = buildTerrainChunk(sampler, { x: 0, z: 1 });
  const east = buildTerrainChunk(sampler, { x: 1, z: 1 });
  const westMesh = createTerrainRenderMesh(west, sampler);
  const eastMesh = createTerrainRenderMesh(east, sampler);
  try {
    const westPosition = westMesh.geometry.getAttribute('position');
    const eastPosition = eastMesh.geometry.getAttribute('position');
    const westNormal = westMesh.geometry.getAttribute('normal');
    const eastNormal = eastMesh.geometry.getAttribute('normal');
    const westColor = westMesh.geometry.getAttribute('color');
    const eastColor = eastMesh.geometry.getAttribute('color');
    for (let row = 0; row <= 32; row++) {
      const a = row * 33 + 32, b = row * 33;
      assert.equal(westPosition.getX(a), eastPosition.getX(b));
      assert.equal(westPosition.getY(a), eastPosition.getY(b));
      assert.equal(westPosition.getZ(a), eastPosition.getZ(b));
      assert.deepEqual(
        [westNormal.getX(a), westNormal.getY(a), westNormal.getZ(a)],
        [eastNormal.getX(b), eastNormal.getY(b), eastNormal.getZ(b)],
        `normal continuity at shared edge sample ${row}`,
      );
      assert.deepEqual(
        [westColor.getX(a), westColor.getY(a), westColor.getZ(a)],
        [eastColor.getX(b), eastColor.getY(b), eastColor.getZ(b)],
        `macro surface tint continuity at shared edge sample ${row}`,
      );
    }
  } finally {
    westMesh.dispose(); eastMesh.dispose();
    west.dispose(); east.dispose();
  }
});
