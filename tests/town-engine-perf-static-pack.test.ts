import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial} from './helpers/town-three-r183.ts';
import {compileStaticWorld} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-world-compiler.ts';
import {exportStaticPack, serializePackMaterial} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-pack-export.ts';
import {loadStaticPack} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/static-pack-loader.ts';
import {
  STATIC_PACK_SCHEMA,
  decodeStaticPack,
  encodeStaticPack,
  staticPackRevision,
  validateStaticPack,
  type StaticPack,
  type StaticPackChunk,
  type StaticPackManifest,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/static-pack.ts';

function chunk(overrides: Partial<StaticPackChunk> = {}): StaticPackChunk {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const colors = new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]);
  return {
    chunkId: 'demo-town/surface/room/0/0#0',
    materialKey: 'mat:MeshStandardMaterial:ffffff:1.000:0.000:0:1.000:0:0:0:1.000',
    layoutKey: 'layout:position:3:0,normal:3:0:idx1:morph0:g0:0:0:-1',
    positions,
    normals,
    colors,
    indices: new Uint32Array([0, 1, 2]),
    ...overrides,
  };
}

function pack(overrides: Partial<StaticPackManifest> = {}, chunks: readonly StaticPackChunk[] = [chunk()]): StaticPack {
  let offset = 0;
  const info = chunks.map((entry) => {
    const vertexCount = entry.positions.length / 3;
    const byteLength = vertexCount * 24 + (entry.colors ? vertexCount * 12 : 0) + entry.indices.length * 4;
    const result = {
      chunkId: entry.chunkId,
      materialKey: entry.materialKey,
      layoutKey: entry.layoutKey,
      vertexCount,
      triangleCount: entry.indices.length / 3,
      indexCount: entry.indices.length,
      hasColors: Boolean(entry.colors),
      byteOffset: offset,
      byteLength,
    };
    offset += byteLength;
    return result;
  });
  const triangles = info.reduce((total, entry) => total + entry.triangleCount, 0);
  const vertices = info.reduce((total, entry) => total + entry.vertexCount, 0);
  const manifest: StaticPackManifest = {
    schema: STATIC_PACK_SCHEMA,
    packId: 'demo',
    domainId: 'demo-town',
    revision: 'revision-1',
    source: {scene: 'unit-test', compiler: 'engine-perf/static-world-compiler', notes: []},
    chunks: info,
    materials: [
      {
        key: chunks[0]?.materialKey ?? 'mat:none',
        type: 'MeshStandardMaterial',
        color: 0xffffff,
        roughness: 1,
        metalness: 0,
        transparent: false,
        opacity: 1,
        side: 0,
        vertexColors: true,
        emissive: 0,
        emissiveIntensity: 1,
      },
    ],
    totalBytes: offset,
    stats: {chunks: info.length, draws: info.length, triangles, vertices},
    ...overrides,
  };
  return {manifest, chunks: [...chunks]};
}

test('encode/decode round trip preserves arrays, manifest and revision', () => {
  const source = pack();
  const bytes = encodeStaticPack(source);
  const decoded = decodeStaticPack(bytes);
  assert.equal(decoded.manifest.packId, 'demo');
  assert.equal(decoded.manifest.revision, 'revision-1');
  assert.deepEqual(Array.from(decoded.chunks[0].positions), Array.from(source.chunks[0].positions));
  assert.deepEqual(Array.from(decoded.chunks[0].indices), [0, 1, 2]);
  assert.equal(decoded.manifest.stats.triangles, 1);
  assert.equal(staticPackRevision(bytes), staticPackRevision(encodeStaticPack(source)));
  const changed = pack({}, [chunk({positions: new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0])})]);
  assert.notEqual(staticPackRevision(encodeStaticPack(changed)), staticPackRevision(bytes));
});

test('validation reports duplicate chunks, bad offsets and stat drift', () => {
  const source = pack();
  const duplicate = pack({}, [chunk(), chunk()]);
  assert.match(validateStaticPack({...duplicate.manifest, chunks: [duplicate.manifest.chunks[0], duplicate.manifest.chunks[0]]}, duplicate.chunks).join('\n'), /duplicate chunkId/);
  const gap = pack({}, [chunk()]);
  const gapManifest = {...gap.manifest, chunks: [{...gap.manifest.chunks[0], byteOffset: 8}]};
  assert.match(validateStaticPack(gapManifest, gap.chunks).join('\n'), /byteOffset/);
  const drift = {...source.manifest, stats: {...source.manifest.stats, triangles: 7}};
  assert.match(validateStaticPack(drift, source.chunks).join('\n'), /stats\.triangles/);
});

