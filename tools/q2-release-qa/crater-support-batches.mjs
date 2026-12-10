// node --import tsx …/crater-support-batches.mjs <candidate checkout>
// Real production validator/cooperative builders; virtual yield cadence is NOT a game render/FPS probe.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2]),dir=path.join(root,'public/models/world-v4/legacy/c/crater-r1'),read=n=>fs.readFileSync(path.join(dir,n));
const sha=b=>createHash('sha256').update(b).digest('hex'),env=JSON.parse(read('envelope.json')),regBytes=read('registry.json');assert.equal(sha(regBytes),env.registrySha256);
const registry=JSON.parse(regBytes),physics=await import(pathToFileURL(path.join(root,'src/client/engine/physics/collision-sidecar.ts')).href);
const assets=new Map(registry.chunks.flatMap(c=>c.instances.map(i=>[i.assetId,i])));
const rows=env.resources.filter(r=>r.kind==='S').map(p=>{const b=read(path.basename(p.uri));assert.equal(sha(b),p.sha256);assert.equal(b.length,p.bytes);const {data,decodedBytes}=JSON.parse(b);const unpacked=gunzipSync(Buffer.from(data,'base64'));assert.equal(unpacked.length,decodedBytes);const doc=JSON.parse(unpacked),instance=assets.get(doc.assetId);assert.ok(instance);return {doc,instance}});assert.equal(rows.length,50);
const elapsed=(a)=>performance.now()-a;async function run(width){
 const frames=[];let outputs=0;
 for(let batch=0;batch<rows.length;batch+=width){
  let waiters=[],done=0,phase=0,frame={n:0,validateMs:0,totalMs:0};const subset=rows.slice(batch,batch+width);let at=performance.now();
  const jobs=subset.map(async({doc,instance})=>{let t=performance.now();const checked=physics.parseCollisionSidecar(doc,doc.assetId);frame.validateMs+=elapsed(t);frame.n++;
   const production=await physics.toSupportCollidersCooperative(checked,instance.instanceId,instance.transform,{domainId:'west'},{yieldFrame:()=>new Promise(r=>waiters.push(r))});outputs+=production.surfaces.length;done++});
  while(done<subset.length||phase===0){
   await Promise.resolve();await Promise.resolve();
   frame.totalMs=elapsed(at);frames.push({...frame,batch,phase});if(done===subset.length)break;
   assert.ok(waiters.length,'cooperative builder failed to yield');const wake=waiters;waiters=[];await new Promise(r=>setImmediate(r));at=performance.now();frame={n:wake.length,validateMs:0,totalMs:0};phase++;wake.forEach(r=>r());
  }await Promise.all(jobs);
 }
 const sorted=frames.slice().sort((a,b)=>a.totalMs-b.totalMs);return {width,assets:rows.length,outputs,boundaries:frames.length,maxConcurrent:Math.max(...frames.map(f=>f.n)),p95:sorted[Math.ceil(.95*sorted.length)-1].totalMs,over100:sorted.filter(f=>f.totalMs>100).length,slowest:sorted.slice(-3)};
}
console.log(JSON.stringify({scope:'Node CPU cooperative yield groups incl. validation; width 4 is stress only, not game evidence',node:process.version,runs:[await run(1),await run(4)]},null,2));
