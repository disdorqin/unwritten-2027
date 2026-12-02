import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RetentionWarmup} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/retention-warmup';
import {RetentionWarmupDriver} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-driver';

const seam = (id: string, distance = 10) => ({id, bytes: 4096, programs: 2, distance});

const deferred = () => {
  let resolve!: (value?: boolean) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<boolean | void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
};

test('an empty queue reports empty without calling the warm function', async () => {
  const warmed: string[][] = [];
  const driver = new RetentionWarmupDriver({
    queue: new RetentionWarmup(),
    warm: (ids) => {
      warmed.push([...ids]);
    },
  });
  const tick = await driver.tick({idleMs: 5000});
  assert.equal(tick.status, 'empty');
  assert.deepEqual(warmed, []);
});

test('the idle gate reports idle-blocked instead of pretending to be empty', async () => {
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({queue, warm: () => {}});
  const tick = await driver.tick({idleMs: 200});
  assert.equal(tick.status, 'idle-blocked');
  assert.equal(queue.stats().pending, 1);
});

test('a successful build completes the batch and records bytes/programs/ms', async () => {
  let calls = 0;
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({
    queue,
    warm: (ids) => {
      calls += 1;
      assert.deepEqual(ids, ['a']);
    },
  });
  const tick = await driver.tick({idleMs: 700});
  assert.equal(calls, 1);
  assert.equal(tick.status, 'warmed');
  assert.deepEqual(tick.ids, ['a']);
  assert.equal(tick.bytes, 4096);
  assert.equal(tick.programs, 2);
  assert.ok(tick.ms >= 0);
  assert.deepEqual(driver.stats(), {
    ticks: 1,
    busyTicks: 0,
    warmedBatches: 1,
    warmedSeams: 1,
    failedSeams: 0,
    cancelledBatches: 0,
    bytesWarmed: 4096,
    programsWarmed: 2,
    msWarming: tick.ms,
  });
  assert.equal(queue.stats().done, 1);
});

test('a throwing build marks the seams failed and they are not retried', async () => {
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({
    queue,
    warm: () => {
      throw new Error('compile failed');
    },
  });
  const tick = await driver.tick({idleMs: 700});
  assert.equal(tick.status, 'failed');
  assert.equal(driver.stats().failedSeams, 1);
  assert.equal(queue.stats().failed, 1);
  const again = await driver.tick({idleMs: 700});
  assert.equal(again.status, 'empty');
});

test('a second tick while a build is in flight reports busy and does not overlap', async () => {
  const gate = deferred();
  const warmed: string[][] = [];
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({
    queue,
    warm: (ids) => {
      warmed.push([...ids]);
      return gate.promise;
    },
  });
  const first = driver.tick({idleMs: 700});
  const second = await driver.tick({idleMs: 700});
  assert.equal(second.status, 'busy');
  assert.equal(warmed.length, 1);
  gate.resolve();
  const firstResult = await first;
  assert.equal(firstResult.status, 'warmed');
  assert.equal(driver.stats().busyTicks, 1);
});

test('cancelling during a build returns the batch to the pool instead of applying it', async () => {
  const gate = deferred();
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({queue, warm: () => gate.promise});
  const first = driver.tick({idleMs: 700});
  assert.equal(driver.cancel(), true);
  assert.equal(driver.cancel(), false);
  gate.resolve();
  const cancelled = await first;
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(queue.stats().pending, 1);
  assert.equal(queue.stats().warming, 0);
  assert.equal(driver.stats().cancelledBatches, 1);
  const retried = new RetentionWarmupDriver({queue, warm: () => {}});
  const warmed = await retried.tick({idleMs: 700});
  assert.equal(warmed.status, 'warmed');
  assert.equal(queue.stats().done, 1);
});

test('feed dedupes seams by id and keeps the queue deterministic', async () => {
  const queue = new RetentionWarmup([], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({queue, warm: () => {}});
  assert.equal(driver.feed([seam('b', 40), seam('a', 10)]), 2);
  assert.equal(driver.feed([seam('a', 10), seam('c', 5)]), 1);
  const tick = await driver.tick({idleMs: 700});
  assert.deepEqual(tick.ids, ['c']);
});

test('a stream the resolver already displays is dropped without warming', async () => {
  let calls = 0;
  const queue = new RetentionWarmup([seam('a')], {minIdleMs: 600});
  const driver = new RetentionWarmupDriver({
    queue,
    warm: () => {
      calls += 1;
    },
  });
  const tick = await driver.tick({idleMs: 700, visible: ['a']});
  assert.equal(tick.status, 'empty');
  assert.equal(calls, 0);
  assert.equal(queue.stats().done, 1);
  assert.equal(queue.stats().skippedVisible, 1);
});
