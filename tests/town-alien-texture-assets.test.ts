import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const manifestPath = 'assets-source/goal-world/alien-world/polyhaven-ground-textures/manifest.json';

test('GA23/24 terrain texture derivatives are licensed, bounded, and identical to their published copies', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8')) as {
    provider: string;
    items: Array<{ asset_id: string; license: string; derivative_path: string; derivative_sha256: string; dimensions: string }>;
  };
  assert.equal(manifest.provider, 'Poly Haven');
  assert.deepEqual(manifest.items.map(({ asset_id }) => asset_id).sort(), [
    'aerial_grass_rock', 'rock_ground', 'rocks_ground_06', 'sand_01',
  ]);
  for (const item of manifest.items) {
    assert.equal(item.license, 'CC0 1.0');
    assert.equal(item.dimensions, '64x64');
    const source = readFileSync(resolve(root, item.derivative_path));
    const publishedPath = item.derivative_path.replace('assets-source/goal-world/', 'public/images/goal-world/');
    const published = readFileSync(resolve(root, publishedPath));
    assert.equal(source.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(source.readUInt32BE(16), 64);
    assert.equal(source.readUInt32BE(20), 64);
    assert.equal(createHash('sha256').update(source).digest('hex'), item.derivative_sha256);
    assert.deepEqual(published, source, `${item.asset_id} published bytes match the licensed derivative`);
  }
  assert.ok(readFileSync(resolve(root, 'public/licenses/goal-world/polyhaven-ground-textures/SOURCE-AND-LICENSE.md')).length > 0);
});
