/* Actual AB support registry replay of four revised TLS leaves and fixed bearings. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const AB='e2db9d46956060e0b8609ebedf913802c78594a2',root=process.cwd(),B='assets-source/world-v4/space/',read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(B+'d09-hatch-mount/variant.json'),r=read('assets-source/world-v4/review-d6-pre/registry-candidate.json');
assert(v.candidateOnly&&!v.mountAllowed);assert.equal(sha('public'+v.sourceLeaf.uri),v.sourceLeaf.sha256);assert.equal(sha('public'+v.mountAsset.uri),v.mountAsset.sha256);
const cache=path.join(root,'.evidence/d08-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href),{SupportIndex}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async uri=>read(uri)),domainId='weiyang-hub',fixed=[],moving=new Map();
const base=id=>r.placements['port-'+id+'-cabin-17'].compiledTransform.position;
const pose=(p,yaw)=>({position:p,rotation:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)],scale:[1,1,1]});
const pos=id=>base(id).map((x,j)=>x+v.shiftInAssemblyWorldENH[j]);
async function leaf(id,yaw){const old=moving.get(id);if(old)assert(old.release());const l=await reg.acquire({assetId:v.newLeafAssetId,revision:v.sourceLeaf.sha256.slice(0,16),uri:v.leafSidecar,domainId,chunkId:'d09-hatch',instanceId:id+'-leaf',transform:pose(pos(id),yaw)});moving.set(id,l);}
const blocked=(e,n,domain=domainId)=>index.bodyBlocked({east:e,north:n,standH:-6,radius:.28,bodyHeight:1.8,domainId:domain});
let closed=0,clear=0,opposite=0;
for(const id of v.shipIds){const a=v.mountAsset;fixed.push(await reg.acquire({assetId:a.assetId,revision:a.sha256.slice(0,16),uri:a.sidecar,domainId,chunkId:'d09-hatch',instanceId:id+'-mount',transform:pose(base(id),0)}));await leaf(id,0);}
for(const id of v.shipIds){const [e,n]=pos(id);for(const de of [.57,.85,1.13]){assert(blocked(e+de,n));assert(!blocked(e+de,n,'sky'));closed++;}await leaf(id,-Math.PI/2);for(const de of [.57,.85,1.13])for(let dn=-1.5;dn<=1.5;dn+=.05){assert(!blocked(e+de,n+dn));clear++;}assert(blocked(e,n-.8));for(const other of v.shipIds.filter(x=>x!==id)){const [x,y]=pos(other);assert(blocked(x+.85,y));opposite++;}await leaf(id,0);}
const colliders=[...fixed,...moving.values()].reduce((s,l)=>s+l.colliderIds.length,0);for(const l of [...fixed,...moving.values()])assert(l.release());assert.equal(index.size,0);assert.equal(reg.activeLeaseCount,0);
console.log('D09_PROVIDER '+JSON.stringify({AB,ships:4,colliders,closed,clear,otherClosed:opposite,zeroResidual:true,candidateOnly:true,mountAllowed:false}));
