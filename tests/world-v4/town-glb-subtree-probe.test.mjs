import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb';

test('town-walk authored-root probe conserves all scene nodes and mesh roots while bounding birth candidates', () => {
  const before = createHash('sha256').update(readFileSync(source)).digest('hex');
  const run = spawnSync(process.execPath, ['tools/asset-pipeline/export-legacy/town-glb-subtree-probe.mjs'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  const after = createHash('sha256').update(readFileSync(source)).digest('hex');
  assert.equal(after, before, 'probe must not mutate the source GLB');
  assert.equal(report.sourceNodes, 273);
  assert.equal(report.splitNodes, report.sourceNodes);
  assert.equal(report.sourceMeshes, 210);
  assert.equal(report.splitMeshReferences, report.sourceMeshes);
  assert.equal(report.parts.length, 13);
  assert(report.parts.every(part => part.sourceBytes < report.sourceBytes));
  const byName = new Map(report.parts.map(part => [part.name, part]));
  const birthBytes = ['clocktower', 'post-office', 'stage'].reduce((sum, name) => sum + byName.get(name).gzipBytes, 0);
  assert(birthBytes < 350_000, 'candidate near birth visuals are small enough to stream first without deleting distant content');
  assert(report.parts.some(part => part.name === 'tavern' && part.gzipBytes > 1_300_000), 'large tavern subtree remains its own deferred original visual');
});
