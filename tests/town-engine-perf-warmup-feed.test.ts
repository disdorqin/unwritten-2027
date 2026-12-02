import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PerfChunk, PerfTier} from '../tools/voxel-tavern/town-blockout/engine-perf/residency';
import type {WarmupStream} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-feed';
import {deriveWarmupFeed} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-feed';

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

const stream = (id: string, tier: WarmupStream['tier']): WarmupStream =>
  Object.freeze({chunk: chunk(id, 0, 0), tier, bytes: tier === 'near' ? 4096 : 2048, programs: 2});

const map = (entries: readonly (readonly [string, PerfTier])[]): ReadonlyMap<string, PerfTier> => new Map(entries);
const streams = (items: readonly WarmupStream[]): ReadonlyMap<string, WarmupStream> =>
  new Map(items.map((item) => [item.chunk.id, item]));

test('look-around alone feeds nothing: same tiers produce an empty queue', () => {
  const feed = deriveWarmupFeed({
    previous: map([['a', 'near']]),
    next: map([['a', 'near']]),
    streams: streams([stream('a', 'near')]),
    options: {foot: {east: 0, north: 0}},
  });
  assert.deepEqual(feed, []);
});

test('a chunk that becomes resident is fed with its byte and program estimate', () => {
  const feed = deriveWarmupFeed({
    previous: map([['a', 'unloaded']]),
    next: map([['a', 'near']]),
    streams: streams([stream('a', 'near')]),
    options: {foot: {east: 0, north: 0}},
  });
  assert.equal(feed.length, 1);
  assert.equal(feed[0]!.id, 'a');
  assert.equal(feed[0]!.tier, 'near');
  assert.equal(feed[0]!.bytes, 4096);
  assert.equal(feed[0]!.programs, 2);
  assert.equal(feed[0]!.priority, 2);
});

test('a tier change is fed, and the target tier must match the stream estimate', () => {
  const feed = deriveWarmupFeed({
    previous: map([['a', 'near']]),
    next: map([['a', 'middle']]),
    streams: streams([stream('a', 'middle')]),
    options: {foot: {east: 0, north: 0}},
  });
  assert.equal(feed.length, 1);
  assert.equal(feed[0]!.tier, 'middle');
});

test('a changed revision is re-fed even when the tier is stable', () => {
  const feed = deriveWarmupFeed({
    previous: map([['a', 'middle']]),
    next: map([['a', 'middle']]),
    streams: streams([stream('a', 'middle')]),
    options: {foot: {east: 0, north: 0}},
    changedRevisions: new Set(['a']),
  });
  assert.equal(feed.length, 1);
});

test('unloaded targets and streams without estimates are never fed', () => {
  const feed = deriveWarmupFeed({
    previous: map([['a', 'unloaded']]),
    next: map([['a', 'unloaded'], ['b', 'near']]),
    streams: streams([stream('a', 'near')]),
    options: {foot: {east: 0, north: 0}},
  });
  assert.deepEqual(feed, []);
});

test('feed order is deterministic by distance and then id', () => {
  const near = chunk('near', 100, 0);
  const middle = chunk('middle', 200, 0);
  const far = chunk('far', 400, 0);
  const feed = deriveWarmupFeed({
    previous: map([]),
    next: map([['far', 'far'], ['middle', 'middle'], ['near', 'near']]),
    streams: new Map([
      ['far', Object.freeze({chunk: far, tier: 'far', bytes: 1, programs: 1}) as WarmupStream],
      ['middle', Object.freeze({chunk: middle, tier: 'middle', bytes: 2, programs: 1}) as WarmupStream],
      ['near', Object.freeze({chunk: near, tier: 'near', bytes: 3, programs: 1}) as WarmupStream],
    ]),
    options: {foot: {east: 0, north: 0}},
  });
  assert.deepEqual(feed.map((entry) => entry.id), ['near', 'middle', 'far']);
});

test('the forward cone only boosts chunks in front of the eye', () => {
  const ahead = chunk('ahead', 100, 0);
  const behind = chunk('behind', -200, 0);
  const feed = deriveWarmupFeed({
    previous: map([]),
    next: map([['ahead', 'middle'], ['behind', 'middle']]),
    streams: new Map([
      ['ahead', Object.freeze({chunk: ahead, tier: 'middle', bytes: 1, programs: 1}) as WarmupStream],
      ['behind', Object.freeze({chunk: behind, tier: 'middle', bytes: 1, programs: 1}) as WarmupStream],
    ]),
    options: {foot: {east: 0, north: 0}, view: {east: 1, north: 0}, imminentDistance: 256},
  });
  const byId = new Map(feed.map((entry) => [entry.id, entry]));
  assert.equal(byId.get('ahead')!.priority, 1);
  assert.equal(byId.get('behind')!.priority, 0);
});