test('decode rejects truncated bytes and a bad schema version', () => {
  const bytes = encodeStaticPack(pack());
  assert.throws(() => decodeStaticPack(bytes.slice(0, bytes.length - 8)), /overruns buffer|truncated/);
  assert.throws(() => decodeStaticPack(bytes.slice(0, 2)), /buffer is too short|truncated|magic|header/);
  const wrongVersion = new Uint8Array(bytes);
  wrongVersion[4] = 9;
  wrongVersion[5] = 0;
  assert.throws(() => decodeStaticPack(wrongVersion), /version/);
});

test('loader builds meshes, restores material fields and disposes owned resources', () => {
  const bytes = encodeStaticPack(pack());
  const loaded = loadStaticPack(bytes);
  assert.equal(loaded.meshes.length, 1);
  assert.equal(loaded.stats.triangles, 1);
  assert.equal(loaded.stats.revision, 'revision-1');
  const mesh = loaded.meshes[0];
  assert.equal(mesh.geometry.getAttribute('position').count, 3);
  assert.ok(mesh.geometry.getIndex());
  const material = mesh.material as MeshStandardMaterial;
  assert.equal(material.vertexColors, true);
  assert.equal(material.color.getHex(), 0xffffff);
  let disposed = false;
  mesh.geometry.addEventListener('dispose', () => {
    disposed = true;
  });
  loaded.dispose();
  assert.equal(disposed, true);
});

test('loader override material is not disposed by the loaded pack', () => {
  const bytes = encodeStaticPack(pack());
  const override = new MeshStandardMaterial({color: 0xff00ff});
  let disposed = false;
  override.addEventListener('dispose', () => {
    disposed = true;
  });
  const loaded = loadStaticPack(bytes, {materialFor: () => override});
  assert.equal(loaded.meshes[0].material, override);
  loaded.dispose();
  assert.equal(disposed, false);
});

test('export packs merged batch, keeps instanced geometry live and is deterministic', () => {
  const root = new Group();
  const material = new MeshStandardMaterial({color: 0x808080});
  for (let index = 0; index < 2; index += 1) {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
    mesh.position.set(index * 3, 0.5, 0);
    mesh.name = `box-${index}`;
    root.add(mesh);
  }
  const shared = new BoxGeometry(1, 1, 1);
  for (let index = 0; index < 3; index += 1) {
    const crate = new Mesh(shared, material);
    crate.position.set(20 + index, 0.5, 0);
    crate.name = `crate-${index}`;
    root.add(crate);
  }
  const compile = compileStaticWorld({root, owner: 'pack-test', domainId: 'demo', spaceId: 'room', cellSize: 64, version: 'v1'});
  assert.equal(compile.report.instanceBatches, 1);
  const first = exportStaticPack({compile, packId: 'export-test', domainId: 'demo', scene: 'unit-test'});
  const second = exportStaticPack({compile, packId: 'export-test', domainId: 'demo', scene: 'unit-test'});
  assert.equal(first.revision, second.revision);
  assert.equal(first.skippedInstanced, 1);
  assert.equal(first.chunks, 1);
  assert.equal(first.manifest.stats.triangles, 24);
  const decoded = decodeStaticPack(first.buffer);
  assert.equal(decoded.manifest.source.scene, 'unit-test');
  assert.equal(decoded.chunks[0].indices.length / 3, 24);
  assert.equal(decoded.manifest.materials.length, 1);
});

test('material serialization is stable and reflects render state', () => {
  const material = new MeshStandardMaterial({color: 0x123456, roughness: 0.25, metalness: 0.5});
  const key = serializePackMaterial(material).key;
  assert.equal(serializePackMaterial(material).key, key);
  assert.match(key, /^mat:MeshStandardMaterial:123456:0\.250:0\.500:0:1\.000:0:0:0:1\.000$/);
  const transparent = new MeshStandardMaterial({color: 0x123456, transparent: true, opacity: 0.5});
  assert.notEqual(serializePackMaterial(transparent).key, key);
  assert.equal(serializePackMaterial(transparent).transparent, true);
});
