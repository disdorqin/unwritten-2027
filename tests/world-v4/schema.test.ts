import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateChunk, validateWorld } from '../../src/shared/world-v4/validate';
import { enToRender, renderToEn, yawDegToQuat, makeAssetId, isNormalized } from '../../src/shared/world-v4/coordinates';
import type { ChunkManifest, WorldManifest } from '../../src/shared/world-v4/schema';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
function load(name: string): ChunkManifest {
  return JSON.parse(readFileSync(join(fixtures, name), 'utf8')) as ChunkManifest;
}

test('world-v4 coordinate mapping is E/N/H -> X=E,Y=H,Z=-N and invertible', () => {
  assert.deepEqual(enToRender([10, 20, 30]), [10, 30, -20]);
  assert.deepEqual(renderToEn([10, 30, -20]), [10, 20, 30]);
  const p: [number, number, number] = [3, -7, 15];
  assert.deepEqual(renderToEn(enToRender(p)), p);
});

test('yaw conversion produces normalized quaternion', () => {
  for (const yaw of [0, 45, 90, 180, -30]) assert.ok(isNormalized(yawDegToQuat(yaw)));
});

test('stable asset id is deterministic and lowercase', () => {
  assert.equal(makeAssetId('Underground', 'U1.Camp', 'Bunk', 1), 'uw.underground.u1.camp.bunk.01');
});

test('all three fixtures validate clean', () => {
  for (const name of ['static-floor.chunk.json', 'repeated-forest.chunk.json', 'dynamic-door.chunk.json']) {
    const r = validateChunk(load(name));
    assert.equal(r.ok, true, `${name}: ${JSON.stringify(r.errors)}`);
  }
});

test('world manifest over all fixtures is consistent', () => {
  const chunks = ['static-floor.chunk.json', 'repeated-forest.chunk.json', 'dynamic-door.chunk.json'].map(load);
  const world: WorldManifest = {
    schemaVersion: 1,
    worldId: 'uw.world-v4.test',
    domains: [{ domainId: 'town', legacyDomainId: 'town', chunks: chunks.map((c) => c.chunkId) }],
  };
  const r = validateWorld(world, chunks);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.stats.assets, 3);
  assert.equal(r.stats.instances, 5);
});

test('validator rejects non-normalized rotation, missing asset ref, non-positive scale', () => {
  const bad = load('static-floor.chunk.json');
  bad.assets = [];
  bad.instances[0].transform.rotation = [0, 0, 0, 2];
  bad.instances[0].transform.scale = [-1, 1, 1];
  const r = validateChunk(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.message.includes('not normalized')));
  assert.ok(r.errors.some((e) => e.message.includes('missing assetId')));
  assert.ok(r.errors.some((e) => e.message.includes('non-positive scale')));
});

test('validator rejects dependency cycle', () => {
  const chunk = load('static-floor.chunk.json');
  const a = chunk.assets[0];
  const b = structuredClone(a);
  b.assetId = 'uw.legacy.town.plaza.wall.01';
  b.dependencies = [a.assetId];
  a.dependencies = [b.assetId];
  chunk.assets = [a, b];
  const r = validateChunk(chunk);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.message.includes('cycle')));
});

test('validator accepts optional placement room/layer scope and rejects empty scope ids', () => {
  const chunk = load('static-floor.chunk.json');
  chunk.instances[0]!.roomId = 'tavern/main-room';
  chunk.instances[0]!.layerId = 'ground';
  assert.equal(validateChunk(chunk).ok, true);
  chunk.instances[0]!.roomId = '  ';
  const invalid = validateChunk(chunk);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((e) => e.path.endsWith('.roomId')));
});
