import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildResourceClosure, glbDocument } from '../../../tools/asset-pipeline/export-legacy/q1/q1-resource-closure.mjs';

const recorded = JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-resource-closure.json',import.meta.url)));

test('six-domain candidate reproduces every declared LOD and sidecar from actual repository bytes',()=>{
  assert.deepEqual(buildResourceClosure(),recorded);
  assert.equal(recorded.domains.length,6);
  assert.equal(recorded.chunks.length,12);
  const assets=Object.values(recorded.assets);
  assert.equal(assets.length,39);
  // 25 declared sidecars: the original 21 plus four explicit visual-only
  // declarations that do not fabricate a floor or collider.
  assert.equal(assets.filter(a=>a.collision.status==='declared').length,25);
  for(const asset of assets) {
    assert.match(asset.source.sha256,/^[0-9a-f]{64}$/);
    assert(asset.lods.every(l=>l.bytes>0 && l.meshes>0));
    assert(asset.lods[0].sha256.startsWith(asset.revision));
  }
  assert.equal(recorded.mountAllowed,false);
});

test('old source revisions remain distinguishable from the capture-projection edits',()=>{
  const drift=Object.entries(recorded.assets).filter(([,a])=>!a.sourceRevisionMatches).map(([id])=>id);
  assert.equal(drift.length,5);
  assert(drift.includes('uw.mountain.main-summit.wing-rack.01'));
  assert(drift.includes('uw.underground.underground-mine.crystal-vestibule.01'));
});

test('GLB parser rejects truncated geometry instead of accepting a JSON-only visual',()=>{
  const data=readFileSync(new URL('../../../'+Object.values(recorded.assets)[0].lods[0].path,import.meta.url));
  assert.throws(()=>glbDocument(data.subarray(0,data.length-8)));
});
