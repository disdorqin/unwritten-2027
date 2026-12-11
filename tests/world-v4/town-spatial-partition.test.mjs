import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partitionTownSpatialChunks } from '../../tools/asset-pipeline/export-legacy/town-spatial-partition.mjs';

const load = name => JSON.parse(readFileSync(new URL(`../../assets-source/world-v4/legacy/${name}.chunk.json`, import.meta.url), 'utf8'));
function transformBounds(bounds, transform) {
  const [qx,qy,qz,qw]=transform.rotation,[px,py,pz]=transform.position,[sx,sy,sz]=transform.scale;
  const points=[];
  for(const x of [bounds.min[0],bounds.max[0]])for(const y of [bounds.min[1],bounds.max[1]])for(const z of [bounds.min[2],bounds.max[2]]){
    const vx=x*sx,vy=y*sy,vz=z*sz,ix=qw*vx+qy*vz-qz*vy,iy=qw*vy+qz*vx-qx*vz,iz=qw*vz+qx*vy-qy*vx,iw=-qx*vx-qy*vy-qz*vz;
    points.push([px+ix*qw+iw*-qx+iy*-qz-iz*-qy,py+iy*qw+iw*-qy+iz*-qx-ix*-qz,pz+iz*qw+iw*-qz+ix*-qy-iy*-qx]);
  }
  return {min:[0,1,2].map(a=>Math.min(...points.map(p=>p[a]))),max:[0,1,2].map(a=>Math.max(...points.map(p=>p[a])))};
}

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

test('authored town-walk roots become tight visual areas while preserving the one canonical terrain lease', () => {
  const originals = [load('town-core'), load('town-street')];
  const index = JSON.parse(readFileSync(new URL('../../assets-source/world-v4/legacy/town-walk-subtrees.index.json', import.meta.url), 'utf8'));
  const partitioned = partitionTownSpatialChunks(originals, { townWalkSubtrees: index });
  const walk = partitioned.filter(c => c.chunkId === 'town-street' || c.chunkId.startsWith('town-street-') && c.chunkId !== 'town-street-props');
  assert.equal(walk.length, 13);
  assert.equal(new Set(walk.map(c => c.chunkId)).size, 13);
  assert.equal(walk.flatMap(c => c.instances).length, 13);
  const sourceTransform=originals[1].instances.find(i=>i.instanceId==='uw.town.town-street.original-town-walk.01.i01').transform;
  const byRoot = new Map(index.parts.map(p=>[p.rootId,p]));
  for(const chunk of walk){
    const instance=chunk.instances[0],lods=chunk.assets[0].visual.lods;
    const row=chunk.chunkId==='town-street'?byRoot.get(1):[...byRoot.values()].find(p=>instance.instanceId.endsWith(`.node-${p.rootId}`));
    assert.deepEqual(lods.map(l=>l.level),[0],`${chunk.chunkId} preserves the authored single LOD without gaps`);
    assert.equal(lods[0].uri,row?.uri,`${chunk.chunkId} resolves to its exact authored GLB root`);
    if(chunk.chunkId!=='town-street'){
      assert.ok(row,`${chunk.chunkId} retains a stable source-root mapping`);
      const expected=transformBounds(row.enhBounds,sourceTransform);
      for(const axis of [0,1,2]){
        assert.ok(Math.abs(chunk.bounds.min[axis]-expected.min[axis])<1e-7,`${chunk.chunkId} lower V bound ${axis} follows the original placement`);
        assert.ok(Math.abs(chunk.bounds.max[axis]-expected.max[axis])<1e-7,`${chunk.chunkId} upper V bound ${axis} follows the original placement`);
      }
    }
  }
  const terrainOwners = walk.filter(c => c.assets.some(a => a.collision.uri === 'collision/uw.town.town-street.original-town-walk.01.collision.json'));
  assert.equal(terrainOwners.length, 1);
  assert.equal(terrainOwners[0].chunkId, 'town-street');
  assert.deepEqual(terrainOwners[0].bounds, originals[1].bounds, 'full legacy terrain scope remains owned by canonical source');

  const before = originals[1].instances.find(i => i.instanceId === 'uw.town.town-street.original-town-walk.01.i01');
  for (const c of walk) {
    assert.deepEqual(c.instances[0].transform, before.transform, 'authored root matrices stay in source space');
    assert(c.bounds.min.every((v, i) => Number.isFinite(v) && v <= c.bounds.max[i]));
  }
  const shards = walk.filter(c => c.chunkId !== 'town-street');
  assert.equal(shards.length, 12);
  assert(shards.every(c => c.assets[0].collision.uri.startsWith('unresolved://town-walk-subtree/')));
  assert.equal(new Set(index.parts.flatMap(p => p.sourceMeshIds)).size, index.sourceMeshes);
  assert.equal(new Set(index.parts.flatMap(p => p.sourceNodeIds)).size, index.sourceNodes - 1,
    'all authored nodes are covered except the source scene container represented by preserved shard roots');
  assert.equal(index.parts.reduce((n, p) => n + p.sourceNodeIds.length, 0), index.sourceNodes - 1);
  const lighthouse = walk.find(c => c.chunkId === 'town-street-lighthouse-242');
  assert.equal(lighthouse?.instances[0]?.instanceId, `${before.instanceId}.node-242`);
  const lighthouseBytes = readFileSync(new URL('../../assets-source/world-v4/legacy/glb/town-walk-subtrees/lighthouse-242.glb', import.meta.url));
  assert.notEqual(lighthouseBytes.indexOf(Buffer.from('lighthouse-beacon')), -1, 'original dynamic beacon anchor name survives the shard');
  const adapterPatch = readFileSync(new URL('../../tools/f4-handoff/a-p0-streaming-adapter.patch', import.meta.url), 'utf8');
  assert.match(adapterPatch, /getSlot\('town-street-lighthouse-242'\).*node-242/,
    'shared adapter binds the original beacon effect to its streamed root');
});
