import assert from 'node:assert/strict';
import { exactPinnedJson } from '../../../src/server/c-p01-pinned-json.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, after } from 'node:test';
import { register } from 'tsx/esm/api';
const unregister = register(); after(() => unregister());
const { reconstructStableD13, loadWorldFamilies, selectWorldResourceScope, readScopedResource } = await import('../../../tools/asset-pipeline/export-legacy/q1/world-resource-selection.mjs');
const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const json = path => JSON.parse(read(path));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const out = 'assets-source/world-v4/legacy/q1/world-resources/';

test('D13 resource preparation replays the exact reviewed 704 selection and preserves source sealed defaults', () => {
  const base = json('assets-source/world-v4/review-d6-pre/d13-stable-selection-base.json');
  const chunks = reconstructStableD13();
  assert.equal(sha(JSON.stringify(chunks)), base.selectionDigest);
  assert.equal(chunks.length, 704);
  assert.equal(chunks.reduce((n, c) => n + c.instances.length, 0), 2537);
  const families = loadWorldFamilies();
  assert.equal(families.underground94.chunks.length, 94);
  assert.equal(Object.keys(families.d13.sharedAssets).length, 813);
  assert.equal(json('assets-source/world-v4/review-d6-pre/registry-candidate.json').mountAllowed, false);
});

test('explicit scopes reject unknown, empty, duplicate and cross-family chunks before exposing loader resources', () => {
  for (const request of [{}, { family: 'unknown', domainId: 'sky' }, { family: 'd13' },
    { family: 'd13', chunkIds: [] }, { family: 'd13', domainId: 'not-a-domain' },
    { family: 'd13', chunkIds: ['unknown'] }, { family: 'd13', chunkIds: ['x', 'x'] },
    { family: 'd13', domainId: 'sky', chunkIds: ['x'] }]) assert.throws(() => selectWorldResourceScope(request));
  const prepared = selectWorldResourceScope({ family: 'd13', domainId: 'sky' });
  assert.equal(prepared.registry.chunks.length, 160);
  assert.equal(prepared.envelope.counts.instances, 1211);
  assert.equal(prepared.envelope.entryAllowed, false);
  assert.equal(prepared.envelope.authority, 'none');
  assert.equal(prepared.envelope.openApertures, false);
  assert(prepared.envelope.dynamic.length > 0);
  assert(prepared.envelope.dynamic.every(d => !d.enabled && d.approvedBinding === null));
  assert.throws(() => readScopedResource(prepared, '/models/world-v4/foreign.glb'), /outside explicit scope/);
  for (const resource of prepared.envelope.resources) assert.equal(sha(readScopedResource(prepared, resource.uri)), resource.sha256);
  const first = prepared.registry.chunks[0].chunkId;
  assert.equal(selectWorldResourceScope({ family: 'd13', chunkIds: [first] }).registry.chunks.length, 1);
  assert.throws(() => selectWorldResourceScope({ family: 'd13', domainId: 'candidate-x01' }), /visualTier/);
  const alternative = json('assets-source/world-v4/review-d6-pre/d13-stable-selection-parents.json')[0];
  assert.throws(() => selectWorldResourceScope({ family: 'd13', chunkIds: [alternative.parent, alternative.children[0]] }), /mutually exclusive/);
});

test('all emitted per-domain registries provide complete unique V/S streams, dependencies and source license attribution', () => {
  const index = json(out + 'index.json');
  assert.equal(index.scopes.length, 22);
  assert.equal(index.scopes.reduce((n, s) => n + s.chunks, 0), 798);
  const all = new Set();
  for (const scope of index.scopes) {
    const envelope = json(scope.envelopePath), registry = json(envelope.registryPath);
    assert.equal(sha(read(scope.envelopePath).toString('utf8').replaceAll('\r\n', '\n')), scope.envelopeSha256LF);
    assert.equal(sha(read(envelope.registryPath).toString('utf8').replaceAll('\r\n', '\n')), envelope.registrySha256LF);
    const resources = new Map(envelope.resources.map(r => [r.uri, r]));
    assert.equal(resources.size, envelope.resources.length);
    const deps = new Map(envelope.visualDependencies);
    for (const chunk of registry.chunks) {
      assert.equal(chunk.domainId, scope.domainId);
      assert(!all.has(scope.family + '/' + chunk.chunkId)); all.add(scope.family + '/' + chunk.chunkId);
    }
    for (const asset of Object.values(registry.sharedAssets)) {
      assert(envelope.assetLicenses[asset.assetId].licenseId);
      const sidecar = resources.get(asset.collision.uri); assert(sidecar && sidecar.kind === 'S');
      assert.equal(sidecar.sha256, asset.collision.sha256); assert.equal(sidecar.bytes, asset.collision.byteLength);
      for (const lod of asset.visual.lods) {
        assert.equal(resources.get(lod.uri).sha256, lod.sha256);
        assert(deps.get(lod.uri).every(p => resources.has(p.uri)));
      }
    }
    for (const row of resources.values()) {
      const raw = read(row.path), bytes = /\.json$/i.test(row.path) ? exactPinnedJson(raw,row.sha256,row.bytes) : row.encoding === 'utf8-lf' ? Buffer.from(raw.toString('utf8').replaceAll('\r\n', '\n')) : raw;
      assert.equal(sha(bytes), row.sha256, row.path); assert.equal(bytes.length, row.bytes);
      assert(!bytes.subarray(0, 64).toString().startsWith('version https://git-lfs.github.com/spec/v1'));
    }
    assert.equal(envelope.entryAllowed, false);
  }
  assert.equal(all.size, 798);
});

