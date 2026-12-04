import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const run = (args: string[]) => execFileSync(process.execPath, ['--import', 'tsx', ...args], { cwd: root, encoding: 'utf8' });

test('E08: compile -> integrate-check passes on valid fixtures', () => {
  const out = resolve(root, 'tests/world-v4/.tmp-registry');
  const reg = resolve(out, 'town.registry.json');
  const cli = 'tools/asset-pipeline/cli.ts';
  const check = 'tools/asset-pipeline/integrate-check.ts';
  run([cli, 'compile', '--domain', 'town', '--fixtures', 'tests/world-v4/fixtures', '--out', out]);
  const report = JSON.parse(run([check, reg]));
  assert.equal(report.ok, true);
  assert.deepEqual(report.counts, { chunks: 3, assets: 3, instances: 5 });
  assert.equal(report.mounted, 3);
  assert.deepEqual(report.blocked, []);
});

test('E08: integrate-check blocks invalid registry (domain mismatch, no LOD0)', () => {
  const out = resolve(root, 'tests/world-v4/.tmp-registry');
  mkdirSync(out, { recursive: true });
  const bad = resolve(out, 'bad.registry.json');
  writeFileSync(bad, JSON.stringify({
    schemaVersion: 1, domainId: 'town',
    chunks: [{ chunkId: 'c1', domainId: 'WRONG', bounds: { min: [0, 0, 0], max: [1, 1, 1] },
      assets: [{ assetId: 'a1', kind: 'fixed-static', visual: { lods: [] }, collision: { uri: 'x.json', supportRequired: true } }],
      instances: [] }],
  }));
  let failed = false;
  try { run(['tools/asset-pipeline/integrate-check.ts', bad]); } catch { failed = true; }
  assert.equal(failed, true, 'integrate-check must exit 1 on blocked registry');
});
