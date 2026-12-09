import assert from 'node:assert/strict';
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
      const raw = read(row.path), bytes = row.encoding === 'utf8-lf' ? Buffer.from(raw.toString('utf8').replaceAll('\r\n', '\n')) : raw;
      assert.equal(sha(bytes), row.sha256, row.path); assert.equal(bytes.length, row.bytes);
      assert(!bytes.subarray(0, 64).toString().startsWith('version https://git-lfs.github.com/spec/v1'));
    }
    assert.equal(envelope.entryAllowed, false);
  }
  assert.equal(all.size, 798);
});
