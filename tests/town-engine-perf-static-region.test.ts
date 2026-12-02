import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Group, type Mesh, type Object3D} from 'three';
import {
  createStaticRegionHost,
  instantiateStaticPackRegion,
  staticRegionEnabled,
  type StaticRegionHostOptions,
  type StaticRegionSource,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-region-host.ts';
import {
  initialStaticRegionPolicy,
  planStaticRegionResidency,
  staticRegionDistance,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/static-region.ts';

const PACK = new URL('../assets-source/static-packs/station-40m.pack', import.meta.url);
const MANIFEST = new URL('../assets-source/static-packs/station-40m.manifest.json', import.meta.url);
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {packId: string; domainId: string; revision: string};
const packBytes = new Uint8Array(readFileSync(PACK));
const STATION = {east: 526, north: 305};
const AWAY = {east: 900, north: 900};

function fakeScene() {
  const added: Object3D[] = [];
  return {
    added,
    add(object: Object3D) {
      added.push(object);
      return this;
    },
    remove(object: Object3D) {
      const index = added.indexOf(object);
      if (index >= 0) added.splice(index, 1);
      return this;
    },
  };
}

function stationSource(overrides: Partial<StaticRegionSource> = {}): StaticRegionSource {
  return {
    regionId: 'station-40m',
    packId: manifest.packId,
    domainId: manifest.domainId,
    revision: manifest.revision,
    bounds: {west: 526 - 40, east: 526 + 40, south: 305 - 40, north: 305 + 40},
    fetch: async () => packBytes,
    ...overrides,
  };
}

function fakeInstance(regionId: string, revision: string, onDispose?: () => void) {
  const object = new Group();
  object.name = `fake:${regionId}:${revision}`;
  return {
    object,
    revision,
    stats: {chunks: 1, draws: 1, triangles: 2, vertices: 3, bytes: 4, materialKeys: 1},
    dispose() {
      onDispose?.();
    },
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('staticRegionEnabled treats staticPkg as an opt-in preview gate', () => {
  const params = (text: string) => new URLSearchParams(text);
  assert.equal(staticRegionEnabled(params('')), false);
  assert.equal(staticRegionEnabled(params('warm=1')), false);
  assert.equal(staticRegionEnabled(params('staticPkg=1')), true);
  assert.equal(staticRegionEnabled(params('staticPkg')), true);
  assert.equal(staticRegionEnabled(params('staticPkg=0')), false);
  assert.equal(staticRegionEnabled(params('staticPkg=off')), false);
  assert.equal(staticRegionEnabled(params('staticPkg=false')), false);
});

test('region plan stays resident in the load ring and visible only inside', () => {
  const region = {regionId: 'station-40m', revision: 'r1', bounds: {west: 486, east: 566, south: 265, north: 345}};
  assert.equal(staticRegionDistance(region.bounds, STATION), 0);
  const inside = planStaticRegionResidency(region, STATION, 'unloaded');
  assert.deepEqual({tier: inside.tier, visible: inside.visible, resident: inside.resident}, {tier: 'near', visible: true, resident: true});
  const ring = planStaticRegionResidency(region, {east: 526 + 140, north: 305}, 'unloaded');
  assert.deepEqual({tier: ring.tier, visible: ring.visible, resident: ring.resident}, {tier: 'middle', visible: false, resident: true});
  const away = planStaticRegionResidency(region, AWAY, 'unloaded');
  assert.deepEqual({tier: away.tier, visible: away.visible, resident: away.resident}, {tier: 'unloaded', visible: false, resident: false});
  // Hysteresis keeps a near region near at 90m but demotes it past the buffer.
  const held = planStaticRegionResidency(region, {east: 526 + 130, north: 305}, 'near');
  assert.equal(held.tier, 'near');
  const demoted = planStaticRegionResidency(region, {east: 526 + 150, north: 305}, 'near');
  assert.equal(demoted.tier, 'middle');
  assert.throws(() => planStaticRegionResidency({...region, bounds: {west: 10, east: 0, south: 0, north: 1}}, STATION), RangeError);
  assert.throws(() => planStaticRegionResidency(region, STATION, 'unloaded', {...initialStaticRegionPolicy, load: 10}), RangeError);
});

test('cold load waits for bytes, validates revision and attaches the real 40m pack', async () => {
  const scene = fakeScene();
  let fetches = 0;
  let attached = 0;
  const host = createStaticRegionHost({
    regions: [stationSource({fetch: async () => { fetches += 1; return packBytes; }})],
    scene,
    onAttach: () => { attached += 1; },
  });
  host.update(STATION);
  assert.equal(host.stats().loading, 1);
  assert.equal(host.stats().fetches, 1);
  assert.equal(host.stats().mode, 'runtime');
  assert.equal(scene.added.length, 0, 'runtime stays visible until the pack is ready');
  await flush();
  const stats = host.stats();
  assert.equal(stats.mode, 'pack');
  assert.equal(stats.ready, 1);
  assert.equal(stats.visible, 1);
  assert.equal(stats.draws, 13);
  assert.equal(stats.triangles, 4638);
  assert.equal(stats.vertices, 10886);
  assert.equal(stats.sourceBytes, packBytes.byteLength);
  assert.equal(stats.sourceLeases, 1);
  assert.equal(stats.lastFailure, null);
  assert.equal(attached, 1);
  assert.equal(scene.added.length, 1);
  assert.equal(scene.added[0]!.name, `static-pack:${manifest.packId}`);
  assert.equal(host.stats().fetches, 1);
  host.dispose();
});

test('walk-away unloads the pack, disposes derived leases and keeps source bytes', async () => {
  const scene = fakeScene();
  let fetches = 0;
  const disposedGeometry: string[] = [];
  const host = createStaticRegionHost({
    regions: [stationSource({fetch: async () => { fetches += 1; return packBytes; }})],
    scene,
    onAttach: (instance) => {
      for (const child of instance.object.children) {
        const mesh = child as Mesh;
        mesh.geometry.addEventListener('dispose', () => disposedGeometry.push(mesh.name));
      }
    },
  });
  host.update(STATION);
  await flush();
  assert.equal(scene.added.length, 1);
  // 150m out: middle ring, still resident but hidden, not disposed.
  host.update({east: 526 + 150, north: 305});
  assert.equal(host.stats().resident, 1);
  assert.equal(host.stats().visible, 0);
  assert.equal(scene.added.length, 1);
  assert.equal(scene.added[0]!.visible, false);
  host.update(AWAY);
  const away = host.stats();
  assert.equal(away.mode, 'runtime');
  assert.equal(away.resident, 0);
  assert.equal(away.ready, 0);
  assert.equal(away.unloads, 1);
  assert.equal(scene.added.length, 0);
  assert.equal(disposedGeometry.length, 13, 'every derived chunk geometry is released');
  assert.equal(away.sourceLeases, 1, 'fetched bytes stay leased for a cheap revisit');
  assert.equal(away.sourceBytes, packBytes.byteLength);
  // Revisit reuses the leased bytes: no second fetch, one more instantiate.
  host.update(STATION);
  await flush();
  assert.equal(host.stats().ready, 1);
  assert.equal(host.stats().fetches, 1);
  assert.equal(host.stats().decodes, 2);
  assert.equal(scene.added.length, 1);
  host.dispose();
});

test('keepSourceBytes false drops the source lease and refetches on revisit', async () => {
  const scene = fakeScene();
  let fetches = 0;
  const host = createStaticRegionHost({
    regions: [stationSource({fetch: async () => { fetches += 1; return packBytes; }})],
    scene,
    keepSourceBytes: false,
  });
  host.update(STATION);
  await flush();
  assert.equal(host.stats().sourceLeases, 1);
  host.update(AWAY);
  assert.equal(host.stats().sourceLeases, 0);
  host.update(STATION);
  await flush();
  assert.equal(fetches, 2);
  host.dispose();
});

test('revision mismatch falls back to runtime and does not retry every frame', async () => {
  const scene = fakeScene();
  const fallbacks: string[] = [];
  let fetches = 0;
  const host = createStaticRegionHost({
    regions: [stationSource({
      revision: 'deadbeef',
      fetch: async () => { fetches += 1; return packBytes; },
    })],
    scene,
    onFallback: (failure) => { fallbacks.push(`${failure.reason}:${failure.regionId}`); },
  });
  host.update(STATION);
  await flush();
  host.update(STATION);
  host.update(STATION);
  const stats = host.stats();
  assert.equal(fetches, 1, 'one attempt per residency window');
  assert.equal(fallbacks.length, 1);
  assert.deepEqual(fallbacks, ['revision:station-40m']);
  assert.equal(stats.mode, 'runtime');
  assert.equal(stats.ready, 0);
  assert.equal(stats.fallbacks, 1);
  assert.equal(stats.lastFailure?.reason, 'revision');
  assert.match(stats.lastFailure?.message ?? '', /revision d889a693 != expected deadbeef|expected deadbeef/);
  assert.equal(scene.added.length, 0);
  // Leaving resets the attempt budget; coming back retries once more.
  host.update(AWAY);
  host.update(STATION);
  await flush();
  assert.equal(fetches, 2);
  host.dispose();
});

test('fetch rejection and empty bytes both fall back with classified reasons', async () => {
  const rejected = createStaticRegionHost({
    regions: [stationSource({fetch: async () => { throw new Error('offline'); }})],
    scene: fakeScene(),
  });
  rejected.update(STATION);
  await flush();
  assert.equal(rejected.stats().lastFailure?.reason, 'fetch');
  assert.match(rejected.stats().lastFailure?.message ?? '', /offline/);
  assert.equal(rejected.stats().mode, 'runtime');
  rejected.dispose();

  const empty = createStaticRegionHost({
    regions: [stationSource({fetch: async () => new Uint8Array()})],
    scene: fakeScene(),
  });
  empty.update(STATION);
  await flush();
  assert.equal(empty.stats().lastFailure?.reason, 'decode');
  empty.dispose();
});

test('teleport cancels an in-flight load instead of attaching late', async () => {
  const scene = fakeScene();
  let release!: (bytes: Uint8Array) => void;
  let aborted = 0;
  const host = createStaticRegionHost({
    regions: [stationSource({
      fetch: (signal) => new Promise<Uint8Array>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          aborted += 1;
          reject(Object.assign(new Error('aborted'), {name: 'AbortError'}));
        });
        release = resolve;
      }),
    })],
    scene,
  });
  host.update(STATION);
  assert.equal(host.stats().loading, 1);
  host.teleport(AWAY);
  assert.equal(aborted, 1);
  assert.equal(host.stats().cancelled, 1);
  assert.equal(host.stats().loading, 0);
  release(packBytes);
  await flush();
  assert.equal(host.stats().ready, 0);
  assert.equal(scene.added.length, 0);
  host.dispose();
});

