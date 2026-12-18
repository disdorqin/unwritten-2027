/** Read-only compiled-source witness. Shapes and transforms come directly
 * from D's authored chunks, not a new floor or an entry bypass. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {originalSkyAnnexLinkPieces} from '../../src/shared/original-sky-annex-link-pins';
import type {Transform} from '../../src/shared/world-v4/schema';

const root='assets-source/world-v4/sky/',compiled=root+'d-p01-closed-runtime-v1/';
const read=(f:string)=>readFileSync(f),parse=(f:string)=>JSON.parse(read(f).toString('utf8'));
const digest=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const variants=parse(compiled+'selection.json').converted as {assetId:string;path:string;sha256:string}[];
const rows=[
 ['main-island-r2/main-island-r2-1--1-0.chunk.json','uw.sky.main-island-r2.main-terrain-1--1'],
 ['main-island-r2/main-island-r2-1-0-0.chunk.json','uw.sky.main-island-r2.main-terrain-1-0'],
 ['main-island-r2/main-island-r2-1-0-0.chunk.json','uw.sky.annex.bridge64'],
 ['residential-island-main-link-v2/sky-v4-annex-0-0.chunk.json','uw.sky.annex.terrain-0-0'],
] as const;
const index=new SupportIndex();
const owners=[];
for(const [source,id] of rows){
 const chunk=parse(root+source),watch=variants.find(v=>v.assetId===id),instance=chunk.instances.find((x:any)=>x.assetId===id);
 const asset=chunk.assets.find((x:any)=>x.assetId===id),v=asset?.visual.lods[0].uri;
 assert(watch&&instance&&v);
 const bytes=read(watch.path);assert.equal(digest(bytes),watch.sha256);
 const collision=toSupportColliders(parseCollisionSidecar(JSON.parse(bytes.toString('utf8')),id),instance.instanceId,instance.transform as Transform,{domainId:'sky'});
 for(const c of [...collision.floors,...collision.blockers])index.insert({...c,chunkId:chunk.chunkId});
 for(const c of collision.surfaces)index.registerSurface({...c,chunkId:chunk.chunkId,instanceId:instance.instanceId});
 const image=read('public'+v),pin=originalSkyAnnexLinkPieces.find(p=>p.id===id);
 if(pin){
  assert.deepEqual(pin.position,instance.transform.position);assert.deepEqual(pin.scale,instance.transform.scale);
  assert.equal(pin.visual.uri,v);assert.equal(pin.visual.bytes,image.length);assert.equal(pin.visual.sha256,digest(image));
  assert.equal(pin.support.source,watch.path);assert.equal(pin.support.bytes,bytes.length);assert.equal(pin.support.sha256,watch.sha256);
  for(const k of ['min','max'] as const)for(let j=0;j<3;j++)
   assert(Math.abs(pin.bounds[k][j]!-asset.visual.bounds[k][j]*instance.transform.scale[j]+instance.transform.position[j]*-1)<1e-6,'original annex world bounds changed');
 }
 owners.push({source,id,transform:instance.transform,v:{uri:v,bytes:image.length,sha:digest(image)},s:{bytes:bytes.length,sha:watch.sha256}});
}
type Point=[number,number];
const a:Point=[101,-5],b:Point=[101,32],c:Point=[135,32];
function route(points:Point[]){
 let samples=0,badCount=0;const bad:unknown[]=[];
 for(let i=1;i<points.length;i++){
  const [a,b]=[points[i-1]!,points[i]!],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.08);
  for(let j=0;j<=steps;j++){
   const t=j/steps,east=a[0]+t*(b[0]-a[0]),north=a[1]+t*(b[1]-a[1]),q={domainId:'sky',east,north};
   const foot=index.query({...q,heightH:750.035,maxDrop:.07});samples++;
   const blockers=index.bodyBlockingColliders({...q,standH:750,supportHeight:750,radius:.27});
   if(!foot||blockers.length){badCount++;if(bad.length<10)bad.push({east,north,floor:foot?.canonicalId,blockers:blockers.map(k=>k.canonicalId)});}
  }
 }
 return {samples,badCount,bad};
}
const hasDiagonal=(e:number)=>route([[101,-5],[e,32],[135,32]]);
const centre=route([a,b,c]);assert.equal(centre.badCount,0);
assert.equal(route([c,b,a]).badCount,0);
assert(route([[119,23],[128,23]]).badCount>0,'no fallback floor across the gap outside the original bridge');
console.log(JSON.stringify({owners,centre,reverse:route([c,b,a]),alternates:[97,99,103,105,109].map(e=>({e,...hasDiagonal(e)})),
 scope:'compiled original V/S and capsule centre/rail clearance only; not formal admission or a rendered next region'},null,2));
