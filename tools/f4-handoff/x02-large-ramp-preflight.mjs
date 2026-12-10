// Run from repository root: node --import tsx tools/f4-handoff/x02-large-ramp-preflight.mjs
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const imp=p=>import(pathToFileURL(resolve(p)).href),assetRoot=resolve(process.env.F4_ASSET_ROOT??'.'),read=(p,pin)=>{const file=resolve(assetRoot,p),b=readFileSync(file);if(pin)assert.equal(createHash('sha256').update(b).digest('hex'),pin,file);return JSON.parse(b)};
const r=(n,p)=>read('assets-source/world-v4/review-d6-pre/'+n+'.json',p);
const old=r('d19-kit-candidate-x02','f5a7c01c3e9571633188a7ce7a95d54e24d94b5312f1fee6eef51b7de4e3387a'),rot=r('d19-kit-x02-rotated-receipt','61eedd35ac8ae0fba4fd19421c9c0e7d9bce8690ba76056e95a9f644ee1195da');
const {SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const variant=read('assets-source/world-v4/space/d19-landing-kit/variant.json'),ramp=variant.assetDefinitions.find(a=>a.assetId.endsWith('.ramp'));let samples=0;const roles=[];
for(const row of rot.rows){const previous=old.rows.find(k=>k.role===row.role);assert(previous&&!previous.rampCertified&&!previous.rampTransformENH);assert.equal(row.mountAllowed,false);assert.equal(row.rampCertified,true);
 const i=new SupportIndex(),reg=new SupportResourceRegistry(i,async uri=>read(uri)),domainId=rot.site,roomId='deployed-'+row.role;
 const lease=await reg.acquire({assetId:ramp.assetId,revision:ramp.revision,uri:ramp.sidecar,domainId,roomId,chunkId:'rotated-'+row.role,instanceId:'ramp',transform:row.rampTransformENH});
 try{const [e,n,h]=row.rampTransformENH.position,[,length,rise]=row.rampTransformENH.scale;assert.deepEqual(row.rampTransformENH.rotation,[0,0,1,0]);
 for(let k=1;k<100;k++)for(const dx of [-.28,0,.28]){const t=k/100,north=n-length*t,standH=h+rise*t,q={east:e+dx,north,heightH:standH+.03,maxDrop:.06,domainId,roomId};
 const hit=i.query(q);assert.equal(hit?.surfaceId,lease.surfaceIds[0]);assert(Math.abs(hit.topH-standH)<1e-8);assert(!i.bodyBlocked({east:q.east,north,standH,radius:.28,bodyHeight:1.8,domainId,roomId,supportHeight:standH}));assert.equal(i.query({...q,north:128-north}),null);samples++;}
 roles.push({role:row.role,validToeENH:[e,n,h],mirroredToeNotThisRamp:[e,128-n,h]});}finally{lease.release();}
 assert.equal(i.size,0);assert.equal(reg.activeLeaseCount,0);
}
assert.equal(samples,594);console.log(JSON.stringify({assetRoot,roles,samples,candidateOnly:true,mountAllowed:false,terrainNotTested:true}));