test('repeated updates are single-flight per region', async () => {
  const scene = fakeScene();
  let fetches = 0;
  let instantiates = 0;
  const host = createStaticRegionHost({
    regions: [stationSource({fetch: async () => { fetches += 1; return packBytes; }})],
    scene,
    instantiate: (source, bytes) => {
      instantiates += 1;
      return instantiateStaticPackRegion(source, bytes);
    },
  });
  host.update(STATION);
  host.update(STATION);
  host.update(STATION);
  await flush();
  assert.equal(fetches, 1);
  assert.equal(instantiates, 1);
  assert.equal(scene.added.length, 1);
  host.dispose();
});

test('maxResident keeps the nearest visible region only', async () => {
  const scene = fakeScene();
  let disposed = 0;
  const source = (regionId: string, east: number): StaticRegionSource => ({
    regionId,
    packId: regionId,
    revision: 'v1',
    bounds: {west: east - 10, east: east + 10, south: 295, north: 315},
    fetch: async () => packBytes,
  });
  const host = createStaticRegionHost({
    regions: [source('far', 560), source('near', 526)],
    scene,
    maxResident: 1,
    instantiate: (region) => fakeInstance(region.regionId, region.revision, () => { disposed += 1; }),
  });
  host.update(STATION);
  await flush();
  assert.equal(host.stats().ready, 1);
  assert.equal(scene.added[0]!.name, 'fake:near:v1');
  assert.equal(host.stats().resident, 1);
  host.dispose();
  assert.equal(disposed, 1, 'the resident instance is disposed exactly once');
});

