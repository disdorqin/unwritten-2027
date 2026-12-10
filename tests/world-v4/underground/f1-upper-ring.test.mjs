import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root='assets-source/world-v4/underground/c6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const r=read(root+'registry-candidate.json'),o=read(root+'f1-upper-ring.json');
import {SupportIndex,parseCollisionSidecar,toSupportColliders} from './f1-original-support.mjs';
import {assertPinned} from './pinned-file.mjs';
test('replacement of one walkway closes the upper loop while retaining actual ground and original stairs',()=>{
 assert.equal(o.mountAllowed,false);assertPinned(root+'registry-candidate.json',o.baseSha256);
 const ix=new SupportIndex(),domainId=o.domainId,base=r.registryPayload.chunks.find(c=>c.chunkId===o.baseChunk);
 const add=(c,override)=>{const a=new Map(c.assets.map(x=>[x.assetId,x]));for(const i of c.instances){const q=toSupportColliders(parseCollisionSidecar(read('public'+a.get(i.assetId).collision.uri),i.assetId),i.instanceId,override??i.transform);for(const row of [...q.floors,...q.blockers])ix.insert({...row,domainId,chunkId:c.chunkId,instanceId:i.instanceId});}};
 assert.equal(base.instances.filter(i=>i.assetId===o.omitAsset).length,1);
 assertPinned(o.manifest,o.manifestSha256);
 for(const [uri,dep] of Object.entries(o.dependencies))assertPinned('public'+uri,dep.sha256);
 add({...base,instances:base.instances.filter(i=>i.assetId!==o.omitAsset)});
 add(read(o.manifest),{position:o.worldOrigin,rotation:o.rotation,scale:[1,1,1]});
 const floor=p=>ix.query({east:p[0],north:p[1],heightH:p[2]+.03,maxDrop:.06,domainId});
 const blocked=p=>ix.bodyBlocked({east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8,domainId,supportHeight:p[2]});
 let samples=0;
 for(const q of o.routes)for(let k=1;k<q.points.length;k++){
  const a=q.points[k-1],b=q.points[k],ct=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.1);
  for(let j=0;j<=ct;j++){const p=a.map((v,i)=>v+(b[i]-v)*j/ct);assert.ok(floor(p),q.id+' floor '+p);assert.equal(blocked(p),false,q.id+' blocked '+p);samples++;}
 }
 console.log('upper ring retained base and C6 detail:',samples,'samples');
});
