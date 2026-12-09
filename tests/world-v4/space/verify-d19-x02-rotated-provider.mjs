/** New rotated X02 variant consumes original public S contract.
 * The zero-yaw rejection remains recorded; never activate both variants. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const AB='1616ad85f625d9c15a7daec042e72191ee562d0a',B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-landing-kit/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(V+'variant.json'),packet=read(B+'d19-kit-x02-rotated-receipt.json'),old=read(B+'d19-kit-candidate-x02.json');
const cache=path.join(process.cwd(),'.evidence/d19-kit-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href),{SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async uri=>read(uri)),ramp=v.assetDefinitions.find(a=>a.assetId.endsWith('.ramp')),rows=[];
let supportSamples=0,railBlocks=0,maxError=0,wrongDomain=0;
for(const r of packet.rows){
 assert(r.rampCertified&&!old.rows.find(o=>o.role===r.role).rampCertified);assert.deepEqual(r.rotationENH,[0,0,1,0]);
 const gear=v.assetDefinitions.find(a=>a.assetId===r.gearAsset);for(const a of [gear,ramp])assert.equal(sha('public'+a.uri),a.sha256);
 const domainId=packet.site,roomId='deployed-'+r.role,chunkId='rotated-'+r.role;
 const a=await reg.acquire({assetId:gear.assetId,revision:gear.revision,uri:gear.sidecar,domainId,roomId,chunkId,instanceId:'gear',transform:{position:r.gearPlacementENH,rotation:r.rotationENH,scale:[1,1,1]}});
 const b=await reg.acquire({assetId:ramp.assetId,revision:ramp.revision,uri:ramp.sidecar,domainId,roomId,chunkId,instanceId:'ramp',transform:r.rampTransformENH});
 const [e,n,h]=r.rampTransformENH.position,[,len,drop]=r.rampTransformENH.scale;
 assert.equal(a.colliderIds.length,16);assert.equal(b.colliderIds.length,54);assert.equal(b.surfaceIds.length,1);
 for(let k=1;k<100;k++){const t=k/100,nn=n-len*t,hh=h+drop*t;
  for(const dx of [-.28,0,.28]){
   const q={east:e-dx,north:nn,heightH:hh+.03,maxDrop:.06,domainId,roomId};
   const hit=index.query(q);assert.equal(hit?.surfaceId,b.surfaceIds[0]);const err=Math.abs(hit.topH-hh);assert(err<1e-8);maxError=Math.max(maxError,err);
   const body={east:e-dx,north:nn,standH:hh,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:hh};
   assert(!index.bodyBlocked(body));supportSamples++;
   assert.equal(index.query({...q,domainId:'wrong-site'}),null);assert(!index.bodyBlocked({...body,domainId:'wrong-site'}));wrongDomain++;
  }
  for(const dx of [-.6,.6]){assert(index.bodyBlocked({east:e-dx,north:nn,standH:hh,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:hh}));railBlocks++;}
 }
 assert(b.release());assert(a.release());assert.equal(index.size,0);assert.equal(reg.activeLeaseCount,0);
 rows.push({role:r.role,rotation:r.rotationENH,supportSamples:297,railBlocks:198,zeroResidual:true});
}
assert.equal(rows.length,2);
console.log('D19_X02_PROVIDER '+JSON.stringify({AB,rows,supportSamples,railBlocks,wrongDomain,maxErrorM:maxError,zeroResidual:true,originalZeroYawRejected:true,candidateOnly:true,mountAllowed:false}));
