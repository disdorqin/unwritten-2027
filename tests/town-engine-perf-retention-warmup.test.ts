import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RetentionWarmup,
  type RetentionSeam,
} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/retention-warmup.ts';

function seam(id: string, distance: number, bytes = 1024, programs = 1, priority = 0): RetentionSeam {
  return {id, distance, bytes, programs, priority};
}

test('orders by distance, then priority, then id and is deterministic', () => {
  const warmup = new RetentionWarmup(
    [seam('far', 300), seam('near-b', 100, 1024, 1, 2), seam('near-a', 100, 1024, 1, 2), seam('prio', 100, 1024, 1, 0)],
    {minIdleMs: 0, maxProgramsPerFrame: 1},
  );
  const order: string[] = [];
  for (let index = 0; index < 4; index += 1) {
    const batch = warmup.next({idleMs: 1000});
    assert.ok(batch);
    order.push(...batch.ids);
    warmup.complete(batch.ids);
  }
  assert.deepEqual(order, ['prio', 'near-a', 'near-b', 'far']);
});

test('respects byte budget and carries the rest to later frames', () => {
  const warmup = new RetentionWarmup([seam('a', 1, 3_000, 0), seam('b', 2, 3_000, 0), seam('c', 3, 1_500, 0)], {
    maxBytesPerFrame: 4_000,
    maxProgramsPerFrame: 10,
    minIdleMs: 0,
  });
  const first = warmup.next({idleMs: 0});
  assert.deepEqual(first?.ids, ['a']);
  assert.equal(first?.bytes, 3_000);
  warmup.complete(first!.ids);
  const second = warmup.next({idleMs: 0});
  assert.deepEqual(second?.ids, ['b']);
  warmup.complete(second!.ids);
  const third = warmup.next({idleMs: 0});
  assert.deepEqual(third?.ids, ['c']);
});

test('allows a single oversized seam to make progress', () => {
  const warmup = new RetentionWarmup([seam('huge', 1, 9_000_000, 0), seam('next', 2, 1_000, 0)], {
    maxBytesPerFrame: 2 * 1024 * 1024,
    maxItemsPerFrame: 4,
    minIdleMs: 0,
  });
  const batch = warmup.next({idleMs: 0});
  assert.deepEqual(batch?.ids, ['huge']);
  assert.equal(batch?.bytes, 9_000_000);
});

test('never warms what is already visible', () => {
  const warmup = new RetentionWarmup([seam('a', 1), seam('b', 2)], {minIdleMs: 0});
  const batch = warmup.next({idleMs: 0, visible: ['a']});
  assert.deepEqual(batch?.ids, ['b']);
  assert.equal(warmup.stats().skippedVisible, 1);
  assert.equal(warmup.stats().done, 1);
});

test('waits for the stillness threshold and counts blocked frames', () => {
  const warmup = new RetentionWarmup([seam('a', 1)], {minIdleMs: 600});
  assert.equal(warmup.next({idleMs: 200}), null);
  assert.equal(warmup.next({idleMs: 599}), null);
  assert.equal(warmup.stats().idleBlocked, 2);
  const batch = warmup.next({idleMs: 600});
  assert.deepEqual(batch?.ids, ['a']);
});

test('caps items per frame and respects program budget', () => {
  const seams = Array.from({length: 5}, (_, index) => seam(`s${index}`, index, 100, 1));
  const warmup = new RetentionWarmup(seams, {
    maxBytesPerFrame: 1_000_000,
    maxProgramsPerFrame: 2,
    maxItemsPerFrame: 3,
    minIdleMs: 0,
  });
  const batch = warmup.next({idleMs: 0});
  assert.deepEqual(batch?.ids, ['s0', 's1']);
  assert.equal(batch?.programs, 2);
});

test('tracks failures without retrying them and releases cancelled work', () => {
  const warmup = new RetentionWarmup([seam('a', 1), seam('b', 2), seam('c', 3)], {
    minIdleMs: 0,
    maxItemsPerFrame: 3,
    maxProgramsPerFrame: 1,
  });
  const first = warmup.next({idleMs: 0});
  assert.deepEqual(first?.ids, ['a']);
  warmup.fail(first!.ids);
  assert.equal(warmup.stats().failed, 1);
  assert.equal(warmup.pendingIds().includes('a'), false);
  const second = warmup.next({idleMs: 0});
  assert.deepEqual(second?.ids, ['b']);
  warmup.release(second!.ids);
  assert.deepEqual(warmup.warmingIds(), []);
  const third = warmup.next({idleMs: 0});
  assert.deepEqual(third?.ids, ['b']);
});

test('dedupes by id and reports totals', () => {
  const warmup = new RetentionWarmup([seam('a', 1, 100, 1), seam('b', 2, 200, 2)], {
    minIdleMs: 0,
    maxItemsPerFrame: 1,
    maxProgramsPerFrame: 9,
  });
  assert.equal(warmup.add(seam('a', 1, 100, 1)), false);
  const stats0 = warmup.stats();
  assert.equal(stats0.pending, 2);
  assert.equal(stats0.bytesQueued, 300);
  const batch = warmup.next({idleMs: Infinity});
  assert.deepEqual(batch?.ids, ['a']);
  warmup.complete(batch!.ids);
  const stats = warmup.stats();
  assert.equal(stats.done, 1);
  assert.equal(stats.bytesWarmed, 100);
  assert.equal(stats.programsWarmed, 1);
  assert.equal(stats.batches, 1);
});
