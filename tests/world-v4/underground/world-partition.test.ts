import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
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
test('UW-WP v2 preserves accepted pins and recovers authored placement identities',()=>{
 const pin=(name:string)=>createHash('sha256').update(readFileSync(root+name)).digest('hex');
 assert.equal(pin('c-p01-closed.partition.json'),'c910d77f104a1cea5d12364079d017e4de8933af013b823241e7dfd32a59561f');
 assert.equal(pin('c-full-closed-r2.partition.json'),'a9d707ee1a374d95d28a15bea4f614112bf3352652803b69ae0edc7e7a11189a');
 const next=read<PartitionManifest>('c-full-closed-r2.partition-v2.json');
 assert.deepEqual(next.rooms,manifest.rooms);
 assert.equal(next.portals.length,151);assert.equal(next.unresolved.length,37);
 for(const p of manifest.portals)assert.deepEqual(next.portals.find(x=>x.id===p.id),p);
 const added=next.portals.filter(p=>!manifest.portals.some(x=>x.id===p.id));assert.equal(added.length,30);
 assert.ok(added.every(p=>p.a.domainId===p.b.domainId&&p.transferAllowed===false&&p.prefetchOnly));
 const index=make();index.attach(next);
 const cross=added.filter(p=>p.a.chunkId!==p.b.chunkId);assert.equal(cross.length,14);
 let witnessed=0;
 for(const p of cross){
   // A source portal can lie just outside an oriented room, e.g. a porch.
   // Sample inward from the exact authored point; never invent a landing.
   const r=next.rooms.find(x=>x.id===p.a.roomId);
   if(!r)continue;
   const rel=p.point.map((v,i)=>v-r.origin[i]);
   const q=r.axes.map((axis,i)=>Math.min(r.size[i]-.0001,Math.max(.0001,axis.reduce((s,v,j)=>s+v*rel[j],0))));
   const [east,north,height]=r.origin.map((v,i)=>v+r.axes.reduce((s,axis,j)=>s+axis[i]*q[j],0));
   const hints=index.hints(r.domainId,{east,north,height});
   assert.ok(hints.current.has(r.chunkId));
   if(hints.current.has(p.b.chunkId)||hints.adjacent.has(p.b.chunkId))witnessed++;
 }
 assert.equal(witnessed,cross.length);
});
test('UW-WP rejects an invalid portal before mutating the room index',()=>{
 const index=make(),bad=structuredClone(manifest);
 bad.portals[0].a.chunkId='missing';assert.throws(()=>index.attach(bad),/invalid partition portal/);
 assert.deepEqual(index.counts,{chunks:94,rooms:0,portals:0});index.attach(manifest);
});
