import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root='assets-source/world-v4/underground/c6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const r=read(root+'registry-candidate.json'),d=read(root+'f1-interiors.json');
const pin=path.resolve('.evidence/c6-shared-pinned/fb73264e8ae0e297b3fe50337d66d9ed42459059');
const {SupportIndex}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/support.ts')).href);
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/collision-sidecar.ts')).href);
test('two additive interior packs use real retained floor, keep sealed gate and do not duplicate support',()=>{
 assert.equal(d.mountAllowed,false);assert.equal(hash(root+'registry-candidate.json'),d.baseSha256);
 for(const o of d.overlays){
  const ix=new SupportIndex(),domainId=o.domainId;
  const add=(c,override)=>{const a=new Map(c.assets.map(x=>[x.assetId,x]));for(const i of c.instances){const q=toSupportColliders(parseCollisionSidecar(read('public'+a.get(i.assetId).collision.uri),i.assetId),i.instanceId,override??i.transform);for(const row of [...q.floors,...q.blockers])ix.insert({...row,domainId,chunkId:c.chunkId,instanceId:i.instanceId});}};
  // parseCollisionSidecar second argument is asset ID, not instance ID.
  const base=r.registryPayload.chunks.find(c=>c.chunkId===o.baseChunk);assert.ok(base,o.baseChunk);
  assert.equal(hash(o.manifest),o.manifestSha256);
  for(const [uri,dep] of Object.entries(o.dependencies))assert.equal(hash('public'+uri),dep.sha256);
  const blocked=p=>ix.bodyBlocked({east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8,domainId,supportHeight:p[2]});
  const floor=p=>ix.query({east:p[0],north:p[1],heightH:p[2]+.03,maxDrop:.06,domainId});
  add(base);
  const m=read(o.manifest);for(const a of m.assets)assert.equal(read('public'+a.collision.uri).floors.length,0);
  add(m,{position:o.worldOrigin,rotation:o.rotation,scale:[1,1,1]});
  let samples=0;
  for(const q of o.routes)for(let k=1;k<q.points.length;k++){
   const a=q.points[k-1],b=q.points[k],ct=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.10);
   for(let j=0;j<=ct;j++){const p=a.map((v,i)=>v+(b[i]-v)*j/ct);assert.ok(floor(p),q.id+' missing floor '+p);assert.equal(blocked(p),false,q.id+' blocked '+p);samples++;}
  }
  for(const p of o.blockedWorld)assert.equal(blocked(p),true);
  console.log(o.pack,samples,'world-space public-provider samples');
 }
});
