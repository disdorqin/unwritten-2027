import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';
import {compileRearArtScope} from '../../../tools/asset-pipeline/export-legacy/q1/rear-art-selection.mjs';
const root=new URL('../../../',import.meta.url),read=p=>readFileSync(new URL(p,root)),json=p=>JSON.parse(read(p));
const pack=json('assets-source/world-v4/legacy/q1/rear-art/package.json');

test('all four art sectors pass the existing pinned candidate intake without granting terrain or entry',async()=>{
 const {loadCandidateRegistry}=await tsImport('../../../src/client/engine/world/candidate-registry.ts',import.meta.url);
 const ids=new Set();
 for(const pin of pack.sectors){
  const {registry,envelope}=await loadCandidateRegistry(pin,{fetchBytes:async(uri)=>new Uint8Array(read('public'+uri))});
  assert.equal(envelope.entryAllowed,false);
  for(const chunk of registry.chunks)for(const instance of chunk.instances){assert(!ids.has(instance.instanceId));ids.add(instance.instanceId);}
  for(const asset of Object.values(registry.sharedAssets)){
   assert.equal(asset.kind,'repeated-static');assert.equal(asset.visual.lods.length,3);assert.equal(asset.collision.supportRequired,false);
   const s=json('public'+asset.collision.uri);assert.deepEqual([s.floors.length,s.colliders.length,s.surfaces.length],[0,0,0]);
  }
 }
 const placements=json('assets-source/world-v4/legacy/q1/rear-art/placements.json');assert.equal(ids.size,placements.placements.length);
});

test('explicit cluster LODs retain stable identity and normalized original transforms',()=>{
 assert.throws(()=>compileRearArtScope({}),/explicit/);
 assert.throws(()=>compileRearArtScope({clusterIds:['foreign']}),/unknown/);
 const p=json('assets-source/world-v4/legacy/q1/rear-art/placements.json');
 const ids=p.clusters.slice(0,10).map(c=>c.id),tiers=[0,1,2].map(lod=>compileRearArtScope({clusterIds:ids,lod}));
 const instances=t=>t.registry.chunks.flatMap(c=>c.instances),near=new Set(instances(tiers[0]).map(i=>i.instanceId));
 assert(instances(tiers[1]).length<near.size);assert(instances(tiers[2]).length<instances(tiers[1]).length);
 for(const tier of tiers)for(const i of instances(tier)){
  assert(near.has(i.instanceId));assert(Math.abs(Math.hypot(...i.transform.rotation)-1)<1e-5);
  const source=p.placements.find(p=>p.id===i.instanceId);assert.deepEqual(i.transform.position,[source.east+300,source.north+676,source.height]);
 }
 assert.deepEqual(compileRearArtScope({clusterIds:ids,lod:1}).registry,tiers[1].registry);
});
