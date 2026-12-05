import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildCompiledRegistry } from '../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';

const sourceRoot = 'D:/computer learning/game_exe/kuanian/.worktrees/window-b/assets-source/world-v4/legacy';
const baseChunk = JSON.parse(readFileSync(`${sourceRoot}/town-landmark.chunk.json`, 'utf8'));

function fixture(tweak = () => {}) {
  const temp = mkdtempSync(join(tmpdir(), 'uw4-compiler-'));
  const publicRoot = join(temp, 'public', 'models');
  const sidecarRoot = join(temp, 'sidecars');
  mkdirSync(join(publicRoot, 'world-v4', 'fixture'), { recursive: true });
  mkdirSync(join(sidecarRoot, 'v2'), { recursive: true });
  writeFileSync(join(publicRoot, 'world-v4', 'fixture', 'shared.glb'), Buffer.from('glTF fixture'));
  writeFileSync(join(sidecarRoot, 'v2', 'shared.collider.json'), JSON.stringify({ schemaVersion: 2 }));
  const chunkA = structuredClone(baseChunk);
  chunkA.chunkId = 'fixture-a';
  chunkA.domainId = 'fixture-domain';
  chunkA.assets = [structuredClone(baseChunk.assets[0])];
  chunkA.assets[0].assetId = 'uw.fixture.shared';
  chunkA.assets[0].revision = 'r1';
  chunkA.assets[0].visual.lods = [{ level: 0, uri: '/models/world-v4/fixture/shared.glb' }];
  chunkA.assets[0].collision.uri = 'v2/shared.collider.json';
  chunkA.instances = [structuredClone(baseChunk.instances[0])];
  chunkA.instances[0].assetId = 'uw.fixture.shared';
  chunkA.instances[0].chunkId = 'fixture-a';
  chunkA.instances[0].domainId = 'fixture-domain';
  chunkA.instances[0].instanceId = 'fixture-a/instance-1';
  const chunkB = structuredClone(chunkA);
  chunkB.chunkId = 'fixture-b';
  chunkB.instances[0].chunkId = 'fixture-b';
  chunkB.instances[0].instanceId = 'fixture-b/instance-1';
  tweak(chunkB);
  return { temp, publicRoot, sidecarRoot, chunkA, chunkB };
}

test('compiler deduplicates identical shared definitions and resolves independent roots', (t) => {
  const f = fixture(); t.after(() => rmSync(f.temp, { recursive: true, force: true }));
  const registry = buildCompiledRegistry([f.chunkA, f.chunkB], {
    assetRoot: f.temp, publicRoot: f.publicRoot, sidecarRoot: f.sidecarRoot, sidecarBaseUrl: '/c-collision/',
  });
  assert.deepEqual(Object.keys(registry.sharedAssets), ['uw.fixture.shared']);
  assert.equal(registry.chunks[0].assets, undefined);
  assert.deepEqual(registry.chunks.map((c) => c.assetIds), [['uw.fixture.shared'], ['uw.fixture.shared']]);
  assert.equal(registry.sharedAssetDigests['uw.fixture.shared'].length, 64);
  assert.equal(registry.sidecarBaseUrl, '/c-collision/');
});

test('compiler fails closed on mismatched shared revision and root escape, and fingerprints resource bytes', (t) => {
  const f = fixture((b) => { b.assets[0].revision = 'r2'; }); t.after(() => rmSync(f.temp, { recursive: true, force: true }));
  const options = { assetRoot: f.temp, publicRoot: f.publicRoot, sidecarRoot: f.sidecarRoot };
  assert.throws(() => buildCompiledRegistry([f.chunkA, f.chunkB], options), /conflicting shared asset/);
  const escape = structuredClone(f.chunkA); escape.assets[0].visual.lods[0].uri = '/models/..\\outside.glb';
  assert.throws(() => buildCompiledRegistry([escape], options), /unsafe resource URI|only safe/);
  const firstDigest = buildCompiledRegistry([f.chunkA], options).sharedAssetDigests['uw.fixture.shared'];
  writeFileSync(join(f.publicRoot, 'world-v4', 'fixture', 'shared.glb'), Buffer.from('mutated fixture'));
  const secondDigest = buildCompiledRegistry([f.chunkA], options).sharedAssetDigests['uw.fixture.shared'];
  assert.notEqual(firstDigest, secondDigest, 'resource-content hash participates in shared asset identity');
});
