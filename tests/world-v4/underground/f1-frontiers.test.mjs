import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root='assets-source/world-v4/underground/c6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const r=read(root+'registry-candidate.json'), first=read(root+'first-item-mine-camp.json'), caps=read(root+'f1-frontier-caps.json');
import {SupportIndex,parseCollisionSidecar,toSupportColliders} from './f1-original-support.mjs';
import {assertPinned} from './pinned-file.mjs';
const ix=new SupportIndex(),domainId='underground/mine';
function add(c,override){
 const map=new Map(c.assets.map(a=>[a.assetId,a]));
 for(const i of c.instances){const a=map.get(i.assetId), t=override??i.transform;
  const q=toSupportColliders(parseCollisionSidecar(read('public'+a.collision.uri),a.assetId),i.instanceId,t);
  for(const row of [...q.floors,...q.blockers])ix.insert({...row,domainId,chunkId:c.chunkId,instanceId:i.instanceId});
 }
}
for(const c of r.registryPayload.chunks.filter(c=>first.selection.chunkIds.includes(c.chunkId)))add(c);
const blocked=(p)=>ix.bodyBlocked({east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8,domainId,supportHeight:p[2]});
const floor=p=>ix.query({east:p[0],north:p[1],heightH:p[2]+.03,maxDrop:.06,domainId});
test('real cap assets close only omitted physical neighbours',()=>{
 assert.equal(caps.mountAllowed,false);
 assertPinned(root+'registry-candidate.json',caps.sourceRegistrySha256);
 for(const cap of caps.caps){
  assertPinned(cap.manifest,cap.manifestSha256);
  assert.ok(!first.selection.chunkIds.includes(cap.omittedNeighbour));
  assert.equal(cap.closedMeshPassed,15);
  const m=read(cap.manifest);add(m,{position:cap.worldOrigin,rotation:cap.rotation,scale:[1,1,1]});
  const safe=cap.safeInteriorAnchor;
  assert.ok(floor(safe)); assert.equal(blocked(safe),false,cap.pack+' blocks interior');
  assert.equal(blocked(cap.worldOrigin),true,cap.pack+' lacks solid closure');
  for(const a of m.assets){assert.ok(fs.existsSync('public'+a.collision.uri));for(const l of a.visual.lods)assert.ok(fs.existsSync('public'+l.uri));}
 }
});
test('retained two local routes remain supported with both closures installed',()=>{
 let n=0;
 for(const q of first.offline.routes)for(let k=1;k<q.points.length;k++){
  const a=q.points[k-1],b=q.points[k],ct=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.25);
  for(let j=0;j<=ct;j++){const p=a.map((v,i)=>v+(b[i]-v)*j/ct);assert.ok(floor(p));assert.equal(blocked(p),false,q.id);n++;}
 }
 assert.equal(n,2400);
});
