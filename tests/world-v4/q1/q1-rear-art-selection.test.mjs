import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';
import {compileRearArtScope} from '../../../tools/asset-pipeline/export-legacy/q1/rear-art-selection.mjs';
const root=new URL('../../../',import.meta.url),read=p=>readFileSync(new URL(p,root)),json=p=>JSON.parse(read(p));
const pack=json('assets-source/world-v4/legacy/q1/rear-art/package.json');
const placements=json('assets-source/world-v4/legacy/q1/rear-art/placements.json');

test('all four near art sectors pass the existing pinned candidate intake without granting terrain or entry',async()=>{
 const {loadCandidateRegistry}=await tsImport('../../../src/client/engine/world/candidate-registry.ts',import.meta.url);
 const ids=new Set();
 for(const pin of pack.sectors){
  const {registry,envelope}=await loadCandidateRegistry(pin,{fetchBytes:async(uri)=>new Uint8Array(read('public'+uri))});
  assert.equal(envelope.entryAllowed,false);assert.equal(envelope.artScope,'near');
  for(const chunk of registry.chunks)for(const instance of chunk.instances){assert(!ids.has(instance.instanceId));ids.add(instance.instanceId);}
  for(const asset of Object.values(registry.sharedAssets)){
   assert.equal(asset.kind,'repeated-static');assert.equal(asset.visual.lods.length,3);assert.equal(asset.collision.supportRequired,false);
   const s=json('public'+asset.collision.uri);assert.deepEqual([s.floors.length,s.colliders.length,s.surfaces.length],[0,0,0]);
  }
 }
 assert.equal(ids.size,placements.placements.filter(p=>p.near).length);
});

test('far scopes carry the merged grove canopy and never the near forest detail',async()=>{
 const {loadCandidateRegistry}=await tsImport('../../../src/client/engine/world/candidate-registry.ts',import.meta.url);
 let farInstances=0,clusterAssets=0;
 for(const pin of pack.sectors){
  assert(pin.scopes?.far?.envelopeUri);
  const {registry,envelope}=await loadCandidateRegistry(pin.scopes.far,{fetchBytes:async(uri)=>new Uint8Array(read('public'+uri))});
  assert.equal(envelope.entryAllowed,false);assert.equal(envelope.artScope,'far');
  for(const chunk of registry.chunks)for(const instance of chunk.instances)farInstances++;
  for(const assetId of Object.keys(registry.sharedAssets))if(/-cluster$/.test(assetId))clusterAssets++;
 }
 assert(clusterAssets>=4,'every sector far scope must expose at least one grove cluster family');
 assert.equal(farInstances,placements.placements.filter(p=>p.far).length);
});

test('explicit scopes retain stable identity and the exact authored transforms',()=>{
 assert.throws(()=>compileRearArtScope({}),/explicit/);
 assert.throws(()=>compileRearArtScope({clusterIds:['foreign']}),/unknown/);
 assert.throws(()=>compileRearArtScope({clusterIds:['south/0:0'],scope:'sideways'}),/scope/);
 const ids=placements.clusters.slice(0,10).map(c=>c.id);
 const near=compileRearArtScope({clusterIds:ids,scope:'near'}),far=compileRearArtScope({clusterIds:ids,scope:'far'});
 const all=t=>t.registry.chunks.flatMap(c=>c.instances);
 const nearIds=new Set(all(near).map(i=>i.instanceId)),farIds=new Set(all(far).map(i=>i.instanceId));
 for(const id of farIds)assert(!/^rear-art\/f/.test(id),'far scope must not contain near forest detail');
 assert(all(far).some(i=>/-cluster$/.test(i.assetId)));
 for(const i of [...all(near),...all(far)]){
  assert(Math.abs(Math.hypot(...i.transform.rotation)-1)<2e-5);
  const source=placements.placements.find(p=>p.id===i.instanceId);
  assert.deepEqual(i.transform.position,[Math.round((source.east+300)*1e3)/1e3,Math.round((source.north+676)*1e3)/1e3,Math.round(source.height*1e3)/1e3]);
  assert.equal(source.near||source.far,true);
 }
 assert.deepEqual(compileRearArtScope({clusterIds:ids,scope:'near'}).registry,near.registry);
});
