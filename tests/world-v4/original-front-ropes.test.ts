import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {originalFrontRopeSegments} from '../../src/client/engine/world/original-front-rope-data';

test('original front visual is exactly two source cable strips with no cross-link',()=>{
  const sha=(buf:Uint8Array)=>createHash('sha256').update(buf).digest('hex');
  const src=readFileSync('assets-source/world-v4/legacy/runtime/Scene_d-r30-front-cable-facilities.glb');
  assert.equal(sha(src),'a312d5ae35b7741bb46a2832655cf3f904e92163078610a7e0d813ca98a13a24');
  const jsonBytes=src.readUInt32LE(12);
  const doc=JSON.parse(src.subarray(20,20+jsonBytes).toString());
  assert.deepEqual(doc.scenes[doc.scene??0].nodes,[0]);
  assert(doc.nodes[0].children.includes(1));
  for(const id of [0,1,10,11]) for(const key of ['translation','rotation','scale','matrix']) {
    assert.equal(doc.nodes[id][key],undefined);
  }
  const {positions,indices}=originalFrontRopeSegments();
  assert.equal(positions.length,72);
  assert.equal(indices.length,44);
  for(const [i,id] of [10,11].entries()){
    const node=doc.nodes[id];
    assert(doc.nodes[1].children.includes(id));
    assert.equal(node.name,'ridge-cable-survey-rope');
    const [primitive,...rest]=doc.meshes[node.mesh].primitives;
    assert.equal(rest.length,0);
    assert.equal(primitive.mode,3);
    assert.equal(primitive.indices,undefined);
    const accessor=doc.accessors[primitive.attributes.POSITION];
    const view=doc.bufferViews[accessor.bufferView];
    assert.deepEqual([accessor.componentType,accessor.type,accessor.count,view.byteStride??12],[5126,'VEC3',12,12]);
    const start=28+jsonBytes+(view.byteOffset??0)+(accessor.byteOffset??0);
    const actual=Buffer.alloc(144);
    for(let k=0;k<36;k++)actual.writeFloatLE(positions[i*36+k]!,k*4);
    assert.deepEqual(actual,src.subarray(start,start+144));
    for(let k=0;k<11;k++)assert.deepEqual(Array.from(indices.slice(i*22+k*2,i*22+k*2+2)),[i*12+k,i*12+k+1]);
  }
});
