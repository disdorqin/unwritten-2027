import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh } from 'three';
import { createGoalBCloudSeaStarport, goalBStarportSpec } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-starport.ts';

const ground = (east: number, north: number) => 502 + east * .025 + north * .012;
const frozenTestCenter = { east: 320, north: 670 };

test('64×64 m starport samples only canonical terrain and exposes a supported 40×4 m runway', () => {
  const observed: Array<[number, number]> = [];
  const apron = createGoalBCloudSeaStarport({
    center: frozenTestCenter,
    supportAt: (east, north) => { observed.push([east, north]); return ground(east, north); },
  });
  try {
    assert.equal(apron.group.name, 'goal-b-cloudsea-starport-apron');
    assert.equal(apron.runway.length, 40);
    assert.equal(apron.runway.width, 4);
    assert.equal(apron.runway.start.east, 330, 'runway begins adjacent to the existing 331/662 start');
    assert.equal(apron.runway.start.north, 662);
    assert.equal(apron.runway.end.east, 290, '40 m runway preserves the old westward axis toward 288.5/662');
    assert.equal(apron.runway.end.north, 662);
    assert.ok(observed.length > 4_200, 'the complete footprint was sampled before authoring the candidate');
    assert.ok(apron.group.getObjectByName('goal-b-starport-sampled-ground'));
    assert.ok(apron.group.getObjectByName('goal-b-starport-runway-40x4'));
    const runwayMesh = apron.group.getObjectByName('goal-b-starport-runway-40x4') as Mesh | undefined;
    assert.equal(runwayMesh?.geometry.getAttribute('position').count, 82, 'runway ribbon samples both edges each metre');
    assert.equal(apron.supportAt(frozenTestCenter.east, frozenTestCenter.north),
      ground(frozenTestCenter.east, frozenTestCenter.north), 'runtime support delegates to the canonical sampler');
    assert.equal(apron.supportAt(frozenTestCenter.east + 32.01, frozenTestCenter.north), undefined,
      'support ends exactly at the 64 m apron boundary');
    assert.equal(apron.isWalkable(frozenTestCenter.east, frozenTestCenter.north), true);
    assert.equal(apron.isWalkable(frozenTestCenter.east + 32, frozenTestCenter.north), false,
      'capsule radius cannot cross the apron boundary');
    assert.ok(apron.maxTerrainSlopeDegrees < 6);
  } finally {
    apron.dispose();
    apron.dispose();
  }
  assert.equal(apron.supportAt(frozenTestCenter.east, frozenTestCenter.north), undefined, 'disposed apron exposes no stale support');
});

test('GB03 apron contains the requested stations, assembly slots, and visual-only return point', () => {
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: ground });
  try {
    const names = new Set<string>();
    apron.group.traverse(object => names.add(object.name));
    for (const id of ['wind-sock', 'rest-point', 'wing-rack', 'assembly', 'viewing', 'return']) {
      assert.ok(apron.markers.some(marker => marker.id === id), `missing marker ${id}`);
      assert.ok(names.has(`goal-b-starport-marker-${id}`), `missing visible marker ${id}`);
    }
    for (const part of ['snow-wing', 'booster', 'navigation-core']) {
      assert.ok(names.has(`goal-b-starport-assembly-slot-${part}`), `missing assembly slot ${part}`);
    }
    assert.ok(names.has('goal-b-starport-return-marker-visual-only'), 'return remains a visual marker, not a teleport');
    assert.equal(apron.parts.length, 3);
  } finally {
    apron.dispose();
  }
});

test('missing canonical support or excessive sampled grade fails closed', () => {
  assert.throws(() => createGoalBCloudSeaStarport({ supportAt: ground } as never), /frozen Goal-B starport center/);
  assert.throws(() => createGoalBCloudSeaStarport({
    center: frozenTestCenter,
    supportAt: (east, north) => east <= 30 ? ground(east, north) : undefined,
  }), /Canonical terrain support missing/);
  assert.throws(() => createGoalBCloudSeaStarport({
    center: frozenTestCenter,
    supportAt: (east, north) => 500 + east * .3,
  }), /grade exceeds/);
  assert.throws(() => createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: ground, maxSlopeDegrees: 0 }), /maxSlopeDegrees/);
  assert.equal(goalBStarportSpec.width, 64);
  assert.equal(goalBStarportSpec.depth, 64);
});

test('runway and safety markers fit within the sampled footprint and release owned resources', () => {
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: ground });
  try {
    for (const marker of apron.markers) {
      assert.ok(Math.abs(marker.east - apron.center.east) < 32);
      assert.ok(Math.abs(marker.north - apron.center.north) < 32);
      assert.notEqual(apron.supportAt(marker.east, marker.north), undefined);
    }
    const groundMesh = apron.group.getObjectByName('goal-b-starport-sampled-ground') as Mesh | undefined;
    assert.ok(groundMesh);
    let geometryDisposed = false;
    groundMesh!.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    apron.dispose();
    assert.equal(geometryDisposed, true);
    assert.equal(apron.group.children.length, 0);
  } finally {
    apron.dispose();
  }
});
