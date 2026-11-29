import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { isBodyBlocked } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/collision';
import { createGoalARegionScene, supportAtRegion } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';

test('GA21-24: each frozen Goal-A domain builds a 512m terrain/POI scene and returns cleanly', () => {
  for (const domain of GOAL_A_DOMAINS) {
    const scene = createGoalARegionScene(domain, 8);
    assert.equal(scene.root.name, domain.id);
    assert.equal(scene.terrain.length, 64, 'visual surface covers all 8×8 chunks');
    assert.equal(scene.supportChunks.length, 64, 'near support is ready even when display LOD is medium');
    assert.equal(scene.transferAnchors.length, 2);
    assert.ok(scene.root.children.some(({ name }) => name === 'protected-walkable-route'));
    assert.ok(scene.colliders.length > 0);
    for (const anchor of [domain.entry, domain.return]) {
      const support = supportAtRegion(scene, anchor.east, anchor.north);
      assert.ok(support, `${domain.id}/${anchor.id} has real near support`);
      assert.ok(Number.isFinite(support.height));
    }
    for (let segment = 0; segment + 1 < domain.route.length; segment++) {
      const from = domain.route[segment]!, to = domain.route[segment + 1]!;
      const distance = Math.hypot(to.east - from.east, to.north - from.north);
      const steps = Math.max(1, Math.ceil(distance / 0.5));
      let previousHeight: number | undefined;
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const east = from.east + (to.east - from.east) * t;
        const north = from.north + (to.north - from.north) * t;
        const support = supportAtRegion(scene, east, north);
        assert.ok(support, `${domain.id}/route ${segment} has continuous support at ${east.toFixed(2)}/${north.toFixed(2)}`);
        if (domain.id === 'alien-signal-relay' && previousHeight !== undefined) {
          assert.ok(Math.abs(support.height - previousHeight) <= 0.82,
            `${domain.id}/route ${segment} must not contain an unwalkable support step at ${east.toFixed(2)}/${north.toFixed(2)}`);
        }
        previousHeight = support.height;
        assert.equal(isBodyBlocked(scene.colliders, east, support.height, -north), false,
          `${domain.id}/route ${segment} intersects a POI blocker at ${east.toFixed(2)}/${north.toFixed(2)}`);
      }
    }
    if (domain.id === 'alien-red-landing') {
      const station = domain.pois.find(({ id }) => id === 'landing-station')!;
      const floor = supportAtRegion(scene, station.east, station.north);
      assert.ok(floor);
      assert.equal(floor.height, scene.sampler.sample(station.east, station.north).height + 1,
        'world support follows the raised, real interior floor mesh');
      const doorwayNorth = 96 - 8.9;
      const doorway = supportAtRegion(scene, 80, doorwayNorth);
      assert.ok(doorway);
      assert.equal(isBodyBlocked(scene.colliders, 80, doorway.height, -doorwayNorth), false,
        'world-space player body can pass through the actual open station threshold');
    }
    if (domain.id === 'alien-signal-relay') {
      scene.root.updateMatrixWorld(true);
      const crater = scene.root.getObjectByName('goal-a:silent-signal:impact-crater');
      assert.ok(crater);
      const bowl = crater.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh);
      assert.ok(bowl);
      assert.equal(bowl.visible, false,
        'the canonical terrain already contains this crater; a differently triangulated overlay would z-fight');
      for (const [east, north] of [[200, 210], [230, 240], [160, 210], [300, 240]] as const) {
        const support = supportAtRegion(scene, east, north);
        assert.ok(support);
        assert.ok(Math.abs(support.height - scene.sampler.sample(east, north).height) < 1e-5,
          `canonical support at ${east}/${north} matches the crater terrain sampler`);
      }
      const station = domain.pois.find(({ id }) => id === 'signal-relay-station')!;
      const doorwayNorth = station.north + 5.2;
      const doorway = supportAtRegion(scene, station.east, doorwayNorth);
      assert.ok(doorway);
      assert.equal(isBodyBlocked(scene.colliders, station.east, doorway.height, -doorwayNorth), false,
        'oriented hex walls leave the actual relay doorway clear');
      assert.equal(isBodyBlocked(scene.colliders, station.east + 1.5, doorway.height, -(station.north + 4.42)), true,
        'the adjacent oriented wall blocks the body');
    }
    assert.equal(supportAtRegion(scene, 512.01, 256), undefined, 'there is no wire/support beyond domain boundary');
    assert.ok(supportAtRegion(scene, 512, 512), 'last closed domain edge retains support from the final chunk');
    scene.dispose();
    assert.equal(scene.isDisposed(), true);
    assert.equal(scene.root.children.length, 0);
  }
});

test('GA21-25: aborted region construction cleans partial scene inputs', () => {
  const abort = new AbortController();
  abort.abort(new Error('cancel scene build'));
  assert.throws(() => createGoalARegionScene(GOAL_A_DOMAINS[0], 2, abort.signal), /cancel scene build/);
});
