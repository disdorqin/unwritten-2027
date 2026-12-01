import test from 'node:test';
import assert from 'node:assert/strict';
import {runFramePrewarm} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/frame-prewarm';

test('frame prewarm: turns the loop through the circle, waits frames, restores start yaw', async () => {
  const turns: number[] = [];
  let frames = 0;
  const stats = await runFramePrewarm({
    directions: 4,
    framesPerDirection: 2,
    startYaw: 1.5,
    turn: (yaw) => {
      turns.push(yaw);
    },
    nextFrame: () => {
      frames += 1;
    },
    now: () => 0,
  });
  assert.equal(stats.ok, true);
  assert.equal(stats.frames, 8);
  assert.equal(frames, 8);
  assert.equal(turns.length, 5, 'four directions plus the restore');
  assert.equal(turns.at(-1), 1.5, 'start heading restored');
  assert.ok(Math.abs(turns[0] - 1.5) < 1e-9);
  assert.ok(Math.abs(turns[1] - (1.5 + Math.PI / 2)) < 1e-9);
});

test('frame prewarm: reports a timeout and a throwing frame without leaking the error', async () => {
  let clock = 0;
  const timed = await runFramePrewarm({directions: 8, framesPerDirection: 2, nextFrame: () => {}, now: () => (clock += 50), timeoutMs: 100});
  assert.equal(timed.ok, true);
  assert.equal(timed.timedOut, true);
  assert.ok(timed.frames < 16);

  const failed = await runFramePrewarm({
    directions: 2,
    framesPerDirection: 1,
    nextFrame: () => {
      throw new Error('frame exploded');
    },
    now: () => 0,
  });
  assert.equal(failed.ok, false);
  assert.match(failed.error ?? '', /frame exploded/);
});

test('frame prewarm: progress callback reports whole direction counts', async () => {
  const progress: number[] = [];
  await runFramePrewarm({directions: 3, framesPerDirection: 1, nextFrame: () => {}, onProgress: (done) => progress.push(done), now: () => 0});
  assert.deepEqual(progress, [1, 2, 3], 'one report per rendered frame, tagged with its direction');
});
