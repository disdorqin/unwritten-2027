import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBAircraftInputSampler } from '../tools/voxel-tavern/town-blockout/goal-b-aircraft-input.ts';

test('keyboard maps the established WASD and 1/2/3 aircraft input semantics', () => {
  const input = createGoalBAircraftInputSampler();
  assert.deepEqual(input.sample(), { throttle: 'off', turn: 0, pitch: 0 });
  input.keyDown('KeyD'); input.keyDown('KeyW'); input.keyDown('Digit2');
  assert.deepEqual(input.sample(), { throttle: 'cruise', turn: 1, pitch: 1 });
  input.keyUp('KeyD'); input.keyUp('KeyW');
  assert.deepEqual(input.sample(), { throttle: 'cruise', turn: 0, pitch: 0 });
  input.keyDown('Digit3', true);
  assert.equal(input.sample().throttle, 'cruise', 'keyboard repeat must not cycle throttle modes');
  input.keyDown('Digit3');
  assert.equal(input.sample().throttle, 'full');
  input.releaseKeyboard();
  assert.deepEqual(input.sample(), { throttle: 'full', turn: 0, pitch: 0 }, 'direction release must preserve selected throttle');
});

test('touch axes combine with keyboard, clamp to the flight range, and release independently', () => {
  const input = createGoalBAircraftInputSampler();
  input.keyDown('KeyA');
  input.touch(17, { turn: 0.75, pitch: -0.5 });
  input.touch(18, { turn: -0.5, pitch: 1 });
  assert.deepEqual(input.sample(), { throttle: 'off', turn: -0.75, pitch: 0.5 });
  assert.equal(input.releaseTouch(17), true);
  assert.deepEqual(input.sample(), { throttle: 'off', turn: -1, pitch: 1 });
  input.keyUp('KeyA'); input.releaseAllTouches();
  assert.deepEqual(input.sample(), { throttle: 'off', turn: 0, pitch: 0 });
});

test('touch throttle temporarily overrides keyboard and resumes it on pointer release', () => {
  const input = createGoalBAircraftInputSampler();
  input.keyDown('Digit2');
  input.touch(21, { throttle: 'full', turn: 1 });
  input.touch(22, { throttle: 'cruise' });
  assert.deepEqual(input.sample(), { throttle: 'cruise', turn: 1, pitch: 0 });
  input.releaseTouch(22);
  assert.equal(input.sample().throttle, 'full');
  input.releaseTouch(21);
  assert.equal(input.sample().throttle, 'cruise');
});

test('touch sampler rejects malformed pointer IDs and out-of-range analog axes', () => {
  const input = createGoalBAircraftInputSampler();
  assert.throws(() => input.touch(-1, { turn: 0 }), RangeError);
  assert.throws(() => input.touch(1.5, { pitch: 0 }), RangeError);
  assert.throws(() => input.touch(1, { turn: 1.01 }), RangeError);
  assert.throws(() => input.touch(1, { throttle: 'boost' as never }), TypeError);
  assert.equal(input.keyDown('Enter'), false);
});
