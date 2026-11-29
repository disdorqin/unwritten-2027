import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {deriveWarmupFeed, type WarmupStream} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-feed.ts';
import {RetentionWarmup} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/retention-warmup.ts';
import {RetentionWarmupDriver} from '../tools/voxel-tavern/town-blockout/engine-perf/streaming/warmup-driver.ts';
import {
  createPrimedWarm,
  primeSeam,
  type WarmObjectLike,
  type WarmRendererLike,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/warmup-prime.ts';

function objectWithTextures(keys: string[]): WarmObjectLike {
  const byKey = new Map<string, unknown>();
  const textureFor = (key: string) => {
    if (!byKey.has(key)) byKey.set(key, {key});
    return byKey.get(key);
  };
  return {
    traverse(callback) {
      for (const key of keys) callback({material: {map: textureFor(key)}});
    },
  };
}

function countingRenderer(programsPerCompile = 1): WarmRendererLike & {compiled: number; uploaded: number} {
  const state = {
    compiled: 0,
    uploaded: 0,
    info: {programs: [] as unknown[]},
    compile() {
      state.compiled += 1;
      for (let index = 0; index < programsPerCompile; index += 1) state.info.programs.push({});
    },
    initTexture() {
      state.uploaded += 1;
    },
  };
  return state;
}

function chunk(id: string, east: number, north: number) {
  return {
    id,
    revision: 'r1',
    west: east,
    east: east + 64,
    south: north,
    north: north + 64,
    staticGeometry: true,
  };
}

function streams(): Map<string, WarmupStream> {
  return new Map([
    ['near-cell', {chunk: chunk('near-cell', 0, 0), tier: 'near' as const, bytes: 1024, programs: 1}],
    ['far-cell', {chunk: chunk('far-cell', 600, 600), tier: 'far' as const, bytes: 1024, programs: 1}],
  ]);
}

describe('warmup prime: driver composition', () => {
  it('retention feed → warmup queue → driver → seam primer, nearest seam first', async () => {
    const feed = deriveWarmupFeed({
      previous: new Map(),
      next: new Map([
        ['near-cell', 'near'],
        ['far-cell', 'far'],
      ]),
      streams: streams(),
      options: {foot: {east: 0, north: 0}, view: {east: 0, north: 1}},
    });
    assert.equal(feed.length, 2);

    const queue = new RetentionWarmup([], {maxItemsPerFrame: 1});
    assert.equal(queue.add(feed[0]!), true);
    assert.equal(queue.add(feed[1]!), true);
    const renderer = countingRenderer(2);
    const primed: string[] = [];
    const objects = new Map([
      ['near-cell', objectWithTextures(['a', 'b'])],
      ['far-cell', objectWithTextures(['c'])],
    ]);
    const warm = createPrimedWarm({
      renderer,
      resolve: (id) => (objects.has(id) ? {id, object: objects.get(id)!} : undefined),
      onStats: (stats) => primed.push(stats.id),
    });
    const driver = new RetentionWarmupDriver({queue, warm, now: () => 0});

    const first = await driver.tick();
    assert.equal(first.status, 'warmed');
    assert.deepEqual(first.ids, ['near-cell']);
    assert.equal(renderer.compiled, 1);
    assert.equal(renderer.uploaded, 2);

    const second = await driver.tick();
    assert.deepEqual(second.ids, ['far-cell']);
    assert.deepEqual(primed, ['near-cell', 'far-cell']);

    const third = await driver.tick();
    assert.equal(third.status, 'empty');
  });

  it('fails a batch when a seam id cannot be resolved', async () => {
    const queue = new RetentionWarmup();
    queue.add({id: 'missing', bytes: 64, programs: 1, distance: 10});
    const driver = new RetentionWarmupDriver({
      queue,
      warm: createPrimedWarm({renderer: countingRenderer(), resolve: () => undefined}),
      now: () => 0,
    });
    const tick = await driver.tick();
    assert.equal(tick.status, 'failed');
    assert.deepEqual(tick.ids, ['missing']);
  });

  it('a cancelled batch is released back to the queue and primes on retry', async () => {
    const queue = new RetentionWarmup();
    queue.add({id: 'cell', bytes: 64, programs: 1, distance: 10});
    const renderer = countingRenderer();
    let releaseWarm: (() => void) | undefined;
    const warm = () =>
      new Promise<boolean>((resolve) => {
        releaseWarm = () => resolve(true);
      });
    const driver = new RetentionWarmupDriver({queue, warm, now: () => 0});
    const pending = driver.tick();
    await Promise.resolve();
    assert.equal(driver.cancel(), true);
    releaseWarm?.();
    const cancelled = await pending;
    assert.equal(cancelled.status, 'cancelled');
    assert.deepEqual(queue.pendingIds(), ['cell']);

    const retry = new RetentionWarmupDriver({
      queue,
      warm: createPrimedWarm({renderer, resolve: (id) => ({id, object: objectWithTextures(['x'])})}),
      now: () => 0,
    });
    const tick = await retry.tick();
    assert.equal(tick.status, 'warmed');
    assert.equal(renderer.compiled, 1);
    assert.equal(renderer.uploaded, 1);
  });

  it('primeSeam dedupes textures per seam', () => {
    const renderer = countingRenderer();
    const object = objectWithTextures(['shared', 'shared']);
    const stats = primeSeam(renderer, {id: 'cache', object}, {now: () => 0});
    assert.equal(stats.textures, 1);
    assert.equal(stats.uploadedTextures, 1);
  });
});
