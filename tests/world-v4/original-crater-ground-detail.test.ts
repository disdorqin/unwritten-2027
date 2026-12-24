import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {craterGroundDetailManifest,craterGroundDetailTexture,craterGroundDetailVisuals} from '../../src/shared/original-crater-ground-detail-pins';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {loadOriginalWestCraterWalk} from '../../src/client/engine/world/original-west-crater-walk';
const read=(p:{uri:string;sha256:string;bytes:number})=>{
 const b=readFileSync('public'+p.uri);assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);return b;
};
const parse=(b:Buffer)=>{const n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n).toString());return {j,bin:b.subarray(28+n)}};
const bytes=(g:ReturnType<typeof parse>,i:number)=>{
 const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView];return g.bin.subarray((v.byteOffset??0)+(a.byteOffset??0),(v.byteOffset??0)+v.byteLength)
};
const triangles=(g:ReturnType<typeof parse>,p:any)=>{
 const a=g.j.accessors[p.indices],b=bytes(g,p.indices),out:string[]=[];
 assert.equal(a.componentType,5125);
 for(let i=0;i<a.count;i+=3)out.push([0,1,2].map(k=>b.readUInt32LE((i+k)*4)).join(','));
 return out;
};
test('original ground detail leaves every original triangle, position, normal and prop color intact',async()=>{
 const manifest=JSON.parse(read(craterGroundDetailManifest).toString());
 const texture=read(craterGroundDetailTexture);assert.equal(texture.readUInt32BE(16),2048);assert.equal(texture.readUInt32BE(20),2048);
 assert.equal(manifest.sourceShaderGitBlob,'522a2aa4979867d644bb205104e013ffb567d77a');
 let totalGround=0;
 for(const row of manifest.cells){
  const old=parse(read(row.original)),next=parse(read(row.visual)),first=old.j.meshes[0].primitives[0],parts=next.j.meshes[0].primitives;
  assert.equal(parts.length,2);assert.deepEqual(parts[0].attributes,first.attributes);
  for(const p of parts)for(const attr of ['POSITION','NORMAL'])assert.deepEqual(bytes(next,p.attributes[attr]),bytes(old,first.attributes[attr]));
  assert.deepEqual(bytes(next,parts[0].attributes.COLOR_0),bytes(old,first.attributes.COLOR_0));
  assert.deepEqual(next.j.materials[parts[0].material],old.j.materials[first.material]);
  assert.equal(parts[1].attributes.COLOR_0,undefined);assert.equal(next.j.images[0].uri,'ground-detail.png');assert.equal(next.j.materials[parts[1].material].pbrMetallicRoughness.baseColorTexture.index,0);
  const ground=triangles(next,parts[1]);totalGround+=ground.length;assert.equal(ground.length,row.groundTriangles);
  assert.deepEqual([...triangles(next,parts[0]),...ground].sort(),triangles(old,first).sort());
 }
 assert.equal(totalGround,76965);assert.equal(manifest.sourceGroundTriangles,77110);
 const host=await createWestCraterStatic('public/models');assert.equal((await host.read(craterGroundDetailTexture.uri))!.mime,'image/png');
 const split=JSON.parse(readFileSync('public/models/world-v4/legacy/original-crater-workshop-split-r3/manifest.json','utf8'));
 const selected=await loadOriginalWestCraterWalk({fetchBytes:async u=>Uint8Array.from((await host.read(u.split('?')[0]))!.bytes).buffer});
 for(const row of manifest.cells){const a=selected.registry.sharedAssets![row.assetId];assert.equal(a.visual.lods[0].uri,row.visual.uri);const pins=selected.visualDependencies.get(row.visual.uri)!;assert.equal(pins.length,2);assert.ok(pins.some(x=>x.sha256===craterGroundDetailTexture.sha256));assert.deepEqual(a.collision,split.cells.find((c:any)=>c.assetId===row.assetId).asset.collision);}
});
