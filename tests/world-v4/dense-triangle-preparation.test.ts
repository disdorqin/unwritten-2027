import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {beginTriangleSurfaceProvider} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import type {Transform} from '../../src/shared/world-v4/schema';
const root='public/models/world-v4/legacy/original-rear-ground-r1/';
test('dense S bounds avoid spread argument overflow and retain exact source faces',()=>{
 const raw=JSON.parse(readFileSync(root+'tile-005.collision.json','utf8')).surfaces[0];
 const source=raw.vertices.map(([x,y,z]:number[])=>[x,-z,y] as const),vertices=Array.from({length:160000},(_,i)=>source[i%source.length]);
 const expected={west:Infinity,east:-Infinity,south:Infinity,north:-Infinity,bottomH:Infinity,topH:-Infinity};
 for(const v of vertices){expected.west=Math.min(expected.west,v[0]);expected.east=Math.max(expected.east,v[0]);expected.south=Math.min(expected.south,v[1]);expected.north=Math.max(expected.north,v[1]);expected.bottomH=Math.min(expected.bottomH,v[2]);expected.topH=Math.max(expected.topH,v[2])}
 const builder=beginTriangleSurfaceProvider({id:'dense',domainId:'summit',vertices,triangles:raw.triangles});
 builder.step(raw.triangles.length);const p=builder.finish();assert.deepEqual(p.bounds,expected);
 // Cut tiles can contain coincident/overlapping faces. Compare the actual
 // highest-surface result, not a selected triangle's centroid height.
 const baseline=beginTriangleSurfaceProvider({id:'source',domainId:'summit',vertices:source,triangles:raw.triangles});
 baseline.step(raw.triangles.length);const old=baseline.finish();
 for(const tri of raw.triangles.filter((_:unknown,i:number)=>i%13===0)){
  const [a,b,c]=tri.map((i:number)=>source[i]),e=(a[0]+b[0]+c[0])/3,n=(a[1]+b[1]+c[1])/3;
  assert.deepEqual(p.sample(e,n),old.sample(e,n));
 }
});
test('one-time transform validation keeps rotated/translated source S exact and fails invalid placement',()=>{
 const raw=JSON.parse(readFileSync(root+'south-tread-000.collision.json','utf8')),s=parseCollisionSidecar(raw,raw.assetId),yaw=.4,t:Transform={position:[300,676,10],rotation:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)],scale:[1.1,.9,1.05]};
 const p=toSupportColliders(s,'i',t,{domainId:'summit'}).surfaces[0];
 let samples=0;
 const v=s.surfaces![0].vertices.map(([x,y,z])=>[300+x*1.1*Math.cos(yaw)+z*.9*Math.sin(yaw),676+x*1.1*Math.sin(yaw)-z*.9*Math.cos(yaw),10+y*1.05]);
 for(const tri of s.surfaces![0].triangles){
  const [a,b,c]=tri.map(i=>v[i]);const e=(a[0]+b[0]+c[0])/3,n=(a[1]+b[1]+c[1])/3,h=(a[2]+b[2]+c[2])/3;
  if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<1e-8)continue;
  assert(Math.abs(p.sample(e,n)!.heightH-h)<1e-5);samples++;
 }
 assert(samples>500);
 assert.throws(()=>toSupportColliders(s,'i',{...t,scale:[1,0,1]},{domainId:'summit'}),/positive scale/);
 assert.throws(()=>toSupportColliders(s,'i',{...t,rotation:[0,0,0,2]},{domainId:'summit'}),/normalized rotation/);
 assert.throws(()=>toSupportColliders(s,'i',undefined,{domainId:'summit'}),/instance transform/);
});