test('attach false leases and decodes without touching the scene (warm mode)', async () => {
  const scene = fakeScene();
  const host = createStaticRegionHost({
    regions: [stationSource()],
    scene,
    attach: false,
  });
  host.update(STATION);
  await flush();
  assert.equal(host.stats().mode, 'pack');
  assert.equal(host.stats().ready, 1);
  assert.equal(host.stats().visible, 0);
  assert.equal(scene.added.length, 0);
  host.dispose();
});

test('dispose releases attached instances and detaches', async () => {
  const scene = fakeScene();
  let detaches = 0;
  const host = createStaticRegionHost({
    regions: [stationSource()],
    scene,
    onDetach: () => { detaches += 1; },
  });
  host.update(STATION);
  await flush();
  assert.equal(scene.added.length, 1);
  host.dispose();
  assert.equal(scene.added.length, 0);
  assert.equal(detaches, 1);
  assert.equal(host.stats().mode, 'runtime');
  host.dispose();
  assert.equal(detaches, 1);
});

test('host rejects duplicate region ids and a zero residency cap', () => {
  const options = (overrides: Partial<StaticRegionHostOptions>): StaticRegionHostOptions => ({
    regions: [stationSource()],
    scene: fakeScene(),
    ...overrides,
  });
  assert.throws(() => createStaticRegionHost(options({maxResident: 0})), RangeError);
  assert.throws(() => createStaticRegionHost(options({maxAttempts: 0})), RangeError);
  assert.throws(() => createStaticRegionHost(options({regions: [stationSource(), stationSource()]})), /duplicate static region/);
});
