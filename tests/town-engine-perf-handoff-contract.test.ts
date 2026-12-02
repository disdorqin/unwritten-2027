/** Contract tests for the wiring points named in the handoff document.
 *
 * The handoff tells the owning lanes exactly which objects they will receive
 * (`createAerialInstanceBatches()` in place of `createTownViewBatches()`,
 * `loadStaticPack()` for the offline packs, the lightmap sidecar, the impostor
 * manifest). Documents drift silently; these tests fail when the shapes the
 * host is told to depend on change without the document being updated.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  StaticDrawUsage,
} from './helpers/town-three-r183.ts';
import {createAerialInstanceBatches} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/aerial-instance-batches';
import {loadStaticPack} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-pack-loader';
import {
  LIGHTMAP_SCHEMA,
  packLightmapAtlas,
  validateLightmapSidecar,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/lightmap-atlas';

const PACKS = ['station-40m', 'station-80m', 'station-120m'] as const;

const readPack = (name: string) => {
  const buffer = readFileSync(`assets-source/static-packs/${name}.pack`);
  // The loader consumes a Uint8Array view; a pooled Buffer ArrayBuffer would
  // otherwise start at the wrong offset.
  return new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
};

const readManifest = (name: string) =>
  JSON.parse(readFileSync(`assets-source/static-packs/${name}.manifest.json`, 'utf8')) as {
    revision: string;
    stats: {chunks: number; draws: number; triangles: number; vertices: number};
  };

test('createAerialInstanceBatches exposes the host contract and a repeat update uploads nothing', () => {
  const root = new Group();
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial({color: 0x336699});
  const mesh = new InstancedMesh(geometry, material, 3);
  for (let index = 0; index < 3; index += 1) {
    mesh.setMatrixAt(index, mesh.matrix.clone().makeTranslation(index * 2, 0, 0));
  }
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  mesh.computeBoundingSphere();
  root.add(mesh);

  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 12, 24);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);

  const batches = createAerialInstanceBatches();
  assert.equal(typeof batches.update, 'function', 'handoff A depends on update()');
  assert.equal(typeof batches.warm, 'function', 'viewer.ts:4610 calls warm()');
  assert.ok(batches.group instanceof Group, 'viewer.ts:504 adds viewBatches.group');

  batches.warm([root]);
  batches.update(true, camera, [root]);
  const first = batches.stats();
  assert.equal(first.builds, 1, 'one visible stream should build one proxy');
  assert.equal(batches.group.children.length, 1);

  batches.update(true, camera, [root]);
  const second = batches.stats();
  assert.equal(second.uploads, first.uploads, 'an unchanged camera must not upload again');
  assert.equal(second.builds, first.builds, 'an unchanged camera must not rebuild');

  batches.dispose();
});

test('every exported radius pack decodes to the manifest revision and stats', () => {
  for (const name of PACKS) {
    assert.ok(existsSync(`assets-source/static-packs/${name}.pack`), `missing ${name}.pack`);
    const manifest = readManifest(name);
    const loaded = loadStaticPack(readPack(name));
    try {
      assert.equal(loaded.stats.revision, manifest.revision, `${name} revision`);
      assert.equal(loaded.stats.chunks, manifest.stats.chunks, `${name} chunks`);
      assert.equal(loaded.stats.draws, manifest.stats.draws, `${name} draws`);
      assert.equal(loaded.stats.triangles, manifest.stats.triangles, `${name} triangles`);
      assert.equal(loaded.meshes.length, manifest.stats.chunks, `${name} meshes`);
      assert.ok(loaded.group instanceof Group, `${name} group`);
    } finally {
      loaded.dispose();
    }
  }
});

test('loadStaticPack honours a host material override and never disposes it', () => {
  const override = new MeshBasicMaterial({color: 0xff0000});
  let calls = 0;
  let usedByMeshes = 0;
  const loaded = loadStaticPack(readPack('station-40m'), {
    materialFor: () => {
      calls += 1;
      return override;
    },
  });
  for (const mesh of loaded.meshes) if (mesh.material === override) usedByMeshes += 1;
  assert.ok(calls >= 1, 'materialFor should be consulted');
  assert.ok(usedByMeshes >= 1, 'override material should reach the meshes');
  loaded.dispose();
  assert.equal(override.color.getHex(), 0xff0000, 'a host-owned material must survive dispose()');
});

test('the lightmap sidecar keeps the axis and validates axis drift', () => {
  const plan = packLightmapAtlas(
    [
      {id: 'floor', width: 157, height: 157, axis: 'y'},
      {id: 'wall-north', width: 157, height: 73, axis: 'z', flipped: true},
      {id: 'ceiling', width: 157, height: 157, axis: 'y'},
    ],
    512,
    2,
  );
  assert.equal(plan.placements.length, 3);
  assert.deepEqual(plan.overflow, []);

  const sidecar = {
    schema: LIGHTMAP_SCHEMA,
    atlasSize: 512,
    padding: 2,
    texelsPerMetre: 24,
    rooms: ['lobby'],
    revision: 'lobby-rev-1',
    placements: plan.placements.map((placement) => ({
      id: placement.id,
      room: 'lobby',
      revision: 'lobby-rev-1',
      axis: placement.axis,
      flipped: placement.flipped,
      x: placement.x,
      y: placement.y,
      width: placement.width,
      height: placement.height,
    })),
  };
  assert.deepEqual(validateLightmapSidecar(sidecar), []);

  const drifted = {
    ...sidecar,
    placements: sidecar.placements.map((placement) => ({...placement, axis: 'q'})),
  };
  const problems = validateLightmapSidecar(drifted);
  assert.ok(problems.some((problem) => problem.includes('axis')), `expected an axis problem, got ${problems.join('; ')}`);
});

test('loadStaticPack rejects tampered and truncated pack bytes', () => {
  const bytes = readPack('station-40m');

  const badMagic = bytes.slice();
  badMagic[0] = 0x00;
  assert.throws(() => loadStaticPack(badMagic), /magic is not TWPK/);

  assert.throws(() => loadStaticPack(bytes.slice(0, 40)), /overruns buffer/);

  const badVersion = bytes.slice();
  badVersion[4] = 0xff;
  badVersion[5] = 0xff;
  assert.throws(() => loadStaticPack(badVersion), /unsupported version/);
});

test('the shipped impostor manifest still declares what the field and planner read', () => {
  const path = 'assets-source/impostor/front-ridge/manifest.json';
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
    prototypes: {
      key: string;
      columns: number;
      tileSize: number;
      atlasWidth: number;
      atlasHeight: number;
      atlasFile: string;
      atlasRevision: string;
      alphaCutoff: number;
      elevations: readonly number[];
      bounds: {minX: number; maxX: number; minY: number; maxY: number};
      coverage: readonly number[];
    }[];
  };
  assert.equal(manifest.prototypes.length, 3);
  for (const prototype of manifest.prototypes) {
    assert.ok(prototype.key.length > 0);
    assert.equal(prototype.columns, 8, `${prototype.key} columns`);
    assert.equal(prototype.tileSize, 128, `${prototype.key} tile size`);
    assert.equal(prototype.atlasWidth, prototype.columns * prototype.tileSize);
    assert.equal(prototype.atlasHeight, prototype.tileSize * prototype.elevations.length);
    assert.ok(prototype.alphaCutoff > 0 && prototype.alphaCutoff < 1);
    assert.ok(prototype.bounds.maxY > prototype.bounds.minY);
    assert.equal(prototype.coverage.length, prototype.columns * prototype.elevations.length);
    assert.ok(prototype.coverage.every((value) => value > 0), `${prototype.key} has an empty frame`);
    assert.ok(existsSync(`assets-source/impostor/front-ridge/${prototype.atlasFile}`), `missing atlas ${prototype.atlasFile}`);
    assert.match(prototype.atlasRevision, /^[0-9a-f]{8}$/);
  }
});
