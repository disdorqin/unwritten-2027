/** Real AB S registry and body-blocking queries on the new walkway.
 * Independent negative probe; doesn't mutate the full route evidence. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='e27bf2600969478284f836ed1b270f9c739dfa95',ab=path.resolve('../window-b'),domainId='candidate-x02';
const files=['src/client/engine/physics/support.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/player/walk-sim.ts','src/client/engine/physics/source-bsp.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'],hashes={};
const sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
for(const f of files){const b=execFileSync('git',['show',AB+':'+f]);assert.equal(fs.readFileSync(path.join(ab,f),'utf8').replace(/\r\n/g,'\n'),b.toString('utf8'));hashes[f]=sha(b);}
const imp=f=>import(pathToFileURL(path.join(ab,f)).href);
const {SupportIndex}=await imp(files[0]),{SupportResourceRegistry}=await imp(files[1]),{LocalWalkSim}=await imp(files[3]);
const v=read('assets-source/world-v4/space/d18-x02-ridge-walkway-v1/variant.json'),d=read(v.design),side=read(v.sidecar);
assert.equal(sha(fs.readFileSync(v.sidecar)),v.sidecarSha256);
const ix=new SupportIndex(),reg=new SupportResourceRegistry(ix,async u=>read(u));
const lease=await reg.acquire({assetId:v.assetId,revision:v.sha256.slice(0,16),uri:v.sidecar,domainId,chunkId:'guard-probe',instanceId:'walkway',transform:v.transform});
assert.equal(lease.colliderIds.length,127);
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
const cases=[{east:385,north:300,axis:'east'},{east:420,north:d.ringStartENH[1],axis:'north'},{east:470,north:d.ringStartENH[1],axis:'north'}],results=[];
for(const p of cases){
 const floor=ix.query({...p,heightH:46,maxDrop:35,domainId});assert(floor);
 for(const sign of [-1,1]){
  const s=new LocalWalkSim({east:p.east,north:p.north,height:floor.topH},ix);s.setDomainId(domainId);let f=0;
  while(s.blockedCount===0&&f<50){s.update(1/150,{...blank,right:p.axis==='east'?sign:0,forward:p.axis==='north'?sign:0});f++;}
  assert(s.blockedCount>0&&s.pose.grounded);
  const q={east:s.pose.east+(p.axis==='east'?sign*.05:0),north:s.pose.north+(p.axis==='north'?sign*.05:0),radius:.27,standH:s.pose.height,supportHeight:s.pose.height,domainId};
  const ids=ix.bodyBlockingColliders(q).map(x=>x.id);assert(ids.some(id=>lease.colliderIds.includes(id)),JSON.stringify({p,sign,q,ids}));
  results.push({p,sign,frames:f,ids});
 }
}
let roadChecks=0;
for(let n=256;n<=322;n+=.25){const hits=ix.bodyBlockingColliders({east:382,north:n,radius:.27,standH:31,supportHeight:31,domainId});assert(!hits.length);roadChecks++;}
assert(lease.release());assert.equal(ix.size,0);assert.equal(reg.activeLeaseCount,0);
console.log('D18_X02_GUARDS '+JSON.stringify({AB,hashes,guards:results,guardDenials:results.length,originalRoadUnblockedChecks:roadChecks,leaseColliderCount:127,zeroResidual:true,candidateOnly:true,mountAllowed:false,liveHost:false}));
