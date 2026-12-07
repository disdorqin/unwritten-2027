import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WorldPartitionIndex,type PartitionManifest,type PartitionRoom} from '../../../src/client/engine/world/world-partition';
import type {CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
const root='public/models/world-v4/underground/runtime/';
const read=<T>(name:string):T=>JSON.parse(readFileSync(root+name,'utf8'));
const reg=read<CompiledRegistry>('c-full-closed-r2.registry.json');
const manifest=read<PartitionManifest>('c-full-closed-r2.partition.json');
const make=()=>{const index=new WorldPartitionIndex();for(const c of reg.chunks)index.registerChunk(c);return index};
const center=(r:PartitionRoom)=>r.origin.map((v,i)=>v+r.axes.reduce((s,a,j)=>s+a[i]*r.size[j]/2,0));
test('UW-WP exact oriented room volume, physical portal hints and domain isolation on all 94 real chunks',()=>{
 const index=make();index.attach(manifest);
 assert.deepEqual(index.counts,{chunks:94,rooms:195,portals:121});
 for(const r of manifest.rooms){
  const [e,n,h]=center(r);
  assert.ok(index.roomsAt(r.domainId,e,n,h).some(x=>x.id===r.id),r.id);
  assert.equal(index.roomsAt('absent-domain',e,n,h).length,0);
  assert.ok(index.hints(r.domainId,{east:e,north:n,height:h}).current.has(r.chunkId));
 }
 let excluded=0;
 for(const r of manifest.rooms){
  const h=center(r)[2];
  for(const e of [r.bounds.min[0],r.bounds.max[0]])for(const n of [r.bounds.min[1],r.bounds.max[1]]){
   const q=[e,n,h].map((v,i)=>v-r.origin[i]);
   if(r.axes.some((a,i)=>{const x=a.reduce((s,v,j)=>s+v*q[j],0);return x<-.001||x>r.size[i]+.001})){
    assert.ok(!index.roomsAt(r.domainId,e,n,h).some(x=>x.id===r.id));excluded++;
   }
  }
 }
 assert.ok(excluded>0,'real rotated volumes must reject false AABB positives');
 const cross=manifest.portals.filter(p=>p.a.domainId!==p.b.domainId);assert.equal(cross.length,2);
 for(const p of cross){
  const [east,north,height]=p.point;
  assert.ok(!index.hints(p.a.domainId,{east,north,height}).adjacent.has(p.b.chunkId));
 }
 assert.equal(new Set(manifest.rooms.map(r=>r.id)).size,195);
 assert.equal(manifest.unresolved.length,67);
 const copy=index.roomsAt(manifest.rooms[0].domainId,...center(manifest.rooms[0]) as [number,number,number]);
 copy[0].id='tampered';assert.ok(!index.roomsAt(manifest.rooms[0].domainId,...center(manifest.rooms[0]) as [number,number,number]).some(r=>r.id==='tampered'));
});
test('UW-WP rejects an invalid portal before mutating the room index',()=>{
 const index=make(),bad=structuredClone(manifest);
 bad.portals[0].a.chunkId='missing';assert.throws(()=>index.attach(bad),/invalid partition portal/);
 assert.deepEqual(index.counts,{chunks:94,rooms:0,portals:0});index.attach(manifest);
});
