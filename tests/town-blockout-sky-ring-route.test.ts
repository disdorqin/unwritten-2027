import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type Mesh } from 'three';
import { mountSkyCity } from '../tools/voxel-tavern/town-blockout/sky-city';
import { skyCityRingLap } from '../tools/voxel-tavern/town-blockout/goal-b-sky-ring-route';

test('the spring-road ring lap bypasses the solid observatory wing without leaving island support', t => {
  // The town-blockout package pins a nested Three.js type tree; the test only
  // needs the shared Object3D runtime shape for this root-owned scene group.
  const city = mountSkyCity(new Group() as unknown as Parameters<typeof mountSkyCity>[0]);
  t.after(() => city.dispose());
  city.show('full');
  const model = city.footModel()!;
  const route = skyCityRingLap();
  const paving = model.group.getObjectByName('spring-road-and-landing-lane')!;
  const vertices = (paving as Mesh).geometry.getAttribute('position');
  const detourPoint = [24, 0, -10] as const;
  const closestPavingVertex = Math.min(...Array.from({ length: vertices.count }, (_, index) =>
    Math.hypot(vertices.getX(index) - detourPoint[0], vertices.getY(index) - detourPoint[1], vertices.getZ(index) - detourPoint[2])));
  assert.ok(closestPavingVertex < .1, 'the bypass is present in the consumed spring-road mesh');
  let foot = { x: route[0]![0], y: 0, z: route[0]![1] };

  for (const [x, z] of route.slice(1)) {
    const start = foot;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - start.x, z - start.z) / .055));
    for (let index = 1; index <= steps; index++) {
      const east = start.x + (x - start.x) * index / steps;
      const south = start.z + (z - start.z) * index / steps;
      const next = model.step(foot, east, south);
      assert.ok(next, `ring lap blocked at ${east.toFixed(3)},${south.toFixed(3)} toward ${x},${z}`);
      foot = next;
    }
  }

  assert.ok(Math.hypot(foot.x - route[0]![0], foot.z - route[0]![1]) < .01);
  assert.equal(foot.y, 0);
  assert.equal(model.step({ x: 10.8, y: 0, z: 0 }, 10.6, -2.2), undefined,
    'the replaced direct arc remains blocked by the observatory, proving the bypass is not redundant');
});
