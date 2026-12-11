import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb';
const sourceManifest = 'assets-source/world-v4/legacy/town-street.chunk.json';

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
  const manifest = JSON.parse(readFileSync(sourceManifest, 'utf8'));
  const originalAsset = manifest.assets.find(asset => asset.assetId === 'uw.town.town-street.original-town-walk.01');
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
  const sceneRoot = json.nodes[json.scenes[json.scene ?? 0].nodes[0]];
  const union = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const part of report.parts) {
    assert.deepEqual(part.sourceSceneRoot, sceneRoot, `${part.name} split carries the original scene-root transform`);
    assert.deepEqual(part.sourceRoot, json.nodes[part.rootId], `${part.name} root transform/semantic fields stay exact`);
    for (let axis = 0; axis < 3; axis++) {
      union.min[axis] = Math.min(union.min[axis], part.enhBounds.min[axis]);
      union.max[axis] = Math.max(union.max[axis], part.enhBounds.max[axis]);
    }
    for (const id of part.sourceNodeIds) { assert(!assignedNodes.has(id), `source node ${id} assigned twice`); assignedNodes.add(id); }
    for (const id of part.sourceMeshIds) assignedMeshes.add(id);
    const expectedNodes = new Set(), visit = id => { expectedNodes.add(id); for (const child of json.nodes[id].children ?? []) visit(child); };
    visit(part.rootId);
    assert.deepEqual(part.sourceNodeIds, [...expectedNodes].sort((a,b)=>a-b), `${part.name} node mapping is exact`);
    const expectedMeshes = [...new Set([...expectedNodes].flatMap(id => json.nodes[id].mesh === undefined ? [] : [json.nodes[id].mesh]))].sort((a,b)=>a-b);
    assert.deepEqual(part.sourceMeshIds, expectedMeshes, `${part.name} mesh mapping is exact`);
    const expectedAccessors = new Set();
    const addAccessor = id => { if (Number.isSafeInteger(id)) expectedAccessors.add(id); };
    for (const id of expectedNodes) for (const accessor of Object.values(json.nodes[id].extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) addAccessor(accessor);
    for (const id of expectedMeshes) for (const primitive of json.meshes[id].primitives) {
      for (const accessor of Object.values(primitive.attributes ?? {})) addAccessor(accessor);
      addAccessor(primitive.indices);
      for (const target of primitive.targets ?? []) for (const accessor of Object.values(target)) addAccessor(accessor);
    }
    assert.deepEqual(part.sourceAccessorIds, [...expectedAccessors].sort((a,b)=>a-b), `${part.name} accessor closure is exact`);
    const expectedViews = new Set();
    for (const id of expectedAccessors) {
      const accessor = json.accessors[id];
      if (accessor.bufferView !== undefined) expectedViews.add(accessor.bufferView);
      if (accessor.sparse) { expectedViews.add(accessor.sparse.indices.bufferView); expectedViews.add(accessor.sparse.values.bufferView); }
    }
    for (const image of json.images ?? []) if (image.bufferView !== undefined) expectedViews.add(image.bufferView);
    assert.deepEqual(part.sourceBufferViewIds, [...expectedViews].sort((a,b)=>a-b), `${part.name} exact binary buffer-view closure`);
    const expectedMaterials = [...new Set(expectedMeshes.flatMap(id => json.meshes[id].primitives.map(p => p.material).filter(Number.isSafeInteger)))].sort((a,b)=>a-b);
    assert.deepEqual(part.sourceMaterialIds, expectedMaterials, `${part.name} material mapping is exact`);
  }
  const sceneRoots = json.scenes[json.scene ?? 0].nodes;
  for (const id of sceneRoots) assignedNodes.add(id);
  assert.equal(assignedNodes.size, report.sourceNodes, 'every original node/root is represented exactly once');
  assert.equal(assignedMeshes.size, report.sourceMeshes, 'all source meshes remain represented');
  for (let axis = 0; axis < 3; axis++) {
    assert(Math.abs(union.min[axis] - originalAsset.visual.bounds.min[axis]) < 1e-4, `ENH minimum bound axis ${axis} matches original visual`);
    assert(Math.abs(union.max[axis] - originalAsset.visual.bounds.max[axis]) < 1e-4, `ENH maximum bound axis ${axis} matches original visual`);
  }
});