test('underground scopes carry the exact room, portal and 25-door semantics plus the original entry/return', () => {
  const index = json(out + 'index.json');
  const underground = index.scopes.filter(s => s.family === 'underground94');
  assert.equal(underground.length, 5);
  assert.deepEqual(underground.map(s => [s.domainId, s.rooms, s.portals, s.doors]), [
    ['underground/crystal', 5, 2, 0],
    ['underground/mine', 52, 53, 4],
    ['underground/mine-2', 23, 20, 0],
    ['underground/palace', 43, 34, 0],
    ['underground/warrior-city', 86, 71, 21],
  ]);
  const doorSource = json('public/models/world-v4/underground/runtime/c-full-closed-r2.door-states.json');
  const partition = json('public/models/world-v4/underground/runtime/c-full-closed-r2.partition-v3.json');
  const emitted = underground.flatMap(s => json(s.envelopePath).doors);
  assert.equal(emitted.length, 25);
  assert.deepEqual(new Set(emitted.map(d => d.instanceId)), new Set(doorSource.rows.map(d => d.instanceId)));
  for (const door of emitted) {
    assert(door.poses?.open && door.poses?.closed);
    if (door.proof) assert.equal(door.proof.sourceSha256, door.sourceVisualSha256);
    assert.equal(door.sourceVisualSha256, doorSource.rows.find(r => r.instanceId === door.instanceId).sourceVisualSha256);
  }
  const mine = json(underground.find(s => s.domainId === 'underground/mine').envelopePath);
  assert.equal(mine.entryReturnSources.length, 2);
  assert.equal(mine.entryReturnSources[0].kind, 'original-entry');
  assert.deepEqual(mine.entryReturnSources[0].position, { east: -119, north: 189, height: -90 });
  assert.equal(mine.entryReturnSources[1].kind, 'original-return-authority');
  assert.equal(mine.entryReturnSources[1].path, 'src/presence/underground-return-transport.ts');
  const portalIds = new Set(underground.flatMap(s => json(s.envelopePath).portals.map(p => p.id)));
  assert.equal(portalIds.size, partition.portals.length - (partition.portals.length - portalIds.size));
  assert.equal(partition.rooms.length, 209);
  for (const scope of underground) {
    const envelope = json(scope.envelopePath);
    const registry = json(envelope.registryPath);
    const resources = new Set(envelope.resources.map(r => r.uri));
    for (const door of envelope.doors) {
      const leaf = Object.values(registry.sharedAssets).find(a => a.assetId === door.assetId);
      assert(leaf, 'missing door leaf asset ' + door.assetId);
      assert(resources.has(leaf.visual.lods[0].uri));
      assert(resources.has(leaf.collision.uri));
    }
    assert(envelope.semanticSources.some(s => s.path.endsWith('partition-v3.json')));
    assert(envelope.semanticSources.some(s => s.path.endsWith('door-states.json')));
  }
});

test('landing rows and ship room streaming are surfaced without admission', () => {
  const index = json(out + 'index.json');
  const x1 = index.scopes.filter(s => s.domainId === 'candidate-x01');
  assert.equal(x1.length, 2);
  for (const scope of x1) {
    const envelope = json(scope.envelopePath);
    assert.equal(envelope.landings.length, 1);
    assert.equal(envelope.landings[0].candidateDomain, 'candidate-x01');
    assert(envelope.landings[0].oldReturn && envelope.landings[0].newReturnCandidate);
    assert.equal(envelope.landings[0].portalAuthority, null);
  }
  const service = json(index.scopes.find(s => s.domainId === 'candidate-weiyang-service').envelopePath);
  assert.equal(service.stationStreaming.groupCount, 39);
  assert.equal(service.stationStreaming.groups.length, 39);
  assert(service.stationStreaming.groups.every(g => g.mountAllowed === false));
  assert.equal(service.stationStreaming.ships.length, 4);
  assert.equal(service.stationStreaming.sharedInteriorUris.length, 5);
  const resources = new Set(service.resources.map(r => r.uri));
  for (const uri of service.stationStreaming.sharedInteriorUris) assert(resources.has(uri), uri);
  assert.equal(service.entryAllowed, false);
});
