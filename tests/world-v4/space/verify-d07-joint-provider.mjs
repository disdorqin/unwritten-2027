/* Exact D07 ENH source sidecars through pinned AB S-only resource registry.
 * Replays staged pose geometry, not a pressure/permission authority. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const AB='54178627425229c6444fe9b8b09f5b9f4681b4eb',root=process.cwd(),B='assets-source/world-v4/review-d6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(B+'d07-canonical-joint-v2.json');
assert(v.candidateOnly&&!v.mountAllowed);
const cache=path.join(root,'.evidence/d07-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts');
const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex();let fetches=0;
const reg=new SupportResourceRegistry(index,async uri=>{assert(uri.endsWith('-collision.json'));fetches++;return read(uri);});
const pose=(p,yaw)=>({position:p.position,rotation:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)],scale:[1,1,1]});
async function acquire(p,yaw){
 const a=v.assets.find(a=>a.name===p.asset);assert.equal(sha('public'+a.uri),a.sha256);
 return reg.acquire({assetId:a.assetId,revision:a.sha256.slice(0,16),uri:v.sidecars[a.assetId],domainId:'weiyang-hub',chunkId:'d07-joint',instanceId:p.id,transform:pose(p,yaw)});
}
const frame=v.placements.find(p=>p.asset==='frame'),mount=v.placements.find(p=>p.asset==='mount'),left=v.placements.find(p=>p.asset==='left'),right=v.placements.find(p=>p.asset==='right');
const fixed=await Promise.all([acquire(frame,0),acquire(mount,0)]);
assert.equal(fixed[0].surfaceIds.length,1);
let floor=0,maxErr=0;
for(let n=295.89;n<296.819;n+=.01)for(const e of [255.72,256,256.28]){
 const q={east:e,north:n,heightH:-5.98,maxDrop:.1,domainId:'weiyang-hub'};
 const h=index.query(q);assert(h);const expected=-6-.015+.015*(n-295.88)/.94;
 const err=Math.abs(h.topH-expected);assert(err<1e-6);maxErr=Math.max(maxErr,err);
 assert.equal(index.query({...q,domainId:'sky'}),null);floor++;
}
const body=(e,n,domainId='weiyang-hub')=>index.bodyBlocked({east:e,north:n,standH:-6,radius:.28,bodyHeight:1.8,domainId});
let ll=await acquire(left,0),rr=await acquire(right,Math.PI);
const count=ll.colliderIds.length+rr.colliderIds.length+fixed.reduce((n,l)=>n+l.colliderIds.length,0);
for(const e of [255.72,256,256.28]){assert(body(e,296.42));assert(!body(e,296.42,'sky'));}
ll.release();ll=await acquire(left,Math.PI/4);assert(body(255.1+.6/Math.SQRT2,296.42+.6/Math.SQRT2));
ll.release();ll=await acquire(left,Math.PI/2);rr.release();rr=await acquire(right,Math.PI/2);
let clear=0;for(let n=295.5;n<297.6;n+=.025)for(const e of [255.72,256,256.28]){assert(!body(e,n));clear++;}
assert(body(255.1,296.8));assert(body(256.9,296.8)); // open leaves still physical
for(const l of [ll,rr,...fixed])assert(l.release());assert.equal(index.size,0);
assert.equal(index.query({east:256,north:296.1,heightH:-5.98,maxDrop:.1,domainId:'weiyang-hub'}),null);
console.log('D07_PROVIDER '+JSON.stringify({AB,colliders:count,floorSamples:floor,maxErrorM:maxErr,openClear:clear,closedBlocked:true,occupiedSweepBlocked:true,openLeavesRemainSolid:true,wrongDomainRejected:true,resources:fetches,zeroResidual:true}));
