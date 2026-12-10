import {withClosedReceiptResources} from '../../../tools/asset-pipeline/import-source/closed-receipt-pin.mjs';
/** Independent C asset intake against exact latest AB source. No AB files
 * edited; the ephemeral pinned copy is in the existing C evidence directory. */
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='54f8be10f3454387cbd2aaf87a2a87f5ffc92873',base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p)),digest=x=>sha(JSON.stringify(x)),blob=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:64*1024*1024});
const freeze=read(base+'c-final-selection-freeze.json'),root=path.resolve('.evidence/c6-shared-pinned',AB),sources=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/presence/world-domain-registry.ts','src/presence/protocol.ts'];
for(const p of sources){const b=blob(AB,p),f=path.join(root,p);if(!fs.existsSync(f)){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);}assert.equal(hash(f),sha(b));}
if(!fs.existsSync(path.join(root,'package.json')))fs.writeFileSync(path.join(root,'package.json'),'{"type":"module"}');
const {buildCompiledRegistry:compile}=await import(pathToFileURL(path.join(root,sources[0])).href);
const opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const packet=(script,mode)=>JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/underground-'+script+'.mjs','--selection-packet='+mode],{maxBuffer:64*1024*1024,encoding:'utf8'}));
test('latest AB compiler actual fixed C resources: owner, dependency and resource conflict negatives',()=>{
 // Frozen full selections are rechecked separately, not needed for the
 // fresh isolated adversarial compiler calls. Use actual registry assets.
 const chunks=read(base+'registry-candidate.json').registryPayload.chunks,by=new Map();for(const ch of chunks)for(const a of ch.assets){const q=by.get(a.assetId)??[];q.push({ch,a});by.set(a.assetId,q);}
 const shared=[...by.values()].find(x=>x.length>=2&&x[0].a.dependencies.length===0&&x.slice(0,2).every(q=>q.ch.instances.some(i=>i.assetId===q.a.assetId)));
 assert(shared,'real shared definition required');const a=shared[0].a,id=a.assetId;
 // Keep two actual chunk records/placements and their exact real GLB/S
 // assets. Deliberately mutate cloned definitions only; never touch files.
 const tiny=shared.slice(0,2).map(({ch,a})=>({...structuredClone(ch),assets:[structuredClone(a)],instances:[structuredClone(ch.instances.find(i=>i.assetId===id))]}));
 const accepted=compile(tiny,opts);assert.equal(Object.keys(accepted.sharedAssets).length,1);
 const other=[...by.values()].find(x=>x[0].a.assetId!==id&&x[0].a.dependencies.length===0&&x[0].a.visual.lods[0].uri!==a.visual.lods[0].uri)[0].a;
 const depId=other.assetId,negative=[];
 function reject(name,make,re){const q=structuredClone(tiny);make(q);assert.throws(()=>compile(q,opts),re,name);negative.push(name);}
 reject('owner-conflict',q=>q[1].assets[0].owner='C/incorrect-owner',/conflicting shared asset/);
 reject('revision-conflict',q=>q[1].assets[0].revision+='-bad',/conflicting shared asset/);
 reject('visual-identity-conflict',q=>q[1].assets[0].visual.lods[0].uri=other.visual.lods[0].uri,/conflicting shared asset/);
 reject('dependency-list-conflict',q=>{q[0].assets.push(structuredClone(other));q[1].assets.push(structuredClone(other));q[1].assets[0].dependencies=[depId];},/conflicting shared asset/);
 reject('unresolved-dependency',q=>{for(const ch of q)ch.assets[0].dependencies=['uw.c.intake.missing'];},/unresolved registry dependency|invalid chunk/);
 reject('cross-chunk-dependency-cycle',q=>{for(const ch of q)ch.assets[0].dependencies=[depId];const b=structuredClone(other);b.dependencies=[id];q[1].assets.push(b);},/dependency cycle|invalid chunk/);
 reject('duplicate-dependency',q=>{for(const ch of q){ch.assets.push(structuredClone(other));ch.assets[0].dependencies=[depId,depId];}},/invalid dependency list|invalid chunk/);
 reject('wrong-instance-owner',q=>q[1].instances[0].domainId='underground/incorrect',/ownership mismatch|invalid chunk/);
 reject('duplicate-instance',q=>q[1].instances[0].instanceId=q[0].instances[0].instanceId,/duplicate instance/);
 reject('duplicate-chunk',q=>{q[1]=structuredClone(q[0]);},/duplicate chunk/);
 reject('outside-resource',q=>q[1].assets[0].visual.lods[0].uri='/models/../outside.glb',/unsafe resource URI/);
 const positive=structuredClone(tiny);for(const ch of positive){ch.assets.push(structuredClone(other));ch.assets[0].dependencies=[depId];}const first=compile(positive,opts);for(const ch of positive)ch.assets[1].revision+='-changed';const changed=compile(positive,opts);assert.notEqual(first.sharedAssetDigests[id],changed.sharedAssetDigests[id]);
 console.log('C_AB_INTAKE '+JSON.stringify({referenceAB:AB,sources:sources.map(p=>({path:p,sha256:sha(blob(AB,p))})),sharedAsset:id,dependency:depId,negative,dependencyClosureChanged:true,candidateOnly:true,mountAllowed:false}));
});
test('latest AB compiler fixed nine chunk first item',()=>{const f=freeze.selectionModes[0],p=packet(f.script,f.mode),digestForOrder=withClosedReceiptResources(p.resources,roots=>{const a=digest(compile(p.chunks,roots));assert.equal(a,digest(compile([...p.chunks].reverse(),roots)));return a;});assert.equal(digestForOrder,f.ABCompiledSha256);console.log('C_AB_FIRST_ITEM '+JSON.stringify({referenceAB:AB,mode:f.mode,sha256:digestForOrder,counts:f.counts,mountAllowed:false}));});
test('actual latest AB wire codec on five-domain old feet, wrong-frame decode and rollback',async()=>{
 const R=await import(pathToFileURL(path.join(root,sources[4])).href),W=await import(pathToFileURL(path.join(root,sources[5])).href),data=read(base+'domain-admission-final.json'),point=p=>({east:p[0],north:p[1],height:p[2]}),vec=p=>[p.east,p.north,p.height];
 const make=old=>{const m=R.validatePresenceWorldDomains(R.defaultPresenceWorldDomains);for(const f of freeze.choices){const z=old?f.old.size:f.extent;m.set(f.id,{id:f.id,origin:point(old?f.old.origin:f.origin),width:z[0],depth:z[1],height:z[2]});}return m;};
 const old=make(true),next=make(false);let feet=0,sameWire=0,wrongFrameRejectedOrShifted=0,maxError=0,checkpointUntouched=0;
 const encode=(map,id,p)=>{const v=R.worldFootToPresenceLocal(map.get(id),point(p));if(!v)return;const cm=vec(v).map(x=>Math.round(x*100));return W.writeSnapshot([{id:1,east:cm[0],north:cm[1],height:cm[2],yaw:0,seq:1}]);};
 const decode=(map,id,w)=>{const q=W.readRecord(w.subarray(1));return R.presenceLocalFootToWorld(map.get(id),point([q.east,q.north,q.height].map(x=>x/100)));};
 for(const f of data.oldFeet){const before=JSON.stringify(f.checkpoint),a=encode(old,f.domain,f.world),b=encode(next,f.domain,f.world);assert(a&&b);assert.equal(a.toString('hex'),f.old.wireHex);assert.equal(b.toString('hex'),f.proposed.wireHex);
 for(const [m,w] of [[old,a],[next,b]]){const back=decode(m,f.domain,w);assert(back);const e=Math.max(...vec(back).map((v,i)=>Math.abs(v-f.world[i])));assert(e<=.005001);maxError=Math.max(maxError,e);}
 if(a.equals(b))sameWire++;else{const invalid=decode(old,f.domain,b);assert(!invalid||Math.max(...vec(invalid).map((v,i)=>Math.abs(v-f.world[i])))>1);wrongFrameRejectedOrShifted++;}
 // Rollback from a durable world foot re-encodes original bytes, never
 // decodes expanded-frame bytes using the old origin.
 assert(encode(old,f.domain,vec(f.checkpoint.foot)).equals(a));assert.equal(JSON.stringify(f.checkpoint),before);checkpointUntouched++;feet++;}
 let expansionOnly=0;for(const f of freeze.choices){const corners=Array.from({length:8},(_,k)=>f.origin.map((x,i)=>x+((k>>i)&1?f.extent[i]-.01:.01)));assert(corners.every(p=>encode(next,f.id,p)));assert(corners.some(p=>!encode(old,f.id,p)));expansionOnly++;}
 for(const t of data.transitions){const a=encode(next,t.from,t.world),b=encode(next,t.to,t.world);assert(a&&b);assert.equal(a.toString('hex'),t.fromWire.wireHex);assert.equal(b.toString('hex'),t.toWire.wireHex);assert(!t.approved);}assert.equal(feet,34);assert.equal(wrongFrameRejectedOrShifted,27);assert.equal(sameWire,7);assert.equal(expansionOnly,5);
 console.log('C_AB_WIRE '+JSON.stringify({referenceAB:AB,feet,sameWire,wrongFrameRejectedOrShifted,maxError,checkpointUntouched,expansionOnly,rollback:'re-encode old world feet; no actual checkpoint persistence/negotiation',mountAllowed:false}));
});
