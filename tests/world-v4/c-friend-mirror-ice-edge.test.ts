import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isMirrorLakeIce, mirrorLake } from '../../src/shared/mirror-lake';
import { createTerrainGrid, sampleTerrainGrid } from '../../tools/voxel-tavern/town-blockout/terrain';
import { createCableLineAuthority } from '../../src/presence/cable-line-authority';
import { createMountedPresenceCablePolicy } from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import { selectOriginalMirrorTown } from '../../src/client/engine/world/original-mirror-town';
import { includeMirrorIceEdge, mirrorEdgeOwner, originalMirrorIceEdge } from '../../src/client/engine/world/original-mirror-ice-edge';
import { buildLegacyTownGroundTile } from '../../src/client/engine/world/legacy-town-ground-visual';
import { SupportIndex } from '../../src/client/engine/physics/support';
import { parseCollisionSidecar, toSupportColliders } from '../../src/client/engine/physics/collision-sidecar';
import { createLegacyTownTerrainSupportFactory, LEGACY_TOWN_TERRAIN_SOURCES } from '../../src/client/engine/physics/legacy-town-terrain';

const legacy = 'assets-source/world-v4/legacy/';
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const { registry } = selectOriginalMirrorTown(json(legacy + 'legacy-world.registry.json'));
const seam = json('public/models/world-v4/legacy/original-town-west-seam-r1/manifest.json').registry.chunks[0].bounds;
const town = registry.chunks.filter(c => c.domainId === 'town');
const samples = sampleTerrainGrid(), makeTerrain = createLegacyTownTerrainSupportFactory(samples);
const scopes = town.flatMap(c => {
  const sourceCanonicalIds = c.assetIds?.filter(id => LEGACY_TOWN_TERRAIN_SOURCES.includes(id));
  if (!sourceCanonicalIds?.length) return [];
  const { min, max } = c.bounds;
  return [{ chunkId: c.chunkId, sourceCanonicalIds, bounds: {
    west: min[0], east: max[0], south: min[1], north: max[1], bottomH: min[2], topH: max[2],
  } }];
});
const other = scopes.map(s => s.bounds);
const grid = createTerrainGrid({ samples });
const sites: { east: number; north: number; height: number }[] = [];
for (let north = 130; north <= 240; north++) for (let east = 23; east <= 77; east++) {
  if (isMirrorLakeIce(east, north)) sites.push({ east, north, height: grid.heightAt(east, north) });
}

test('all original 1m ice vertices already exist in detailed town V at H10, without a second lake mesh', () => {
  const seen = new Set<string>();
  for (const west of [0, 64]) for (const south of [128, 192]) {
    const data = buildLegacyTownGroundTile(samples, { west, east: west + 64, south, north: south + 64 }, true);
    for (const i of new Set(data.indices)) {
      const e = data.positions[3 * i] + west, n = south - data.positions[3 * i + 2];
      if (!isMirrorLakeIce(e, n)) continue;
      assert.equal(data.positions[3 * i + 1], mirrorLake.height);
      assert.equal(samples.surfaces[n * grid.gridWidth + e], 4);
      assert.equal(data.snow[i], 0);
      assert(data.colors[i * 4 + 2] > data.colors[i * 4]);
      seen.add(e + ',' + n);
    }
  }
  assert.equal(seen.size, 4585);
  assert(sites.every(p => seen.has(p.east + ',' + p.north)));
});

test('only the 587 ownerless grid points receive S, excluding original sidecars, approach and island', () => {
  const selected = includeMirrorIceEdge(registry);
  const owner = selected.chunks.find(c => c.chunkId === mirrorEdgeOwner)!;
  const original = town.find(c => c.chunkId === mirrorEdgeOwner)!;
  assert.equal(owner.instances, original.instances);
  assert.equal(selected.sharedAssets, registry.sharedAssets);
  assert.deepEqual(seam.min.slice(0, 2), [0, 140]);
  assert.equal(seam.max[1], 220);
  const support = new SupportIndex();
  for (const chunk of town) for (const i of chunk.instances) {
    const uri = registry.sharedAssets![i.assetId].collision.uri;
    if (uri.startsWith('unresolved:')) continue;
    const path = uri.startsWith('/') ? 'runtime/' + uri.split('/').at(-1) : uri;
    const s = toSupportColliders(parseCollisionSidecar(json(legacy + path), i.assetId), i.instanceId, i.transform, { domainId: 'town' });
    for (const c of [...s.floors, ...s.blockers]) support.insert(c);
    for (const surface of s.surfaces) support.registerSurface(surface);
  }
  for (const scope of scopes) support.registerSurface(makeTerrain(scope));
  const street = scopes.find(s => s.chunkId === 'town-street')!.bounds;
  const ready = (east: number, north: number) => !other.some(b => east >= b.west && east <= b.east && north >= b.south && north <= b.north);
  const query = (east: number, north: number) => support.query({ east, north, heightH: 10.4, maxDrop: .8, domainId: 'town' });
  const gap = sites.filter(({ east, north }) => ready(east, north) &&
    !(east > seam.max[0] && east < street.west && north >= seam.min[1] && north <= seam.max[1]));
  assert.equal(gap.length, 626);
  const missing = gap.filter(p => !query(p.east, p.north));
  assert.equal(missing.length, 587);
  let mounted = false;
  const edge = originalMirrorIceEdge(makeTerrain, other, () => mounted);
  assert(!edge.sample(50, 230));
  mounted = true;
  const allowed = new Set(missing.map(p => p.east + ',' + p.north));
  for (const p of sites) assert.equal(!!edge.sample(p.east, p.north), allowed.has(p.east + ',' + p.north));
  for (const [e, n] of [[58.885, 225], [50, 140], [50, 220], [50, 205], [50, 130], [50, 240]]) assert(!edge.sample(e, n));
  const release = support.registerSurface(edge);
  for (const p of missing) {
    const hit = query(p.east, p.north);
    assert.equal(hit?.chunkId, mirrorEdgeOwner);
    assert.equal(hit?.topH, p.height);
    assert(p.east >= owner.bounds.min[0] && p.east <= owner.bounds.max[0] && p.north >= owner.bounds.min[1] && p.north <= owner.bounds.max[1]);
  }
  release();
  assert(!query(50, 230) && !query(50, 135));
});

test('original mounted Node policy accepts both caps at the same height and the approach in both directions', { timeout: 240000 }, async () => {
  const now = Date.now;
  const scene = await createMountedPresenceCablePolicy({ authority: createCableLineAuthority(now), now, dawnEpoch: now() - 1000, candidateRearConnector: true });
  try {
    const edge = originalMirrorIceEdge(makeTerrain, other, () => true);
    const motion = scene.mountedGuestMotion;
    for (const p of sites) if (edge.sample(p.east, p.north)) assert(motion.supportsStep('town', p, p, 0));
    const foot = (north: number) => ({ east: 50, north, height: grid.heightAt(50, north) });
    for (const [start, end] of [[139, 133], [219, 235]]) {
      const step = Math.sign(end - start);
      for (let n = start; n !== end; n += step) {
        assert(motion.supportsStep('town', foot(n), foot(n + step), .2));
        assert(motion.supportsStep('town', foot(n + step), foot(n), .2));
      }
    }
    assert(!motion.supportsStep('town', foot(230), { ...foot(230), height: 11 }, .2));
  } finally { scene.dispose?.(); }
});
