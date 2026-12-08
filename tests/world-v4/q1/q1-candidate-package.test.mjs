import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const json = path => JSON.parse(read(path));
const base = 'assets-source/world-v4/legacy/q1/';
const pack = json(base + 'q1-candidate-package.json');

test('unique resource inventory resolves every declared legacy LOD and new candidate with license and exact bytes', () => {
  const resources = new Map(pack.resourceInventory.map(row => [row.path, row]));
  assert.equal(resources.size, pack.resourceInventory.length);
  const closure = json(base + 'q1-resource-closure.json');
  for (const asset of Object.values(closure.assets)) {
    for (const lod of asset.lods) {
      assert(resources.has(lod.path));
      for (const dependency of lod.dependencies) assert(resources.has(dependency.path));
    }
    if (asset.collision.path) assert(resources.has(asset.collision.path));
  }
  for (const asset of Object.values(pack.visualAssets)) assert(resources.has(asset.path));
  for (const row of [...resources.values(), ...Object.values(pack.components), ...Object.values(pack.licenses)]) {
    const raw = read(row.path);
    const bytes = row.encoding === 'utf8-lf' ? Buffer.from(raw.toString('utf8').replaceAll('\r\n', '\n')) : raw;
    assert.equal(bytes.length, row.bytes, row.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256, row.path);
  }
  for (const row of resources.values()) {
    assert(row.referencedBy.length > 0);
    for (const id of row.licenseIds) assert(pack.licenses[id], id);
  }
  assert.equal(pack.mountAllowed, false);
});
