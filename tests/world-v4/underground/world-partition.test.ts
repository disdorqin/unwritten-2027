import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {WorldPartitionIndex,type PartitionManifest,type PartitionRoom} from '../../../src/client/engine/world/world-partition';
import type {CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar';
import {createCFullPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';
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
test('UW-WP v3 recovers exact selected S zones and physical seams, not authorization',()=>{
 const v2=read<PartitionManifest>('c-full-closed-r2.partition-v2.json'),v3=read<PartitionManifest&{sourceAliases:{id:string;canonicalId:string;authority:string}[]}>('c-full-closed-r2.partition-v3.json');
 const p01=read<PartitionManifest>('c-p01-closed.partition-v3.json');
 assert.equal(createHash('sha256').update(readFileSync(root+'c-full-closed-r2.partition-v2.json')).digest('hex'),'b814d3070db308e7c276fde097d0a139904e74dbfad69f013f5ecc26a265b077');
 assert.deepEqual(v3.rooms.slice(0,v2.rooms.length),v2.rooms);assert.deepEqual(v3.portals.slice(0,v2.portals.length),v2.portals);
 assert.deepEqual([v3.rooms.length,v3.portals.length,v3.sourceAliases.length,v3.unresolved.length],[209,178,6,4]);
 assert.deepEqual([p01.rooms.length,p01.portals.length,p01.unresolved.length],[26,25,3]);
 assert.ok(v3.sourceAliases.every(a=>a.authority==='none'&&v3.portals.some(p=>p.id===a.canonicalId)&&!v3.portals.some(p=>p.id===a.id)));
 assert.deepEqual((v3.unresolved as {id:string}[]).map(x=>x.id),['mine/portal-26','city/portal-38','city/portal-39','palace/portal-2']);
 const added=v3.portals.slice(v2.portals.length);assert.ok(added.every(p=>p.prefetchOnly&&!p.transferAllowed&&p.authority==='none'&&p.a.domainId===p.b.domainId));
 const index=make();index.attach(v3);
 const canonicalS=createCFullPinnedJson('public/models');
 const makeS=(ids:string[])=>{
  const support=new SupportIndex();
  for(const c of reg.chunks.filter(c=>ids.includes(c.chunkId)))for(const i of c.instances){
   const a=reg.sharedAssets![i.assetId],bytes=canonicalS.get(a.collision.uri);
   assert(bytes,'server-proven exact collision bytes '+a.collision.uri);
   assert.equal(createHash('sha256').update(bytes).digest('hex'),a.collision.sha256);
   const s=toSupportColliders(parseCollisionSidecar(JSON.parse(bytes.toString('utf8')),a.assetId),i.instanceId,i.transform,{domainId:c.domainId,roomId:i.roomId,layerId:i.layerId});
   for(const item of [...s.floors,...s.blockers])support.insert({...item,chunkId:c.chunkId,instanceId:i.instanceId});
   for(const item of s.surfaces)support.registerSurface({...item,chunkId:c.chunkId,instanceId:i.instanceId});
  }
  return support;
 };
 let samples=0,closed=0,sourceOpen=0;
 for(const r of v3.rooms.slice(v2.rooms.length)){
  const source=(r as PartitionRoom&{source:{instanceId:string;notEnclosedRoom:boolean}}).source;assert.equal(source.notEnclosedRoom,true);
  const s=makeS([r.chunkId]);
  for(const u of [.2,.5,.8])for(const v of [.2,.5,.8]){
   const [east,north,height]=r.origin.map((x,i)=>x+r.axes[0][i]*r.size[0]*u+r.axes[1][i]*r.size[1]*v);
   const h=s.query({domainId:r.domainId,east,north,heightH:height+.04,maxDrop:.08});
   assert.ok(h&&Math.abs(h.topH-height)<1e-5,r.id+' '+JSON.stringify(h));
   assert.ok(index.roomsAt(r.domainId,east,north,height+.01).some(x=>x.id===r.id));samples++;
  }
  if(r.id.endsWith('/porch')){
   const p=added.find(p=>p.a.roomId===r.id)!;assert.equal(p.kind,'dynamicDoor');
   const blocked=s.bodyBlocked({domainId:r.domainId,east:p.point[0],north:p.point[1],standH:r.origin[2],radius:.27,bodyHeight:1.8});
   // Frozen P01 camp leaves are source-open, unlike the corrected C05
   // city closed placement. Prefetch metadata cannot change either state.
   if(r.domainId==='underground/mine'){assert.equal(blocked,false,p.id+' source-open leaf');sourceOpen++}
   else{assert.equal(blocked,true,p.id+' closed leaf');closed++}
  }
 }
 assert.equal(samples,126);assert.equal(closed,9);assert.equal(sourceOpen,4);
 const seams=added.filter(p=>p.a.chunkId!==p.b.chunkId);assert.equal(seams.length,4);
 const walked=[];
 for(const p of seams){
  const a=v3.rooms.find(r=>r.id===p.a.roomId)!,b=v3.rooms.find(r=>r.id===p.b.roomId)!;
  const axis=a.axes[p.id==='city/portal-11'?1:0],direction=axis.map(v=>v);
  const points=[-.7,.7,-.7].map(d=>({east:p.point[0]+d*direction[0],north:p.point[1]+d*direction[1],height:p.point[2]}));
  const support=makeS([a.chunkId,b.chunkId]),sim=new LocalWalkSim(points[0],support);sim.setDomainId(a.domainId);
  assert.ok(index.hints(a.domainId,points[0]).current.has(a.chunkId));
  assert.ok(index.hints(a.domainId,points[0]).adjacent.has(b.chunkId)||index.hints(a.domainId,points[0]).current.has(b.chunkId));
  let frames=0;
  for(const target of points.slice(1))for(let k=0;k<160;k++){
   const pose=sim.pose,dx=target.east-pose.east,dy=target.north-pose.north,d=Math.hypot(dx,dy);if(d<.006)break;
   const mag=Math.min(1,d/(7.5/60));
   sim.update(1/60,{right:dx/d*mag,forward:dy/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
   assert.ok(sim.pose.grounded&&Math.abs(sim.pose.height-target.height)<.075&&Math.hypot(sim.pose.east-pose.east,sim.pose.north-pose.north)>1e-8,p.id+' actual seam walk '+JSON.stringify(sim.pose));frames++;
   assert.ok(k<159,p.id+' walk timeout');
  }
  walked.push({id:p.id,frames,blocked:sim.blockedCount});
 }
 console.log('C_PARTITION_V3 '+JSON.stringify({samples,closed,sourceOpen,walked}));
});
test('dynamic blocker replacement requires the exact currently owned collider objects',()=>{
 const s=new SupportIndex();
 const a={id:'a',canonicalId:'a',sourceCanonicalId:'asset:a',domainId:'d',chunkId:'c',instanceId:'door',footprint:{west:0,east:1,south:0,north:1},topH:2,bottomH:0,walkable:false};
 const b={...a,id:'b',canonicalId:'b',sourceCanonicalId:'asset:b',instanceId:'other'};
 s.insert(a);s.insert(b);
 const moved={...a,footprint:{west:4,east:5,south:0,north:1}};
 assert.equal(s.replaceOwnedColliders([structuredClone(a)],[moved]),false);
 assert.equal(s.replaceOwnedColliders([a,b],[moved,{...b,instanceId:'bad'}]),false);
 assert.ok(s.bodyBlocked({east:.5,north:.5,standH:0,radius:.27,domainId:'d'}));
 assert.equal(s.replaceOwnedColliders([a],[moved]),true);
 assert.equal(s.replaceOwnedColliders([a],[a]),false);
 assert.ok(s.bodyBlocked({east:4.5,north:.5,standH:0,radius:.27,domainId:'d'}));
 assert.equal(s.size,2);
 assert.equal(s.replaceOwnedColliders([moved],[a]),true);assert.equal(s.size,2);
});
test('UW-WP rejects an invalid portal before mutating the room index',()=>{
 const index=make(),bad=structuredClone(manifest);
 bad.portals[0].a.chunkId='missing';assert.throws(()=>index.attach(bad),/invalid partition portal/);
 assert.deepEqual(index.counts,{chunks:94,rooms:0,portals:0});index.attach(manifest);
});
