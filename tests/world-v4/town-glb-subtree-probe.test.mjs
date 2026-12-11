import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb';

function sourceJson(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  let offset = 12;
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset), kind = bytes.toString('ascii', offset + 4, offset + 8);
    if (kind === 'JSON') return JSON.parse(bytes.toString('utf8', offset + 8, offset + 8 + length).trimEnd());
    offset += 8 + length;
  }
  throw Error('missing GLB JSON chunk');
}

test('town-walk authored-root probe conserves all scene nodes and mesh roots while bounding birth candidates', () => {
  const before = createHash('sha256').update(readFileSync(source)).digest('hex');
  const run = spawnSync(process.execPath, ['tools/asset-pipeline/export-legacy/town-glb-subtree-probe.mjs'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  const json = sourceJson(readFileSync(source));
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
  const assignedNodes = new Set(), assignedMeshes = new Set();
  for (const part of report.parts) {
    assert.deepEqual(part.sourceRoot, json.nodes[part.rootId], `${part.name} root transform/semantic fields stay exact`);
    for (const id of part.sourceNodeIds) { assert(!assignedNodes.has(id), `source node ${id} assigned twice`); assignedNodes.add(id); }
    for (const id of part.sourceMeshIds) assignedMeshes.add(id);
    const expectedNodes = new Set(), visit = id => { expectedNodes.add(id); for (const child of json.nodes[id].children ?? []) visit(child); };
    visit(part.rootId);
    assert.deepEqual(part.sourceNodeIds, [...expectedNodes].sort((a,b)=>a-b), `${part.name} node mapping is exact`);
    const expectedMeshes = [...new Set([...expectedNodes].flatMap(id => json.nodes[id].mesh === undefined ? [] : [json.nodes[id].mesh]))].sort((a,b)=>a-b);
    assert.deepEqual(part.sourceMeshIds, expectedMeshes, `${part.name} mesh mapping is exact`);
    const expectedMaterials = [...new Set(expectedMeshes.flatMap(id => json.meshes[id].primitives.map(p => p.material).filter(Number.isSafeInteger)))].sort((a,b)=>a-b);
    assert.deepEqual(part.sourceMaterialIds, expectedMaterials, `${part.name} material mapping is exact`);
  }
  const sceneRoots = json.scenes[json.scene ?? 0].nodes;
  for (const id of sceneRoots) assignedNodes.add(id);
  assert.equal(assignedNodes.size, report.sourceNodes, 'every original node/root is represented exactly once');
  assert.equal(assignedMeshes.size, report.sourceMeshes, 'all source meshes remain represented');
});
