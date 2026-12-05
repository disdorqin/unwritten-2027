/* Pinned AB contract read-only audit. No host, no domain index/mount.
 * Uses exact git blob imports from the approved AB commit, not local copies
 * of D's older shared code. Evidence cache is isolated and untracked. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const root=process.cwd(),out=path.join(root,'assets-source/world-v4/review-d6-pre');
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const E=load(path.join(out,'registry-candidate.json'));
assert.equal(E.candidateOnly,true);assert.equal(E.mountAllowed,false);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',E.referenceAB);
const files=['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','src/presence/world-domain-registry.ts'];
const imported={};
for(const f of files){
 const bytes=execFileSync('git',['show',E.referenceAB+':'+f],{maxBuffer:20*1024*1024});
 if(E.pinnedAB[f])assert.equal(hash(bytes),E.pinnedAB[f],f);
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes);
 imported[f]=hash(bytes);
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {validateChunk}=await imp(files[2]);
const {quatToRender,enToRender}=await imp(files[1]);
const {parseCollisionSidecar,toSupportColliders}=await imp(files[3]);
const {SupportIndex}=await imp(files[4]);
const {defaultPresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld}=await imp(files[6]);
const old=new Map(defaultPresenceWorldDomains.map(d=>[d.id,d]));
const C=E.registryPayload.chunks,assets=new Map(),instances=new Set(),placementIds=new Set(),byCategory={},warnings=[],blocked={};
let resolvedPlacements=0,colliders=0,rawRejected=0,closedBoxPlacements=0,rotChecks=0,scales=0;
const almost=(a,b,eps=1e-7)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<eps);
const mul=(a,b)=>{const [x,y,z,w]=a,[X,Y,Z,W]=b;return[w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]};
const equivalence=(a,b)=>almost(a,b)||almost(a,b.map(x=>-x));
const sIndex=new SupportIndex();
const v2=new Map();
for(const [id,s] of Object.entries(E.sidecarIndex)){
 const raw=load(path.join(root,s.source.path));
 if(s.v2Candidate){
  const data=load(path.join(root,s.v2Candidate.path));
  const resolved=parseCollisionSidecar(data,id);
  assert.equal(resolved.floors.length,0);
  v2.set(id,resolved);
 }else{
  // Every unsupported original is deliberately sent to the real parser
  // without substituting an empty sidecar. Capture the actual rejection.
  try{parseCollisionSidecar(raw,id);assert.fail('unexpected raw supported: '+id)}
  catch(err){assert(!String(err).includes('unexpected raw supported'));rawRejected++;blocked[id]=String(err.message)}
 }
}
for(const c of C){
 const r=validateChunk(c);assert(r.ok,JSON.stringify(r.errors));warnings.push(...r.warnings.map(w=>({chunkId:c.chunkId,...w})));
 for(const a of c.assets){if(assets.has(a.assetId))assert.deepEqual(assets.get(a.assetId),a);else assets.set(a.assetId,a)}
 for(const i of c.instances){
  assert(!instances.has(i.instanceId));instances.add(i.instanceId);assert.equal(i.stateBinding,undefined);
  const p=E.placements[i.instanceId],fr=E.packages[p.package].frame.outerAssemblyTransform;
  assert.equal(E.placementAliases[p.package+':'+p.sourceInstanceId],i.instanceId);
  const src=p.sourceTransform,t=i.transform,angle=fr.yawRadians;
  assert(equivalence(quatToRender(t.rotation),mul([0,Math.sin(angle/2),0,Math.cos(angle/2)],src.rotation)),i.instanceId);
  assert(almost([t.scale[0],t.scale[2],t.scale[1]],src.scale));rotChecks++;
  if(src.scale[1]!==src.scale[2])scales++;
  const [e,n,h]=src.position,[E0,N0,H0]=fr.translationENH;
  assert(almost(t.position,[E0+Math.cos(angle)*e-Math.sin(angle)*n,N0+Math.sin(angle)*e+Math.cos(angle)*n,H0+h]));
  const side=E.sidecarIndex[i.assetId];byCategory[side.category]=(byCategory[side.category]??0)+1;
  if(!v2.has(i.assetId))continue;
  const S=toSupportColliders(v2.get(i.assetId),i.instanceId,t);
  assert.equal(S.truncated,false);assert.equal(S.floors.length,0);resolvedPlacements++;
  if(side.category==='dynamic-closed-box-candidate')closedBoxPlacements++;
  for(const co of S.blockers){
   assert(!placementIds.has(co.id));placementIds.add(co.id);assert(co.polygon?.length===4);
   // Query in isolation to prove exact placement and reject a point inside.
   sIndex.insert(co);const [a,b,c,d]=co.polygon;
   const center=[(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4];
   if(co.topH-co.bottomH>.026)assert(sIndex.bodyBlocked({east:center[0],north:center[1],standH:co.bottomH-.02,radius:.001,bodyHeight:1.8}),co.id);
   assert.equal(sIndex.query({east:center[0],north:center[1],heightH:co.topH,maxDrop:2}),null);
   assert(sIndex.remove(co.id));colliders++;
  }
 }
}
assert.equal(sIndex.size,0);assert.equal(C.length,704);assert.equal(assets.size,806);assert.equal(instances.size,2529);
assert.equal(rawRejected,806-v2.size);
for(const [id,a] of assets){assert.deepEqual(a,E.assetDefinitions[id]);for(const d of a.dependencies)assert(assets.has(d))}
for(const p of E.parentAlternatives){
 assert.equal(p.children.length,64);assert(p.children.every(k=>C.some(c=>c.chunkId===k)));
 const c=C.find(c=>c.chunkId===p.parent);assert(c.assets.every(a=>!a.collision.supportRequired&&v2.get(a.assetId)?.floors.length===0&&v2.get(a.assetId)?.colliders.length===0))
}
// Original wire bounds vs actual proposed content; no coordinate migration.
// For new planets the old domain is a comparison only, not a transfer target.
const comparisons=[];
for(const [pkg,p] of Object.entries(E.packages)){
 const ref=p.frame.legacyReferenceOnly,dom=old.get(ref);
 if(!dom)continue;
 const cc=C.filter(c=>p.chunks.includes(c.chunkId));
 const points=cc.flatMap(c=>c.instances.map(i=>i.transform.position));
 const b={min:[0,1,2].map(j=>Math.min(...cc.map(c=>c.bounds.min[j]))),max:[0,1,2].map(j=>Math.max(...cc.map(c=>c.bounds.max[j])))};
 const origin=dom.origin??{east:0,north:0,height:0};
 const toWorld=q=>pkg.startsWith('alien/')?[q[0]+origin.east,q[1]+origin.north,q[2]+origin.height]:q;
 let accepted=0,rejected=0,maxRoundtrip=0;
 for(const q of points){
  const v=toWorld(q),foot={east:v[0],north:v[1],height:v[2]},local=worldFootToPresenceLocal(dom,foot);
  if(!local){rejected++;continue}
  accepted++;const w=presenceLocalFootToWorld(dom,local);
  maxRoundtrip=Math.max(maxRoundtrip,Math.hypot(w.east-v[0],w.north-v[1],w.height-v[2]));
 }
 assert(maxRoundtrip<1e-7);
 comparisons.push({package:pkg,referenceOnly:ref,oldDomain:dom,compiledContentBounds:b,acceptedPositionEncodingOnly:accepted,rejectedPositionEncodingOnly:rejected,maxRoundtripError:maxRoundtrip,legacyAdmission:false,rule:'old wire range only; candidate terrain/support/entry is not old world; no origin migration'});
}
// Actual closed X04 leaves in pinned AB box index. Explicit open pose is
// fixture only, no runtime state update or authority.
const glide=Object.entries(E.placements).filter(([,p])=>p.sourceInstanceId.startsWith('r5-glide-')&&E.sidecarIndex[p.assetId].category==='dynamic-closed-box-candidate');
assert.equal(glide.length,2);
for(const [id,p] of glide){const r=toSupportColliders(v2.get(p.assetId),id,p.compiledTransform);r.blockers.forEach(c=>sIndex.insert(c))}
assert(sIndex.bodyBlocked({east:275,north:280.15,standH:48,radius:.28}));
assert(!sIndex.bodyBlocked({east:275,north:282.5,standH:48,radius:.28}));
assert.equal(sIndex.query({east:275,north:280.15,heightH:49,maxDrop:2}),null);
for(const [id,p] of glide)toSupportColliders(v2.get(p.assetId),id,p.compiledTransform).blockers.forEach(c=>sIndex.remove(c.id));
assert.equal(sIndex.size,0);
const summary={candidateOnly:true,mountAllowed:false,referenceAB:E.referenceAB,pinnedSourceHashes:imported,chunks:704,assets:806,instances:2529,warnings,rotationRoundtripChecks:rotChecks,nonUniformRenderScaleConversions:scales,convertedV2Assets:v2.size,convertedPlacementChecks:resolvedPlacements,closedBoxPlacements,blockerPlacementChecks:colliders,rawRejected,actualParserRejections:blocked,byCategory,closedX04GateNegative:true,oldWireComparisons:comparisons,scope:'pinned AB validateChunk + coordinate transforms + actual parser/SupportIndex box queries, no loader/mount, exact non-box providers blocked, no movement authority'};
fs.writeFileSync(path.join(out,'public-contract-receipt.json'),JSON.stringify(summary,null,2)+'\n');
console.log('PASS actual pinned AB contract',JSON.stringify({chunks:C.length,assets:assets.size,instances:instances.size,warnings:warnings.length,rotChecks,scales,v2:v2.size,rawRejected,resolvedPlacements,colliders,closedBoxPlacements}));
