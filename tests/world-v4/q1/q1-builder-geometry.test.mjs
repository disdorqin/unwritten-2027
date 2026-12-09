import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { glbDocument } from '../../../tools/asset-pipeline/export-legacy/q1/q1-resource-closure.mjs';

const read=path=>readFileSync(new URL('../../../'+path,import.meta.url));
const report=JSON.parse(read('assets-source/world-v4/legacy/q1/q1-builder-geometry.json'));
const docs=Object.fromEntries(Object.entries(report.assets).map(([id,a])=>[id,glbDocument(read(a.file))]));
test('browser capture GLBs have checked bytes, embedded authored textures and native parent placement',()=>{
  assert.equal(report.mountAllowed,false);
  assert.equal(Object.keys(docs).length,4);
  for(const [id,a] of Object.entries(report.assets)) {
    const doc=docs[id],bytes=read(a.file);
    assert.equal(bytes.length,a.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),a.sha256);
    assert.equal(a.sourceSha256LF,createHash('sha256').update(read(a.source).toString('utf8').replaceAll('\r\n','\n')).digest('hex'));
    assert.equal(doc.images.length,a.embeddedImages);
    assert(doc.images.every(image=>Number.isInteger(image.bufferView)&&!image.uri));
    assert(a.parentMatrix.length===16 && a.parentMatrix.every(Number.isFinite));
    assert(a.rootMatrix.length===16 && a.rootMatrix.every(Number.isFinite));
    const node=doc.nodes[doc.scenes[doc.scene??0].nodes[0]];
    assert.equal(node.name,a.chain.at(-1));
    assert.deepEqual(node.matrix??[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],a.rootMatrix);
  }
  const wreck=report.assets['mine-pool-wreck'];
  assert.match(wreck.chain.join('/'),/underground-mine-domain:underground\/mine\/r30-fallen-cage-wreck$/);
  assert(Math.abs(wreck.parentMatrix[12])>100 && Math.abs(wreck.parentMatrix[14])>100);
  assert.deepEqual(report.assets['starport-rack-fitted'].rootMatrix.slice(12,15),[324,347,-657]);
});

test('fitted rack exposes each part independently and retains actual open/closed socket and ignition colors',()=>{
  const {parts,ignitionColor}=report.rackStateBinding;
  const nodes=docs['starport-rack-fitted'].nodes;
  for(const [id,p] of Object.entries(parts)) {
    assert.equal(nodes[p.visibleNode].name,id);
    assert.equal(nodes[p.socketColor.node].name,id+'-socket-state');
    assert(!docs['starport-rack-empty'].nodes.some(node=>node.name===id));
    assert.notDeepEqual(p.socketColor.active,p.socketColor.inactive);
  }
  assert.equal(nodes[ignitionColor.node].name,'starport-ignition-indicator');
  assert.notDeepEqual(ignitionColor.active,ignitionColor.inactive);
});

test('staging retains the rendered sign and never exports it as a collider',()=>{
  const doc=docs['starport-staging'];
  const mesh=doc.nodes.find(node=>node.name==='starport-cooperation-sign-text').mesh;
  const material=doc.materials[doc.meshes[mesh].primitives[0].material];
  const tex=doc.textures[material.pbrMetallicRoughness.baseColorTexture.index];
  assert(doc.images[tex.source].mimeType.startsWith('image/'));
  assert(!report.assets['starport-staging'].colliders);
});
