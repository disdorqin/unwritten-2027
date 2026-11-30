import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, ShaderMaterial } from 'three';
import { createGoalBCloudSeaSky, goalBCloudSeaSpec } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-sky.ts';

test('Goal-B cloud sea builds three bounded strata inside the frozen altitude band', () => {
  const sky = createGoalBCloudSeaSky({ center: { east: 128, north: -64 }, cellsPerSide: 24, seed: 77 });
  try {
    assert.equal(sky.group.name, 'goal-b-cloudsea-sky');
    assert.deepEqual(sky.layers.map(layer => layer.id), ['sea', 'surge', 'cloud-feet']);
    assert.equal(sky.layers.length, 3);
    assert.equal(sky.layerPointCount, 24 * 24);
    assert.equal(sky.pointCount, 3 * 24 * 24);
    assert.ok(sky.pointCount <= goalBCloudSeaSpec.maxPointsPerLayer * 3);
    assert.ok(sky.group.children.every(child => child.type === 'Points'));
    for (const layer of sky.layers) {
      assert.equal(layer.points.userData.visualOnly, true);
      assert.equal(layer.points.userData.collision, false);
      assert.equal(layer.points.userData.support, false);
      assert.equal(layer.points.frustumCulled, false);
      assert.equal(layer.points.geometry.getAttribute('position').count, layer.count);
      assert.equal(layer.points.geometry.getAttribute('aSize').count, layer.count);
      assert.equal(layer.points.geometry.getAttribute('aOpacity').count, layer.count);
      const positions = layer.points.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        assert.ok(positions.getY(i) >= 380 && positions.getY(i) <= 560,
          'each cloud particle stays within the frozen visual altitude band');
      }
    }
    const firstEast = sky.layers[0]!.points.geometry.getAttribute('position').getX(0);
    assert.ok(firstEast >= -592 && firstEast <= 848, 'center origin is applied in world east coordinates');
  } finally {
    sky.dispose();
  }
});

test('cloud drift and day/night/golden-hour palette transition are smooth and deterministic', () => {
  const first = createGoalBCloudSeaSky({ cellsPerSide: 8, seed: 101 });
  const second = createGoalBCloudSeaSky({ cellsPerSide: 8, seed: 101 });
  try {
    const firstPositions = first.layers[0]!.points.geometry.getAttribute('position').array;
    const secondPositions = second.layers[0]!.points.geometry.getAttribute('position').array;
    assert.deepEqual(firstPositions, secondPositions, 'same seed reproduces the same cloud placements');
    const material = first.layers[0]!.points.material as unknown as ShaderMaterial;
    const initial = (material.uniforms.uTint.value as Color).getHex();
    first.update(0, { daylight: 0, goldenHour: 0 });
    assert.equal((material.uniforms.uTint.value as Color).getHex(), initial, 'zero elapsed time does not snap the palette');
    first.update(5_000, { daylight: 0, goldenHour: 0 });
    const night = (material.uniforms.uTint.value as Color).getHex();
    assert.notEqual(night, initial, 'night transition moves toward the cool palette');
    first.update(10_000, { daylight: 0.5, goldenHour: 1 });
    const dusk = (material.uniforms.uTint.value as Color).getHex();
    assert.notEqual(dusk, night, 'golden-hour blend changes cloud tint without rebuilding geometry');
    assert.ok((material.uniforms.uTime.value as number) > 0, 'shader animation advances from the supplied clock');
  } finally {
    first.dispose();
    second.dispose();
  }
});

test('visual clouds never expose terrain support, walkability, or raycastable landing faces', () => {
  const sky = createGoalBCloudSeaSky({ cellsPerSide: 6 });
  try {
    assert.equal(sky.supportAt(0, 0), undefined);
    assert.equal(sky.supportAt(450, -620), undefined);
    assert.equal(sky.isWalkable(0, 0), false);
    assert.equal(sky.isWalkable(450, -620), false);
    const hits: unknown[] = [];
    sky.layers[0]!.points.raycast({} as never, hits as never);
    assert.equal(hits.length, 0);
  } finally {
    sky.dispose();
  }
});

test('cloud sea validates configuration and releases geometries/materials exactly once', () => {
  assert.throws(() => createGoalBCloudSeaSky({ cellsPerSide: 33 }), /4 through 32/);
  assert.throws(() => createGoalBCloudSeaSky({ altitudes: { sea: 392, surge: 560, 'cloud-feet': 548 } }), /vertically ordered/);
  assert.throws(() => createGoalBCloudSeaSky({ altitudes: { sea: 379, surge: 476, 'cloud-feet': 548 } }), /380–560/);
  const sky = createGoalBCloudSeaSky({ cellsPerSide: 5 });
  const geometry = sky.layers[0]!.points.geometry;
  const material = sky.layers[0]!.points.material as unknown as ShaderMaterial;
  let geometryDisposed = false;
  let materialDisposed = false;
  geometry.addEventListener('dispose', () => { geometryDisposed = true; });
  material.addEventListener('dispose', () => { materialDisposed = true; });
  sky.dispose();
  sky.dispose();
  assert.equal(sky.group.children.length, 0);
  assert.equal(geometryDisposed, true);
  assert.equal(materialDisposed, true);
  assert.throws(() => sky.update(1, { daylight: 1 }), /disposed/);
});
