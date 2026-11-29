import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { isBodyBlocked } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/collision';
import { createGoalARegionScene, supportAtRegion } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import {
  createGoalAInteractionState, goalAInteractionFor, performGoalAInteraction,
} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-interactions';

const CASES = [
  ['alien-red-landing', 'red-landing-survey'],
  ['alien-red-quarry', 'red-quarry-power'],
  ['alien-signal-relay', 'silent-relay-calibration'],
  ['alien-signal-observatory', 'silent-observatory-chart'],
] as const;

test('GA23/24/R6: each landing candidate has one registered local field task', () => {
  assert.deepEqual(CASES.map(([domainId]) => goalAInteractionFor(domainId).domainId), CASES.map(([domainId]) => domainId));
  for (const [domainId, id] of CASES) {
    const state = createGoalAInteractionState(domainId);
    const result = performGoalAInteraction(state, id, 1);
    assert.equal(result.status, 'completed');
    assert.equal(result.state.completed, true);
    assert.notEqual(result.message.length, 0);
  }
});

test('field task rejects the wrong target, wrong domain, invalid distance and out-of-range use', () => {
  const state = createGoalAInteractionState('alien-red-landing');
  assert.equal(performGoalAInteraction(state, 'red-quarry-power', 1).status, 'wrong-domain');
  assert.equal(performGoalAInteraction(state, 'red-landing-survey', 4.51).status, 'out-of-range');
  assert.equal(performGoalAInteraction(state, 'red-landing-survey', Number.NaN).status, 'out-of-range');
  assert.equal(performGoalAInteraction(state, 'red-landing-survey', -1).status, 'out-of-range');
  assert.equal(state.completed, false, 'rejected attempts must not mutate the current candidate state');
});

test('field task completion is repeat-safe and new domain state resets on unload/re-entry', () => {
  const first = createGoalAInteractionState('alien-signal-relay');
  const completed = performGoalAInteraction(first, 'silent-relay-calibration', 2);
  assert.equal(completed.status, 'completed');
  const retry = performGoalAInteraction(completed.state, 'silent-relay-calibration', 0);
  assert.equal(retry.status, 'already-complete');
  assert.strictEqual(retry.state, completed.state);
  const reentered = createGoalAInteractionState('alien-signal-relay');
  assert.equal(reentered.completed, false);
});

test('GA23/24/R6: every local field task has a supported, collision-free approach within interaction range', () => {
  const approaches = [
    { domainId: 'alien-red-landing', taskId: 'red-landing-survey', path: [[80, 82], [80, 87.8], [72.2, 92]] },
    { domainId: 'alien-red-quarry', taskId: 'red-quarry-power', path: [[390, 362], [390, 370.8], [386, 375], [386, 381.5], [397.8, 382]] },
    { domainId: 'alien-signal-relay', taskId: 'silent-relay-calibration', path: [[376, 350], [376, 344], [376, 340], [376.75, 342.75]] },
    { domainId: 'alien-signal-observatory', taskId: 'silent-observatory-chart', path: [[240, 220], [240, 236]] },
  ] as const;
  const focusRay = new THREE.Raycaster();
  for (const approach of approaches) {
    const domain = GOAL_A_DOMAINS.find(({ id }) => id === approach.domainId)!;
    const spec = goalAInteractionFor(approach.domainId);
    assert.equal(spec.id, approach.taskId);
    const [joinEast, joinNorth] = approach.path[0]!;
    const routeJoinDistance = Math.min(...domain.route.slice(0, -1).map((a, index) => {
      const b = domain.route[index + 1]!;
      const dx = b.east - a.east, dn = b.north - a.north;
      const length2 = dx * dx + dn * dn;
      const t = length2 === 0 ? 0 : Math.max(0, Math.min(1,
        ((joinEast - a.east) * dx + (joinNorth - a.north) * dn) / length2));
      return Math.hypot(joinEast - (a.east + dx * t), joinNorth - (a.north + dn * t));
    }));
    assert.ok(routeJoinDistance <= 0.25,
      `${domain.id} task approach must join the registered domain route (gap ${routeJoinDistance.toFixed(2)}m)`);
    const scene = createGoalARegionScene(domain, 8);
    scene.root.updateMatrixWorld(true);
    for (let segment = 0; segment + 1 < approach.path.length; segment++) {
      const [east0, north0] = approach.path[segment]!;
      const [east1, north1] = approach.path[segment + 1]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(east1 - east0, north1 - north0) / 0.25));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const east = east0 + (east1 - east0) * t;
        const north = north0 + (north1 - north0) * t;
        const support = supportAtRegion(scene, east, north);
        assert.ok(support, `${domain.id} approach has support at ${east.toFixed(2)}/${north.toFixed(2)}`);
        assert.equal(isBodyBlocked(scene.colliders, east, support.height, -north), false,
          `${domain.id} approach hits a POI blocker at ${east.toFixed(2)}/${north.toFixed(2)}`);
      }
    }
    const focus = scene.root.getObjectByName(spec.focusObject);
    assert.ok(focus, `${domain.id} interaction focus exists in the real POI model`);
    const [east, north] = approach.path.at(-1)!;
    const support = supportAtRegion(scene, east, north);
    assert.ok(support);
    const focusWorld = focus.localToWorld(new THREE.Vector3(...spec.localFocus));
    const eye = new THREE.Vector3(east, support.height + 1.65, -north);
    const toFocus = focusWorld.clone().sub(eye);
    const distance = toFocus.length();
    assert.ok(distance <= spec.range,
      `${domain.id} field task is within its ${spec.range}m use radius from the verified approach`);
    focusRay.set(eye, toFocus.normalize());
    focusRay.far = distance + 0.6;
    const firstHit = focusRay.intersectObject(scene.root, true)[0];
    assert.ok(firstHit && firstHit.distance >= Math.max(0, distance - 3.5),
      `${domain.id} field task focus must not be hidden behind a distant POI blocker`);
    scene.dispose();
  }
});
