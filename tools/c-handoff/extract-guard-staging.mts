/** node --import tsx tools/c-handoff/extract-guard-staging.mts [--write]
 * Capture the always-visible staging objects of the two 3.6 posts. The
 * villagers, embers and footprints belong to a separate duty lifecycle. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Group, InstancedMesh, MeshStandardMaterial } from 'three';
import { createTerrainGrid, worldBounds } from '../voxel-tavern/town-blockout/terrain';
import { mountWestCraterRoad } from '../voxel-tavern/town-blockout/town-za22-crater-road';
import { za22CloudSurfaceAt } from '../voxel-tavern/town-blockout/town-za22-cloud-route';
import { mountZa29GuardPost } from '../voxel-tavern/town-blockout/town-za29-guard-scenes';
import { loadOriginalFrontRidgeConnector } from '../../src/client/engine/world/original-front-ridge-connector';

const source = 'dbd2c6e018a0fa989d333f3818a748050cdfc37b';
const target = 'src/client/engine/world/original-guard-staging.json';
execFileSync('git', ['diff', '--exit-code', '--quiet', source, '--',
  ...['terrain', 'town-za22-crater-road', 'town-za29-guard-scenes'].map(n => 'tools/voxel-tavern/town-blockout/' + n + '.ts')]);

const grid = createTerrainGrid();
const road = mountWestCraterRoad(worldBounds.depth, n => grid.groundHeightAt(0, n), { za34DistantPaletteCandidate: true });
const front = await loadOriginalFrontRidgeConnector({
  fetchBytes: async uri => Uint8Array.from(readFileSync('public' + uri.split('?')[0])).buffer,
});
const west = mountZa29GuardPost(road.group, 'crater', road.heightAt);
// N664.85 is on the approach, south of both the old cloud gate and the
// current N668 handoff. The current runtime source and original apron agree.
const north = mountZa29GuardPost(new Group(), 'mountain', (e, n) =>
  za22CloudSurfaceAt(e, n, 0) ?? front.support.sample(e, n)?.heightH);
try {
  const { east, north: n, height } = north.anchors.emptyPost;
  assert.equal(za22CloudSurfaceAt(east, n, 0), height);
  assert.equal(front.support.sample(east, n)?.heightH, height);
  function capture(post: typeof west, kind: 'crater' | 'mountain') {
    const stage = post.group.getObjectByName('za29-' + kind + '-staging');
    assert(stage instanceof InstancedMesh && stage.visible && stage.count === 8 && stage.instanceColor);
    const { east, north, height } = post.anchors.emptyPost;
    assert.deepEqual(stage.position.toArray(), [east, height, -north]);
    const geometry = stage.geometry;
    assert(geometry.index && stage.material instanceof MeshStandardMaterial);
    const map = stage.material.map!.image as { width: number; height: number; data: Uint8Array };
    assert(map.width === 16 && map.height === 16);
    return {
      geometry: {
        positions: [...geometry.attributes.position.array], normals: [...geometry.attributes.normal.array],
        uv: [...geometry.attributes.uv.array], indices: [...geometry.index.array],
        grainRGBA: Buffer.from(map.data).toString('base64'),
      },
      site: {
        name: stage.name, east, north, height,
        matrices: [...stage.instanceMatrix.array], colors: [...stage.instanceColor.array],
      },
    };
  }
  const crater = capture(west, 'crater'), gate = capture(north, 'mountain');
  assert.deepEqual(crater.geometry, gate.geometry);
  const data = { source, ...gate.geometry, west: crater.site, mountain: gate.site };
  const encoded = JSON.stringify(data) + '\n';
  if (process.argv.includes('--write')) writeFileSync(target, encoded);
  else assert.equal(readFileSync(target, 'utf8').replaceAll('\r\n', '\n'), encoded);
  console.log({ source, west: west.anchors.emptyPost, mountain: north.anchors.emptyPost });
} finally {
  west.dispose();
  north.dispose();
}
