import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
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
  f.chunkA.frameId = 'tower-frame'; f.chunkA.roomId = 'upper-room'; f.chunkA.layerId = 'L2';
  f.chunkA.portals = [{ id: 'tower-to-sky', toDomain: 'sky', radius: 1.5,
    source: { position: [1, 2, 3], frameId: 'tower-frame', roomId: 'upper-room', layerId: 'L2' },
    target: { position: [10, 20, 30], frameId: 'sky-frame', roomId: 'landing', layerId: 'upper' } }];
  const registry = buildCompiledRegistry([f.chunkA, f.chunkB], {
    assetRoot: f.temp, publicRoot: f.publicRoot, sidecarRoot: f.sidecarRoot, sidecarBaseUrl: '/c-collision/',
  });
  assert.deepEqual(Object.keys(registry.sharedAssets), ['uw.fixture.shared']);
  assert.equal(registry.chunks[0].assets, undefined);
  assert.deepEqual(registry.chunks.map((c) => c.assetIds), [['uw.fixture.shared'], ['uw.fixture.shared']]);
  assert.equal(registry.sharedAssetDigests['uw.fixture.shared'].length, 64);
  assert.equal(registry.sharedAssets['uw.fixture.shared'].visual.lods[0].byteLength,
    Buffer.byteLength('glTF fixture'), 'compiler records exact encoded visual resource bytes');
  assert.match(registry.sharedAssets['uw.fixture.shared'].visual.lods[0].sha256, /^[a-f\d]{64}$/,
    'compiler emits a per-LOD physical content hash');
  assert.equal(registry.sidecarBaseUrl, '/c-collision/');
  assert.deepEqual([registry.chunks[0].frameId, registry.chunks[0].roomId, registry.chunks[0].layerId],
    ['tower-frame', 'upper-room', 'L2'], 'compiled spatial scope survives metadata-only indexing');
  assert.deepEqual(registry.chunks[0].portals, f.chunkA.portals,
    'the compiler retains canonical source/target portal anchors and their spatial scope');
});

test('reviewed compile consumes exact V/S pins, rejects stale, incomplete or unresolved closure', (t)=>{
  const f=fixture();t.after(()=>rmSync(f.temp,{recursive:true,force:true}));
  const opts={assetRoot:f.temp,publicRoot:f.publicRoot,sidecarRoot:f.sidecarRoot,includeCollisionIntegrity:true};
  const initial=buildCompiledRegistry([f.chunkA,f.chunkB],opts);
  const asset=initial.sharedAssets['uw.fixture.shared'],v=asset.visual.lods[0],s=asset.collision;
  const reviewedResourcePins=new Map([[v.uri,{kind:'V',bytes:v.byteLength,sha256:v.sha256}],[s.uri,{kind:'S',bytes:s.byteLength,sha256:s.sha256}]]);
  const reviewed={...opts,reviewedResourcePins};
  assert.deepEqual(buildCompiledRegistry([f.chunkA,f.chunkB],reviewed),initial);
  assert.throws(()=>buildCompiledRegistry([f.chunkA],{...reviewed,includeCollisionIntegrity:false}),/requires exact collision integrity/);
  assert.throws(()=>buildCompiledRegistry([f.chunkA],{...reviewed,reviewedResourcePins:new Map([[v.uri,reviewedResourcePins.get(v.uri)]])}),/pin mismatch/);
  assert.throws(()=>buildCompiledRegistry([f.chunkA],{...reviewed,reviewedResourcePins:new Map([...reviewedResourcePins,['extra',reviewedResourcePins.get(v.uri)]])}),/unreferenced reviewed resource/);
  const unresolved=structuredClone(f.chunkA);unresolved.assets[0].collision={uri:'unresolved://fixture/decor',supportRequired:false};
  assert.throws(()=>buildCompiledRegistry([unresolved],reviewed),/unresolved S/);
  writeFileSync(join(f.sidecarRoot,'v2','shared.collider.json'),'{}');
  assert.throws(()=>buildCompiledRegistry([f.chunkA],reviewed),/pin mismatch/);
});
test('compiler rejects a junction escaping the actual public root',(t)=>{
  const f=fixture();t.after(()=>rmSync(f.temp,{recursive:true,force:true}));
  const outside=join(f.temp,'outside');mkdirSync(outside);writeFileSync(join(outside,'escape.glb'),'outside');
  symlinkSync(outside,join(f.publicRoot,'linked'),process.platform==='win32'?'junction':'dir');
  f.chunkA.assets[0].visual.lods[0].uri='/models/linked/escape.glb';
  assert.throws(()=>buildCompiledRegistry([f.chunkA],{assetRoot:f.temp,publicRoot:f.publicRoot,sidecarRoot:f.sidecarRoot}),/escapes canonical root/);
});

