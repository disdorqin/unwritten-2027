import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {selectOriginalMirrorTown} from '../../src/client/engine/world/original-mirror-town';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
const root='assets-source/world-v4/legacy/';
const load=()=>JSON.parse(readFileSync(root+'legacy-world.registry.json','utf8')) as CompiledRegistry;
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('original mirror selection preserves all other owners and verifies the exact three V/S pairs',()=>{
 const original=load(),before=structuredClone(original);
 const {registry,visualDependencies}=selectOriginalMirrorTown(original);
 assert.deepEqual(original,before);
 assert.equal(registry.chunks.length,original.chunks.length);
 const mirror=registry.chunks.filter(c=>['ice-palace','mirror-lake-core'].includes(c.chunkId));
 assert.equal(mirror.length,2);
 assert.equal(mirror.flatMap(c=>c.instances).length,3);
 for(const chunk of registry.chunks){
  if(!mirror.includes(chunk)){assert.equal(chunk,original.chunks.find(c=>c.chunkId===chunk.chunkId));continue}
  assert.equal(chunk.domainId,'town');assert.equal(chunk.portals,undefined);
  for(const i of chunk.instances){
   assert.equal(i.domainId,'town');
   const old=original.sharedAssets![i.assetId],a=registry.sharedAssets![i.assetId],v=a.visual.lods[0],s=a.collision;
   const vb=readFileSync(root+old.visual.lods[0].uri),sb=Buffer.from(readFileSync(root+'runtime/'+s.uri.split('/').at(-1),'utf8').replace(/\r\n/g,'\n'));
   assert.equal(hash(vb),v.sha256);assert.equal(vb.length,v.byteLength);
   assert.equal(hash(sb),s.sha256);assert.equal(sb.length,s.byteLength);
   assert.equal(registry.sharedAssetDigests![i.assetId],undefined);
   assert.deepEqual(visualDependencies.get(v.uri),[{uri:v.uri,sha256:v.sha256,bytes:v.byteLength,kind:'V'}]);
  }
 }
 assert.equal(visualDependencies.size,3);
 assert.deepEqual(mirror.find(c=>c.chunkId==='mirror-lake-core')!.instances[0].transform.position,[50,206.1110599040985,11.477499961853027]);
});
test('missing, duplicate, changed and cross-owner legacy resources fail closed',()=>{
 const r=load(),id='mirror-lake-core',c=r.chunks.find(c=>c.chunkId===id)!;
 assert.throws(()=>selectOriginalMirrorTown({...r,chunks:r.chunks.filter(x=>x!==c)}));
 assert.throws(()=>selectOriginalMirrorTown({...r,chunks:[...r.chunks,c]}));
 assert.throws(()=>selectOriginalMirrorTown({...r,chunks:r.chunks.map(x=>x===c?{...c,instances:[...c.instances,...c.instances]}:x)}));
 assert.throws(()=>selectOriginalMirrorTown({...r,chunks:[...r.chunks,{...c,chunkId:'wrong-owner',domainId:'town'}]}));
 r.sharedAssets![c.instances[0].assetId].visual.lods[0].sha256='0'.repeat(64);
 assert.throws(()=>selectOriginalMirrorTown(r));
});
