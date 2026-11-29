import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { createGoalBCloudSeaBody, goalBCloudSeaBodySpec } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-body.js';

function instancePositions(mesh: ReturnType<typeof createGoalBCloudSeaBody>['cascade']) {
  const positions: number[][] = [];
  for (let index = 0; index < mesh.count; index++) {
    const offset = index * 16;
    positions.push([
      mesh.instanceMatrix.array[offset + 12]!,
      mesh.instanceMatrix.array[offset + 13]!,
      mesh.instanceMatrix.array[offset + 14]!,
    ]);
  }
  return positions;
}

test('Goal-B cloud body builds three deterministic, bounded visual strata and a southern cloud fall', () => {
  const options = { center: { east: 1000, north: 2000 }, seed: 7319 };
  const first = createGoalBCloudSeaBody(options);
  const second = createGoalBCloudSeaBody(options);
  const otherSeed = createGoalBCloudSeaBody({ ...options, seed: 7320 });
  try {
    assert.equal(first.group.name, 'goal-b-cloudsea-body');
    assert.equal(first.group.userData.visualOnly, true);
    assert.equal(first.strata.length, 3);
    assert.deepEqual(first.strata.map(layer => layer.id), ['sea', 'surge', 'cloud-feet']);
    assert.equal(first.group.children.length, 4, 'three instanced strata plus one instanced southern cascade');
    assert.ok(first.strata.every(layer => layer.puffCount > 120 && layer.puffCount <= goalBCloudSeaBodySpec.maxPuffsPerLayer));
    assert.ok(first.puffCount > 500);

    for (const layer of first.strata) {
      const replica = second.strata.find(candidate => candidate.id === layer.id)!;
      assert.equal(layer.mesh.count, replica.mesh.count);
      assert.deepEqual(Array.from(layer.mesh.instanceMatrix.array), Array.from(replica.mesh.instanceMatrix.array));
      assert.ok(layer.mesh.geometry.type === 'DodecahedronGeometry');
      assert.equal(layer.mesh.userData.support, false);
      assert.equal(layer.mesh.userData.collision, false);
      assert.equal(layer.mesh.userData.raycast, false);
      assert.ok(layer.mesh.instanceColor, 'instanced per-puff tints are present');
      assert.equal(layer.mesh.material.vertexColors, false,
        'do not enable missing per-vertex colors; instanceColor supplies the tint and geometry has no color attribute');
      const heights = instancePositions(layer.mesh).map(position => position[1]!);
      assert.ok(heights.every(height => height >= goalBCloudSeaBodySpec.bandMin && height <= goalBCloudSeaBodySpec.bandMax));
    }
    assert.notDeepEqual(
      Array.from(first.strata[0]!.mesh.instanceMatrix.array),
      Array.from(otherSeed.strata[0]!.mesh.instanceMatrix.array),
      'different seed changes deterministic placement',
    );

    const cascade = instancePositions(first.cascade);
    assert.ok(cascade.length >= 70);
    assert.ok(cascade.every(([, y]) => y >= goalBCloudSeaBodySpec.bandMin && y <= 472));
    assert.ok(cascade.some(([, , z]) => z > -options.center.north + 500), 'cascade sits on the southern side of the center');
    assert.equal(first.cascade.userData.collision, false);
    assert.equal(first.cascade.userData.support, false);
    assert.equal(first.cascade.raycast({} as never, [] as never), undefined);
  } finally {
    first.dispose(); second.dispose(); otherSeed.dispose();
  }
});

test('cloud instances never supply support/collision, stay outside the gameplay query path, and dispose once', () => {
  const body = createGoalBCloudSeaBody({ center: { east: 64, north: -32 }, cellSize: 96 });
  const scene = new Scene();
  scene.add(body.group);
  const resourceDisposeCounts = new Map<object, number>();
  for (const child of body.group.children) {
    assert.equal((child as typeof body.cascade).isInstancedMesh, true);
    const mesh = child as typeof body.cascade;
    const geometry = mesh.geometry;
    const material = mesh.material;
    for (const resource of [geometry, material]) {
      if (resourceDisposeCounts.has(resource)) continue;
      resourceDisposeCounts.set(resource, 0);
      resource.addEventListener('dispose', () => resourceDisposeCounts.set(resource, resourceDisposeCounts.get(resource)! + 1));
    }
    assert.equal(mesh.raycast({} as never, [] as never), undefined);
  }

  assert.equal(body.supportAt(64, -32), undefined);
  assert.equal(body.isWalkable(64, -32), false);
  assert.equal(body.blocked({ east: 64, north: -32 }, { east: 70, north: -20 }), false);
  body.dispose();
  body.dispose();
  assert.equal(body.group.parent, null);
  assert.equal(body.group.children.length, 0);
  for (const count of resourceDisposeCounts.values()) assert.equal(count, 1);
});

test('southern cloud fall rolls deterministically without rebuilding static strata or touching support', () => {
  const body = createGoalBCloudSeaBody({ center: { east: 18, north: -42 }, seed: 913 });
  const replica = createGoalBCloudSeaBody({ center: { east: 18, north: -42 }, seed: 913 });
  try {
    const baseCascade = Array.from(body.cascade.instanceMatrix.array);
    const baseStrata = body.strata.map(layer => Array.from(layer.mesh.instanceMatrix.array));
    body.update(0);
    replica.update(0);
    assert.deepEqual(Array.from(body.cascade.instanceMatrix.array), Array.from(replica.cascade.instanceMatrix.array),
      'same seed and time produce identical animated cascade transforms');
    body.update(8.25);
    assert.notDeepEqual(Array.from(body.cascade.instanceMatrix.array), baseCascade,
      'cloud puffs drift and roll over time');
    assert.deepEqual(body.strata.map(layer => Array.from(layer.mesh.instanceMatrix.array)), baseStrata,
      'the three cloud strata remain static while only the cascade animates');
    assert.equal(body.supportAt(18, -42), undefined);
    assert.equal(body.isWalkable(18, -42), false);
    assert.equal(body.blocked({ east: 18, north: -42 }, { east: 25, north: -30 }), false);
    body.update(Number.NaN);
    assert.notDeepEqual(Array.from(body.cascade.instanceMatrix.array), baseCascade,
      'invalid time input is ignored without resetting the current animation');
  } finally {
    body.dispose(); replica.dispose();
  }
});

test('invalid cloud body bounds and seeds fail closed', () => {
  assert.throws(() => createGoalBCloudSeaBody({ center: { east: Infinity, north: 0 } }), /center/);
  assert.throws(() => createGoalBCloudSeaBody({ seed: Number.MAX_SAFE_INTEGER + 1 }), /seed/);
  assert.throws(() => createGoalBCloudSeaBody({ cellSize: 12 }), /cellSize/);
  assert.throws(() => createGoalBCloudSeaBody({ cellSize: 180 }), /cellSize/);
});
