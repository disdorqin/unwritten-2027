import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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
  const external = new Set(pack.externallyOwnedResources.map(row => row.path));
  for (const asset of Object.values(closure.assets)) {
    for (const lod of asset.lods) {
      assert(resources.has(lod.path));
      for (const dependency of lod.dependencies) assert(resources.has(dependency.path));
    }
    if (asset.collision.path && !external.has(asset.collision.path)) assert(resources.has(asset.collision.path));
  }
  for (const asset of Object.values(pack.visualAssets)) assert(resources.has(asset.path));
  for (const key of ['craterCollision', 'forgeCollision']) assert(resources.has(pack.components[key].path));
  for (const input of json(base + 'q1-cave-vault-tiger.json').inputs) assert(resources.has(input.path));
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
  for (const row of pack.externallyOwnedResources) {
    assert(!resources.has(row.path), 'one source per resource path');
    const bytes = Buffer.from(execFileSync('git', ['show', `${row.revision}:${row.path}`], { cwd: root, windowsHide: true }).toString('utf8').replaceAll('\r\n', '\n'));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
    assert.equal(bytes.length, row.bytes);
    for (const id of row.licenseIds) assert(pack.licenses[id]);
    assert.equal(row.owner, 'C');
  }
  assert.equal(pack.mountAllowed, false);
});
