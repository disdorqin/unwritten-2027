import assert from 'node:assert/strict';
import { test } from 'node:test';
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
