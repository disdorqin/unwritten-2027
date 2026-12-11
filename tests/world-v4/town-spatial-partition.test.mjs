import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partitionTownSpatialChunks } from '../../tools/asset-pipeline/export-legacy/town-spatial-partition.mjs';

const load = name => JSON.parse(readFileSync(new URL(`../../assets-source/world-v4/legacy/${name}.chunk.json`, import.meta.url), 'utf8'));

test('town boot blockers become independently transactional placement chunks without content loss', () => {
  const originals = [load('town-core'), load('town-street')];
  const partitioned = partitionTownSpatialChunks(originals);
  const target = partitioned.filter(c => c.domainId === 'town' && (c.chunkId.startsWith('town-core') || c.chunkId.startsWith('town-street')));
  const beforeInstances = originals.flatMap(c => c.instances);
  const afterInstances = target.flatMap(c => c.instances);
  assert.equal(afterInstances.length, beforeInstances.length);
  assert.equal(new Set(afterInstances.map(i => i.instanceId)).size, beforeInstances.length, 'all stable instance IDs appear once');
  const byId = new Map(afterInstances.map(i => [i.instanceId, i]));
  for (const original of beforeInstances) {
    const migrated = structuredClone(byId.get(original.instanceId));
    migrated.chunkId = original.chunkId;
    assert.deepEqual(migrated, original, `placement semantics preserved: ${original.instanceId}`);
  }
  const beforeAssets = originals.flatMap(c => c.assets);
  const afterAssets = target.flatMap(c => c.assets);
  assert.equal(new Set(afterAssets.map(a => a.assetId)).size, beforeAssets.length, 'each source asset has one owner');
  assert.deepEqual(afterAssets.sort((a,b)=>a.assetId.localeCompare(b.assetId)), beforeAssets.sort((a,b)=>a.assetId.localeCompare(b.assetId)), 'all V/S pins, materials, semantics and dependencies are byte-identical');
  const street = target.find(c => c.chunkId === 'town-street');
  assert.deepEqual(street.instances.map(i=>i.instanceId), ['uw.town.town-street.original-town-walk.01.i01']);
  assert.equal(target.find(c=>c.chunkId==='town-street-props').instances[0].instanceId, 'uw.town.town-street.street-props.01.i01');
  assert.equal(target.find(c=>c.chunkId==='town-core').instances[0].assetId, 'uw.town.town-core.town-fill-north.01');
  assert.equal(target.find(c=>c.chunkId==='town-core-tavern-captured').instances[0].assetId, 'uw.town.town-core.tavern-captured.01');
  assert.equal(target.find(c=>c.chunkId==='town-core-tavern-captured').assets[0].visual.lods[0].uri,
    beforeAssets.find(a=>a.assetId==='uw.town.town-core.tavern-captured.01').visual.lods[0].uri);
  assert(target.every(c=>c.instances.length===1), 'every legacy atomic placement can load/commit independently');
  assert(target.every(c=>c.bounds.min.every((v,i)=>v<=c.bounds.max[i])), 'each partition has finite normalized extents');
});
