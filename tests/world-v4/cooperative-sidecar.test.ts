import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parseCollisionSidecar,toSupportColliders,toSupportCollidersCooperative} from '../../src/client/engine/physics/collision-sidecar';
import type {Transform} from '../../src/shared/world-v4/schema';
const base='public/models/world-v4/legacy/original-rear-ground-r1/';
const reg=JSON.parse(readFileSync(base+'registry.json','utf8'));
const assets=Object.values(reg.sharedAssets) as {assetId:string;collision:{uri:string}}[];
const transform:Transform={position:[300,676,0],rotation:[0,0,0,1],scale:[1,1,1]};
const scope={domainId:'summit'};
test('cooperative exact rear S preserves all source surfaces, samples, and abort semantics',async()=>{
 let tris=0,facesSampled=0,yields=0,largest=0,peakSlice=0,peakSync=0;
 for(const a of assets){
  const raw=JSON.parse(readFileSync('public'+a.collision.uri,'utf8'));
  const s=parseCollisionSidecar(raw,a.assetId);
  const count=s.surfaces!.reduce((n,v)=>n+v.triangles.length,0);
  tris+=count;largest=Math.max(largest,count);
  const start=performance.now(),old=toSupportColliders(s,'i',transform,scope);
  peakSync=Math.max(peakSync,performance.now()-start);
  let last=performance.now(),localYields=0;
  const next=await toSupportCollidersCooperative(s,'i',transform,scope,{yieldFrame:async()=>{peakSlice=Math.max(peakSlice,performance.now()-last);localYields++;await new Promise<void>(r=>setImmediate(r));last=performance.now()}});
  peakSlice=Math.max(peakSlice,performance.now()-last);
  assert.equal(localYields,Math.floor((count-1)/512));yields+=localYields;
  assert.deepEqual(next.floors,old.floors);assert.deepEqual(next.blockers,old.blockers);assert.equal(next.walkableSurfaceCount,old.walkableSurfaceCount);
  assert.equal(next.surfaces.length,old.surfaces.length);
  for(let i=0;i<s.surfaces!.length;i++){
   const v=s.surfaces![i],p=next.surfaces[i],q=old.surfaces[i];
   assert.equal(p.id,q.id);assert.deepEqual(p.bounds,q.bounds);
   for(let j=0;j<v.triangles.length;j+=13){
    const pts=v.triangles[j].map(k=>v.vertices[k]),e=pts.reduce((n,x)=>n+x[0],0)/3+300,n=-pts.reduce((n,x)=>n+x[2],0)/3+676;
    assert.deepEqual(p.sample(e,n),q.sample(e,n));facesSampled++;
   }
  }
 }
 assert.equal(tris,158513);assert(yields>200);
 const a=assets.find(a=>a.assetId.endsWith('tile-001'))??assets[0],s=parseCollisionSidecar(JSON.parse(readFileSync('public'+a.collision.uri,'utf8')),a.assetId);
 const ac=new AbortController();let canceled=0;
 await assert.rejects(toSupportCollidersCooperative(s,'abort',transform,scope,{signal:ac.signal,maxTriangles:1,yieldFrame:async()=>{canceled++;ac.abort()}}),/abort/i);
 assert.equal(canceled,1);
 console.log('C_REAR_COOPERATIVE_S '+JSON.stringify({assets:assets.length,tris,facesSampled,yields,largest,peakSyncMs:peakSync,peakSliceMs:peakSlice,scope:'node CPU only; no GPU or frame guarantee'}));
});
test('cooperative exact mesh obstacles preserve original body predicate and reject incomplete preparation',async()=>{
 const raw={schemaVersion:2,assetId:'wall',source:'fixture',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[],obstacles:[{id:'wall',vertices:[[0,0,-2],[0,3,-2],[0,3,2],[0,0,2]],triangles:[[0,1,2],[0,2,3]]}]};
 const s=parseCollisionSidecar(raw,'wall'),old=toSupportColliders(s,'i',transform,scope);let yields=0;
 const next=await toSupportCollidersCooperative(s,'i',transform,scope,{maxTriangles:1,yieldFrame:async()=>{yields++}});
 assert.equal(yields,1);
 for(let e=299;e<=301;e+=.125)for(let h=-2;h<=4;h+=.25){
  const q={east:e,north:676,standH:h,radius:.27,bodyHeight:1.8};
  assert.equal(next.surfaces[0].blocksBody!(q),old.surfaces[0].blocksBody!(q));
 }
 assert.equal(next.walkableSurfaceCount,0);assert.equal(next.surfaces[0].sample(300,676),null);
 await assert.rejects(toSupportCollidersCooperative(s,'i',transform,scope,{maxTriangles:0,yieldFrame:async()=>{}}),/invalid collision preparation batch/);
});
