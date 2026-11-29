import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {Group, LinearFilter, Texture} from 'three';
import {ImpostorField} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/impostor-render';
import type {ImpostorCandidate, ImpostorManifest, ImpostorPrototype} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';
import {
  IMPOSTOR_LOD_RULES,
  chooseImpostorRepresentation,
  impostorDirectionIndex,
  impostorElevationIndex,
  impostorPrototypeBytes,
  impostorTileIndex,
  planImpostorInstances,
  planImpostorMemory,
  projectedHeightPx,
  validateImpostorManifest,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';

const ATLAS_DIR = join('assets-source', 'impostor', 'front-ridge');

function prototype(overrides: Partial<ImpostorPrototype> = {}): ImpostorPrototype {
  return {
    key: 'front-ridge-pine',
    domainId: 'front-ridge',
    spaceId: 'front-ridge/south-face',
    sourceRevision: 'front-ridge-vegetation.ts@abcdef123456',
    atlasFile: 'front-ridge-pine.png',
    atlasRevision: 'deadbeef',
    atlasWidth: 1024,
    atlasHeight: 128,
    tileSize: 128,
    columns: 8,
    elevations: [0],
    pivot: {x: 0, y: 0, z: 0},
    bounds: {minX: -1.9, minY: 0, minZ: -1.9, maxX: 1.9, maxY: 9.2, maxZ: 1.9},
    alphaCutoff: 0.5,
    lighting: 'view-aligned-neutral',
    colorSpace: 'srgb',
    memoryBytes: 1024 * 128 * 4 * 4 / 3,
    coverage: Array.from({length: 8}, () => 0.2),
    ...overrides,
  };
}

function manifest(prototypes: ImpostorPrototype[]): ImpostorManifest {
  return {
    schema: 'town-engine-perf/impostor-manifest@1',
    version: 1,
    generatedAt: new Date(0).toISOString(),
    generator: 'test',
    prototypes,
  };
}

function candidate(key: string, distance: number, overrides: Partial<ImpostorCandidate> = {}): ImpostorCandidate {
  return {
    key,
    prototypeKey: 'front-ridge-pine',
    x: distance,
    y: 0,
    z: 0,
    scale: 1,
    height: 9.2,
    ...overrides,
  };
}

const camera = {x: 0, y: 0, z: 0, fovYRadians: Math.PI / 3, viewportHeightPx: 1080};

describe('impostor manifest', () => {
  it('accepts a well formed prototype and rejects broken atlas geometry', () => {
    assert.deepEqual(validateImpostorManifest(manifest([prototype()])), []);
    const bad = validateImpostorManifest(manifest([
      prototype(),
      prototype({key: 'bad-width', atlasWidth: 1000}),
      prototype({key: 'bad-elevations', elevations: []}),
      prototype({key: 'bad-coverage', coverage: [0.2]}),
      prototype({key: 'bad-sun', lighting: 'baked-sun' as ImpostorPrototype['lighting']}),
    ]));
    const fields = bad.map((problem) => `${problem.key}:${problem.field}`);
    assert.ok(fields.includes('bad-width:atlasWidth'));
    assert.ok(fields.includes('bad-elevations:elevations'));
    assert.ok(fields.includes('bad-coverage:coverage'));
    assert.ok(fields.includes('bad-sun:lighting'));
    assert.ok(fields.includes(':version') === false);
  });

  it('rejects duplicate keys and non ascending elevations', () => {
    const problems = validateImpostorManifest(manifest([
      prototype(),
      prototype(),
      prototype({key: 'rows', elevations: [30, 0]}),
    ]));
    assert.ok(problems.some((problem) => problem.field === 'key' && problem.problem === 'duplicate'));
    assert.ok(problems.some((problem) => problem.key === 'rows' && problem.field === 'elevations'));
  });

  it('computes atlas bytes and tile indices row-major', () => {
    const pine = prototype();
    assert.equal(impostorPrototypeBytes(pine), Math.round(1024 * 128 * 4 * (4 / 3)));
    assert.equal(impostorTileIndex(pine, 0, 0), 0);
    assert.equal(impostorTileIndex(pine, 7, 0), 7);
    assert.equal(impostorTileIndex(pine, 8, 0), 0);
    assert.equal(impostorTileIndex(pine, -1, 0), 7);
    const threeRows = prototype({elevations: [-30, 0, 30]});
    assert.equal(impostorTileIndex(threeRows, 2, 2), 18);
  });

  it('projects height to screen pixels from fov, distance and viewport', () => {
    const px = projectedHeightPx({height: 10, distance: 100, fovYRadians: Math.PI / 3, viewportHeightPx: 1080});
    assert.ok(Math.abs(px - 10800 / (2 * 100 * Math.tan(Math.PI / 6))) < 1e-9);
    assert.equal(projectedHeightPx({height: 0, distance: 100, fovYRadians: Math.PI / 3, viewportHeightPx: 1080}), 0);
    assert.equal(projectedHeightPx({height: 10, distance: 0, fovYRadians: Math.PI / 3, viewportHeightPx: 1080}), 0);
  });

  it('keeps the previous representation inside the hysteresis band', () => {
    assert.equal(IMPOSTOR_LOD_RULES.impostorPx, 32);
    assert.equal(IMPOSTOR_LOD_RULES.hysteresis, 0.2);
    assert.equal(chooseImpostorRepresentation(null, 40).representation, 'full');
    assert.equal(chooseImpostorRepresentation(null, 20).representation, 'impostor');
    assert.equal(chooseImpostorRepresentation('full', 31).representation, 'impostor');
    const held = chooseImpostorRepresentation('full', 35);
    assert.equal(held.representation, 'full');
    assert.equal(held.heldByHysteresis, true);
    const still = chooseImpostorRepresentation('impostor', 36);
    assert.equal(still.representation, 'impostor');
    assert.equal(still.heldByHysteresis, true);
    assert.equal(chooseImpostorRepresentation('impostor', 39).representation, 'full');
  });

  it('maps azimuth and elevation to nearest tiles', () => {
    assert.equal(impostorDirectionIndex(0, 8), 0);
    assert.equal(impostorDirectionIndex(Math.PI / 4, 8), 1);
    assert.equal(impostorDirectionIndex(-Math.PI / 4, 8), 7);
    assert.equal(impostorDirectionIndex(Math.PI * 2, 8), 0);
    assert.equal(impostorElevationIndex([-30, 0, 30], -24), 0);
    assert.equal(impostorElevationIndex([-30, 0, 30], 4), 1);
    assert.equal(impostorElevationIndex([], 12), 0);
  });

  it('plans instances by screen size, exempts interactive objects and respects budget', () => {
    const pine = prototype();
    const plan = planImpostorInstances({
      candidates: [
        candidate('near', 20),
        candidate('mid', 300),
        candidate('far', 400),
        candidate('exempt', 400, {exempt: true}),
        candidate('unknown', 400, {prototypeKey: 'nope'}),
      ],
      prototypes: [pine],
      camera,
      maxInstances: 1,
    });
    assert.equal(plan.skippedExempt, 1);
    assert.equal(plan.skippedUnknownPrototype, 1);
    assert.equal(plan.skippedTooNear, 1);
    assert.equal(plan.instances.length, 1);
    assert.equal(plan.skippedBudget, 1);
    assert.equal(plan.instances[0]!.key, 'mid');
    assert.equal(plan.instances[0]!.tile, 2);
    assert.equal(plan.byPrototype['front-ridge-pine'], 1);
    assert.ok(plan.estimatedBytes > 0);
  });

  it('keeps impostor instances when the previous representation is impostor', () => {
    const previous = new Map([['mid', 'impostor'] as const]);
    const plan = planImpostorInstances({
      candidates: [candidate('mid', 300)],
      prototypes: [prototype()],
      camera,
      previous,
      maxInstances: 4,
    });
    assert.equal(plan.instances.length, 1);
    const back = planImpostorInstances({
      candidates: [candidate('mid', 300)],
      prototypes: [prototype()],
      camera: {...camera, x: 280},
      previous,
      maxInstances: 4,
    });
    assert.equal(back.instances.length, 0);
  });

  it('refuses atlases over the device texture or memory budget', () => {
    const plan = planImpostorMemory({
      prototypes: [prototype(), prototype({key: 'big', atlasWidth: 8192, atlasHeight: 64, columns: 64})],
      maxBytes: 10,
      maxTextureSize: 4096,
    });
    assert.deepEqual(plan.load, []);
    assert.ok(plan.skip.some((skip) => skip.reason === 'memory-budget'));
    assert.ok(plan.skip.some((skip) => skip.reason === 'texture-size'));
  });

  it('loads the real baked manifest and checks the PNG headers on disk', () => {
    const manifestPath = join(ATLAS_DIR, 'manifest.json');
    assert.ok(statSync(manifestPath).isFile());
    const baked = JSON.parse(readFileSync(manifestPath, 'utf8')) as ImpostorManifest;
    assert.deepEqual(validateImpostorManifest(baked), []);
    assert.equal(baked.prototypes.length, 3);
    for (const entry of baked.prototypes) {
      const buffer = readFileSync(join(ATLAS_DIR, entry.atlasFile));
      assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(buffer.readUInt32BE(16), entry.atlasWidth);
      assert.equal(buffer.readUInt32BE(20), entry.atlasHeight);
      assert.ok(entry.sourceRevision.startsWith('front-ridge-vegetation.ts@'));
      assert.ok(entry.coverage.every((value) => value > 0.01 && value <= 1));
      assert.equal(entry.lighting, 'view-aligned-neutral');
    }
  });
});

describe('impostor field adapter', () => {
  const fakeTexture = (): Texture => ({
    isTexture: true,
    dispose: () => undefined,
    colorSpace: null,
    generateMipmaps: false,
    minFilter: 0,
    magFilter: 0,
    anisotropy: 1,
  } as unknown as Texture);

  it('samples the dilated base level so distant silhouettes survive alphaTest', async () => {
    const texture = fakeTexture();
    const field = new ImpostorField({
      prototypes: [prototype()],
      loadTexture: async () => texture,
      maxInstances: 4,
    });
    await field.ready();
    // Mipmapped minification averages a 9px tree below alphaTest, so the
    // adapter keeps the baked 2px dilation and samples the base level.
    assert.equal(texture.generateMipmaps, false);
    assert.equal(texture.minFilter, LinearFilter);
    assert.equal(texture.magFilter, LinearFilter);
    field.dispose();
  });

  it('updates instanced planes, then writes nothing when nothing changed', async () => {
    const parent = new Group();
    const field = new ImpostorField({
      prototypes: [prototype()],
      loadTexture: async () => fakeTexture(),
      parent,
      maxInstances: 16,
    });
    await field.ready();
    assert.equal(field.getStats().loadedPrototypes, 1);

    const far = {position: {x: 0, y: 3, z: 0}, fov: 60, viewportHeightPx: 1080};
    const entries = [
      candidate('a', 300),
      candidate('b', 320),
      candidate('c', 340),
    ];
    const first = field.update(far, entries);
    assert.equal(first.plan.instances.length, 3);
    assert.equal(first.showImpostor.length, 3);
    assert.equal(field.getStats().instances, 3);
    assert.equal(field.getStats().draws, 1);
    assert.equal(field.getStats().matrixWrites, 3);
    assert.equal(field.getStats().tileWrites, 3);
    assert.equal(field.getStats().uploads, 2);

    const second = field.update(far, entries);
    assert.equal(second.showImpostor.length, 0);
    assert.equal(field.getStats().matrixWrites, 0);
    assert.equal(field.getStats().tileWrites, 0);
    assert.equal(field.getStats().uploads, 2);

    const close = {position: {x: 316, y: 3, z: 0}, fov: 60, viewportHeightPx: 1080};
    const third = field.update(close, entries);
    assert.equal(third.showMesh.length, 3);
    assert.equal(field.getStats().instances, 0);
    assert.equal(field.getStats().draws, 0);
    field.dispose();
    assert.equal(parent.children.length, 0);
  });

  it('falls back to 3D when an atlas fails or exceeds the texture cap', async () => {
    const field = new ImpostorField({
      prototypes: [prototype(), prototype({key: 'huge', atlasWidth: 8192, atlasHeight: 64, columns: 64})],
      loadTexture: async (entry) => {
        if (entry.key === 'huge') throw new Error('texture too big');
        return fakeTexture();
      },
      maxTextureSize: 4096,
    });
    await field.ready();
    const stats = field.getStats();
    assert.equal(stats.loadedPrototypes, 1);
    assert.deepEqual(stats.failedPrototypes.sort(), ['huge']);
    const update = field.update(
      {position: {x: 0, y: 3, z: 0}, fov: 60, viewportHeightPx: 1080},
      [candidate('a', 300)],
    );
    assert.equal(update.plan.instances.length, 1);
    field.dispose();
  });
});
