/** Use actual AB v2 exact-surface S lease, not a D collision engine. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const AB='1616ad85f625d9c15a7daec042e72191ee562d0a',B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-landing-kit/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(V+'variant.json'),cache=path.join(process.cwd(),'.evidence/d19-kit-ab',AB);
assert(v.candidateOnly&&!v.mountAllowed);for(const a of v.assetDefinitions){assert.equal(sha('public'+a.uri),a.sha256);assert.equal(read(a.sidecar).assetId,a.assetId);}
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href),{SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex();let fetches=0;const reg=new SupportResourceRegistry(index,async uri=>{fetches++;assert(uri.endsWith('.support.json'));return read(uri);});
const ramp=v.assetDefinitions.find(a=>a.assetId.endsWith('.ramp')),rows=[];let supportSamples=0,clearSamples=0,railBlocks=0,wrongDomain=0,held=0,maxError=0;
for(const f of v.geometryProofs){const packet=read(f),domainId=packet.site;for(const r of packet.rows){
 if(!r.rampCertified){held++;continue;}
 const gear=v.assetDefinitions.find(a=>a.assetId===r.gearAsset),roomId='deployed-'+r.role,chunkId='candidate-'+r.role,pose={position:r.gearPlacementENH,rotation:[0,0,0,1],scale:[1,1,1]};
 const gs={assetId:gear.assetId,revision:gear.revision,uri:gear.sidecar,domainId,roomId,chunkId,instanceId:'gear',transform:pose};
 const rs={assetId:ramp.assetId,revision:ramp.revision,uri:ramp.sidecar,domainId,roomId,chunkId,instanceId:'ramp',transform:r.rampTransformENH};
 const a=await reg.acquire(gs),b=await reg.acquire(rs);assert.equal(a.surfaceIds.length,0);assert.equal(b.surfaceIds.length,1);
 assert.equal(a.colliderIds.length,16);assert.equal(b.colliderIds.length,54);
 const [e,n,h]=rs.transform.position,[,len,drop]=rs.transform.scale;
 let local=0,localRail=0;
 for(let j=1;j<100;j++){
  const f=j/100,nn=n+len*f,hh=h+drop*f;
  for(const dx of [-.28,0,.28]){
   const q={east:e+dx,north:nn,heightH:hh+.03,maxDrop:.06,domainId,roomId};
   const hit=index.query(q);assert.equal(hit?.surfaceId,b.surfaceIds[0]);const err=Math.abs(hit.topH-hh);assert(err<1e-8);maxError=Math.max(maxError,err);supportSamples++;
   const body={east:e+dx,north:nn,standH:hh,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:hh};
   assert(!index.bodyBlocked(body));clearSamples++;local++;
   assert.equal(index.query({...q,domainId:'wrong-site'}),null);assert(!index.bodyBlocked({...body,domainId:'wrong-site'}));wrongDomain++;
  }
  for(const dx of [-.6,.6]){assert(index.bodyBlocked({east:e+dx,north:nn,standH:hh,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:hh}));localRail++;railBlocks++;}
 }
 const q={east:e,north:n+len/2,heightH:h+drop/2+.03,maxDrop:.06,domainId,roomId};
 await assert.rejects(()=>reg.acquire(rs),/already exists/);
 assert(b.release());assert(a.release());assert(!a.release());assert.equal(index.query(q),null);assert.equal(index.size,0);assert.equal(reg.activeLeaseCount,0);
 rows.push({site:domainId,role:r.role,supportSamples:local,railBlocks:localRail,oneExactSurface:true,gearColliders:16,rampColliders:54,zeroResidual:true});
}}
assert.equal(rows.length,22);assert.equal(held,2);assert.equal(fetches,5);
console.log('D19_KIT_PROVIDER '+JSON.stringify({AB,rows,supportSamples,clearSamples,railBlocks,wrongDomain,maxErrorM:maxError,fetches,held,zeroResidual:true,mountAllowed:false,candidateOnly:true,scope:'AB exact ramp triangles via v2 native S lease and conservative segmented rail guards; no GLB fetch, no runtime deploy or authority'}));
