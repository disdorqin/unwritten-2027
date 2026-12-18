import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readGlb} from '../../tools/asset-pipeline/export-legacy/town-glb-subtree-probe.mjs';
import {sourcePath,farNodes,originalFarCableTowerVisual} from '../../tools/asset-pipeline/export-legacy/original-front-cable-far-visual.mjs';

test('far-tier surveyed towers preserve each authored transform and colour, no other draws',()=>{
  const bytes=readFileSync(sourcePath),orig=readGlb(bytes);
  const next=originalFarCableTowerVisual(bytes),out=readGlb(next);
  assert.deepEqual(next,originalFarCableTowerVisual(bytes));
  assert.equal(next.length,60128);
  assert.deepEqual(next,readFileSync('public/models/world-v4/legacy/original-front-cable-far.glb'));
  assert.equal(out.json.meshes.length,1);
  assert.equal(out.json.nodes.length,9);
  const meshNodes=out.json.nodes.filter(n=>n.mesh!==undefined);
  assert.equal(meshNodes.length,7);
  const block=({json,bin},id)=>{
    const view=json.bufferViews[json.accessors[id].bufferView];
    return bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);
  };
  let instances=0;
  for(const [i,n] of meshNodes.entries()){
    const a=orig.json.nodes[farNodes[i]];
    assert.equal(n.name,a.name);
    const attrs=n.extensions.EXT_mesh_gpu_instancing.attributes,sourceAttrs=a.extensions.EXT_mesh_gpu_instancing.attributes;
    instances+=out.json.accessors[attrs.TRANSLATION].count;
    for(const key of Object.keys(attrs))assert.deepEqual(block(out,attrs[key]),block(orig,sourceAttrs[key]));
  }
  assert.equal(instances,961);
  const corrupt=Buffer.from(bytes);corrupt[100]^=1;
  assert.throws(()=>originalFarCableTowerVisual(corrupt),/source pin/);
});
