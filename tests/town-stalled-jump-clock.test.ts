import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceStalledJumpVertical, createTownPhysicsClock, townPhysicsDelta,
} from '../tools/voxel-tavern/town-blockout/town-physics-clock';

test('normal frames never invoke the stalled jump fallback', () => {
  for (const seconds of [NaN, Infinity, -1, 0, 1 / 60, .25, .60]) {
    advanceStalledJumpVertical(seconds, () => true, () => assert.fail('unexpected extra step'));
  }
});

test('long stalls finish an ordinary jump without replaying horizontal inputs', () => {
  for (const seconds of [1.2, 4.2]) {
    let timeInAir = .15;
    let grounded = false;
    let horizontal = 0;
    advanceStalledJumpVertical(seconds, () => !grounded, dt => {
      assert.equal(dt, townPhysicsDelta);
      timeInAir += dt;
      grounded = timeInAir >= .68;
    });
    createTownPhysicsClock().advance(seconds, () => horizontal++);
    assert.equal(grounded, true);
    assert.equal(horizontal, 2);
  }
});

test('stalled jump steps are capped and short-circuit on landing', () => {
  let steps = 0;
  advanceStalledJumpVertical(21600, () => true, () => steps++);
  assert.equal(steps, 45);
  steps = 0;
  advanceStalledJumpVertical(4.2, () => steps < 3, () => steps++);
  assert.equal(steps, 3);
});
