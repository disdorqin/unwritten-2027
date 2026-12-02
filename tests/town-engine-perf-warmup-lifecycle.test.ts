import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PerfChunk, PerfTier} from '../tools/voxel-tavern/town-blockout/engine-perf/residency';
import type {WarmupStream} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-feed';
import {deriveWarmupFeed} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-feed';
import {RetentionWarmup} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/retention-warmup';

const chunk = (id: string, west: number, south: number, size = 64): PerfChunk =>
  Object.freeze({
    id,
    revision: `${id}-r1`,
    west,
    east: west + size,
    south,
    north: south + size,
    staticGeometry: true,
  });

const stream = (id: string, tier: WarmupStream['tier'], bytes = 4096): WarmupStream =>
  Object.freeze({chunk: chunk(id, 0, 0), tier, bytes, programs: 2});

const tiers = (entries: readonly (readonly [string, PerfTier])[]): ReadonlyMap<string, PerfTier> => new Map(entries);
const streams = (items: readonly WarmupStream[]): ReadonlyMap<string, WarmupStream> =>
  new Map(items.map((item) => [item.chunk.id, item]));

const feed = (
  previous: readonly (readonly [string, PerfTier])[],
  next: readonly (readonly [string, PerfTier])[],
  items: readonly WarmupStream[],
) =>
  deriveWarmupFeed({
    previous: tiers(previous),
    next: tiers(next),
    streams: streams(items),
    options: {foot: {east: 0, north: 0}},
  });

/** A host loop: feed what changed, then try one idle budget slice. */
const hostFrame = (
  queue: RetentionWarmup,
  previous: readonly (readonly [string, PerfTier])[],
  next: readonly (readonly [string, PerfTier])[],
  items: readonly WarmupStream[],
  input: {idleMs: number; visible?: readonly string[]},
) => {
  for (const seam of feed(previous, next, items)) queue.add(seam);
  return queue.next(input);
};

test('a yaw-only turn never feeds and never batches work', () => {
  const queue = new RetentionWarmup();
  const batch = hostFrame(queue, [['a', 'near']], [['a', 'near']], [stream('a', 'near')], {idleMs: 5000});
  assert.equal(batch, null);
  assert.equal(queue.size, 0);
  assert.deepEqual(queue.stats(), {
    pending: 0,
    warming: 0,
    done: 0,
    failed: 0,
    batches: 0,
    bytesQueued: 0,
    bytesWarmed: 0,
    programsWarmed: 0,
    skippedVisible: 0,
    idleBlocked: 0,
  });
});

test('walking into a new tier feeds once, and later turns do not re-feed it', () => {
  const queue = new RetentionWarmup();
  const first = hostFrame(queue, [['a', 'far']], [['a', 'near']], [stream('a', 'near')], {idleMs: 700});
  assert.deepEqual(first?.ids, ['a']);
  assert.equal(first?.bytes, 4096);
  queue.complete(first!.ids);
  const second = hostFrame(queue, [['a', 'near']], [['a', 'near']], [stream('a', 'near')], {idleMs: 700});
  assert.equal(second, null);
  assert.equal(queue.stats().batches, 1);
  assert.equal(queue.stats().bytesWarmed, 4096);
});

test('the idle gate holds a pending stream until the player is actually still', () => {
  const queue = new RetentionWarmup();
  for (const seam of feed([['a', 'far']], [['a', 'near']], [stream('a', 'near')])) queue.add(seam);
  assert.equal(queue.next({idleMs: 300}), null);
  assert.equal(queue.stats().idleBlocked, 1);
  const batch = queue.next({idleMs: 650});
  assert.deepEqual(batch?.ids, ['a']);
  assert.equal(queue.stats().warming, 1);
});

test('a cancelled batch returns to the pool and is rebuilt in the next idle window', () => {
  const queue = new RetentionWarmup();
  for (const seam of feed([['a', 'far']], [['a', 'near']], [stream('a', 'near')])) queue.add(seam);
  const first = queue.next({idleMs: 700});
  assert.ok(first);
  queue.release(first!.ids);
  assert.equal(queue.stats().pending, 1);
  assert.equal(queue.stats().warming, 0);
  const retried = queue.next({idleMs: 700});
  assert.deepEqual(retried?.ids, first!.ids);
  queue.complete(retried!.ids);
  assert.equal(queue.stats().bytesWarmed, 4096);
});

test('a stream the resolver already displays is dropped instead of uploaded', () => {
  const queue = new RetentionWarmup();
  for (const seam of feed([['a', 'far']], [['a', 'near']], [stream('a', 'near')])) queue.add(seam);
  const batch = queue.next({idleMs: 700, visible: ['a']});
  assert.equal(batch, null);
  assert.equal(queue.stats().done, 1);
  assert.equal(queue.stats().skippedVisible, 1);
  assert.equal(queue.stats().bytesWarmed, 0);
});

test('two oversized streams are spread across frames instead of one spike', () => {
  const queue = new RetentionWarmup([], {maxBytesPerFrame: 2 * 1024 * 1024});
  queue.add({id: 'a', bytes: 1.5 * 1024 * 1024, programs: 1, distance: 10});
  queue.add({id: 'b', bytes: 1.5 * 1024 * 1024, programs: 1, distance: 20});
  const first = queue.next({idleMs: 700});
  assert.deepEqual(first?.ids, ['a']);
  queue.complete(first!.ids);
  const second = queue.next({idleMs: 700});
  assert.deepEqual(second?.ids, ['b']);
  queue.complete(second!.ids);
  assert.equal(queue.stats().bytesWarmed, 3 * 1024 * 1024);
  assert.equal(queue.stats().batches, 2);
});