test('compiler rejects malformed portal anchors and radius', (t) => {
  const f = fixture(); t.after(() => rmSync(f.temp, { recursive: true, force: true }));
  f.chunkA.portals = [{ id: 'broken', toDomain: 'other', radius: 0,
    source: { position: [0, 0, Number.NaN] }, target: { position: [1, 2, 3] } }];
  assert.throws(() => buildCompiledRegistry([f.chunkA], {
    assetRoot: f.temp, publicRoot: f.publicRoot, sidecarRoot: f.sidecarRoot,
  }), /invalid chunk/);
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

test('compiler rejects owner and dependency-list conflicts across shared placements', (t) => {
  const owner = fixture((b) => { b.assets[0].owner = 'D/other-owner'; });
  t.after(() => rmSync(owner.temp, { recursive: true, force: true }));
  const options = { assetRoot: owner.temp, publicRoot: owner.publicRoot, sidecarRoot: owner.sidecarRoot };
  assert.throws(() => buildCompiledRegistry([owner.chunkA, owner.chunkB], options), /conflicting shared asset/,
    'owner is immutable for one assetId');

  const deps = fixture();
  t.after(() => rmSync(deps.temp, { recursive: true, force: true }));
  const dependency = structuredClone(deps.chunkA.assets[0]);
  dependency.assetId = 'uw.fixture.dependency';
  dependency.revision = 'dependency-r1';
  dependency.dependencies = [];
  deps.chunkA.assets.push(structuredClone(dependency));
  deps.chunkB.assets.push(structuredClone(dependency));
  deps.chunkA.assets[0].dependencies = [];
  deps.chunkB.assets[0].dependencies = ['uw.fixture.dependency'];
  assert.throws(() => buildCompiledRegistry([deps.chunkA, deps.chunkB], {
    assetRoot: deps.temp, publicRoot: deps.publicRoot, sidecarRoot: deps.sidecarRoot,
  }), /conflicting shared asset/,
  'a valid cross-chunk dependency-list change cannot be accepted as an identical shared asset');
});

test('compiler hashes canonical dependency closure and fails missing/cyclic dependency graphs', (t) => {
  const f = fixture(); t.after(() => rmSync(f.temp, { recursive: true, force: true }));
  const dep = structuredClone(f.chunkA.assets[0]);
  dep.assetId = 'uw.fixture.dependency'; dep.revision = 'dep-r1'; dep.dependencies = [];
  f.chunkA.assets.push(dep);
  f.chunkB.assets.push(structuredClone(dep));
  f.chunkA.assets[0].dependencies = ['uw.fixture.dependency'];
  f.chunkB.assets[0].dependencies = ['uw.fixture.dependency'];
  const options = { assetRoot: f.temp, publicRoot: f.publicRoot, sidecarRoot: f.sidecarRoot };
  const forward = buildCompiledRegistry([f.chunkA, f.chunkB], options);
  f.chunkB.assets[0].dependencies = ['uw.fixture.dependency'];
  const reordered = buildCompiledRegistry([f.chunkB, f.chunkA], options);
  assert.deepEqual(reordered.sharedAssetDigests, forward.sharedAssetDigests,
    'chunk order does not alter canonical asset/dependency identity');
  assert.equal(JSON.stringify(reordered), JSON.stringify(forward),
    'the entire serialized registry is byte-order deterministic for reordered chunks');
  assert.equal(forward.sharedAssets['uw.fixture.shared'].dependencies[0], 'uw.fixture.dependency');

  const missing = structuredClone(f.chunkA);
  missing.assets[0].dependencies = ['uw.fixture.missing'];
  assert.throws(() => buildCompiledRegistry([missing], options), /unresolved registry dependency/);

  const cyclicA = structuredClone(f.chunkA), cyclicB = structuredClone(f.chunkB);
  cyclicA.assets[0].dependencies = ['uw.fixture.dependency'];
  cyclicA.assets[1].dependencies = ['uw.fixture.shared'];
  cyclicB.assets[0].dependencies = ['uw.fixture.dependency'];
  cyclicB.assets[1].dependencies = ['uw.fixture.shared'];
  assert.throws(() => buildCompiledRegistry([cyclicA, cyclicB], options), /dependency cycle/);
});
