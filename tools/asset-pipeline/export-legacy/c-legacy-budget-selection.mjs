/** C-owned exact legacy resource review. Historical registry remains immutable.
 * Only complete chunks enter the returned candidate; unresolved S is never zero-filled. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync,readdirSync,existsSync} from 'node:fs';
import {resolve,dirname,join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {Group} from 'three';
import {mountNorthRidgeMiddleStation} from '../../voxel-tavern/town-blockout/north-ridge-middle-station.ts';
import {buildCompiledRegistry} from './compile-legacy-world.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const normalized=b=>Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n'));
const json=v=>JSON.parse(JSON.stringify(v));
export const legacyFrozenSha='84fd827ce43bf8e8c15aae59b244c808d3c0987a7629c5fd3af7a564fcba234a';
const north='uw.mountain.north-ridge.middle-station.01';
const northS='49383b0d3e93512089f5356dd4d9d9d58f60388c59d5e917734718a8d2c73200';
const northBuilder='8a8a5643c174b012d2a9fe2b8afb1ab59354ddff6fbcd9936270485cef0e7afd';
function confined(root,uri){
 assert(!uri.includes('..')&&!uri.includes('\\')&&!uri.includes('?')&&!uri.includes('#')&&!uri.startsWith('/'),'invalid legacy URI '+uri);
 const path=realpathSync(resolve(root,uri));assert(path.startsWith(root+sep),'outside legacy root');return path;
}
export function createLegacyBudgetSelection(root,scratchRoot){
 const assetRoot=realpathSync(resolve(root,'assets-source/world-v4/legacy'));
 const original=normalized(readFileSync(resolve(assetRoot,'legacy-world.registry.json')));
 assert.equal(sha(original),legacyFrozenSha);
 const old=JSON.parse(original);
 const chunks=readdirSync(assetRoot).filter(n=>n.endsWith('.chunk.json')).sort().map(n=>JSON.parse(readFileSync(resolve(assetRoot,n),'utf8')));
 assert.equal(chunks.length,12);assert.equal(Object.keys(old.sharedAssets).length,39);
 const sourceBytes=new Map(),resources=new Map();
 const dir=mkdtempSync(join(realpathSync(scratchRoot),'c-legacy-budget-'));
 try {
  for(const a of Object.values(old.sharedAssets)){
   const uri=a.collision.uri;
   if(uri.startsWith('unresolved://'))continue;
   const b=normalized(readFileSync(confined(assetRoot,uri))),dest=resolve(dir,uri);
   assert(dest.startsWith(dir+sep)&&uri.endsWith('.json'));
   sourceBytes.set(uri,b);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,b);
  }
  const n=old.sharedAssets[north],northBytes=sourceBytes.get(n.collision.uri);
  assert.equal(sha(northBytes),northS);
  assert.equal(sha(normalized(readFileSync(resolve(root,n.source.path)))),northBuilder);
  const actual=mountNorthRidgeMiddleStation(new Group());
  try{assert.deepEqual(JSON.parse(northBytes),actual.collisionSidecar);assert.equal(actual.collisionSidecar.floors.length,1);assert.equal(actual.collisionSidecar.colliders.length,52);}
  finally{actual.dispose();}
  const opts={assetRoot,publicRoot:resolve(root,'public/models'),sidecarRoot:dir};
  const baseline=json(buildCompiledRegistry(chunks,opts));
  assert.deepEqual(baseline.chunks,old.chunks);
  assert.deepEqual(baseline.sharedAssets,old.sharedAssets);
  const mismatch=Object.keys(old.sharedAssets).filter(id=>baseline.sharedAssetDigests[id]!==old.sharedAssetDigests[id]);
  assert.deepEqual(mismatch,[north]);
  assert.equal(baseline.sharedAssetDigests[north],'5bbc84f4824182661fdabcc8b5cb56aa31b4d2f287450164088bd91772b451fd');
  const full=json(buildCompiledRegistry(chunks,{...opts,includeCollisionIntegrity:true}));
  assert.deepEqual(full.chunks,old.chunks);
  const put=(uri,kind,bytes,hash)=>{
   const record={uri:'/vertical-slice/'+uri,kind,bytes,sha256:hash};
   if(resources.has(uri))assert.deepEqual(resources.get(uri),record);
   resources.set(uri,record);
  };
  for(const [id,a] of Object.entries(full.sharedAssets)){
   const {sha256,byteLength,...collision}=a.collision;
   assert.deepEqual({...a,collision},old.sharedAssets[id]);
   if(collision.uri.startsWith('unresolved://')){assert.equal(sha256,undefined);assert.equal(byteLength,undefined);assert.equal(collision.supportRequired,true);}
   else {const b=sourceBytes.get(collision.uri);assert.equal(sha256,sha(b));assert.equal(byteLength,b.length);put(collision.uri,'S',byteLength,sha256);}
   for(const l of a.visual.lods){
    const b=readFileSync(confined(assetRoot,l.uri));assert.equal(b.length,l.byteLength);assert.equal(sha(b),l.sha256);
    assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
    const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    assert(![...(j.images??[]),...(j.buffers??[])].some(x=>x.uri&&!x.uri.startsWith('data:')),'external GLB resource '+l.uri);
    put(l.uri,'V',l.byteLength,l.sha256);
   }
  }
  const reviewChunks=full.chunks.map(c=>({chunkId:c.chunkId,domainId:c.domainId,assets:c.assetIds.length,instances:c.instances.length,unresolved:c.assetIds.filter(id=>full.sharedAssets[id].collision.uri.startsWith('unresolved://'))}));
  const complete=reviewChunks.filter(c=>!c.unresolved.length).map(c=>c.chunkId);
  assert.equal(complete.length,7);
  const candidate=json(buildCompiledRegistry(chunks.filter(c=>complete.includes(c.chunkId)),{...opts,includeCollisionIntegrity:true}));
  assert.deepEqual(candidate.chunks,full.chunks.filter(c=>complete.includes(c.chunkId)));
  for(const [id,a] of Object.entries(candidate.sharedAssets)){assert.deepEqual(a,full.sharedAssets[id]);assert.equal(candidate.sharedAssetDigests[id],full.sharedAssetDigests[id]);}
  const candidateUris=new Set(Object.values(candidate.sharedAssets).flatMap(a=>[a.collision.uri,...a.visual.lods.map(l=>l.uri)]));
  const candidateResources=[...resources].filter(([uri])=>candidateUris.has(uri)).map(([,v])=>v);
  const summarize=r=>({visualBytes:r.filter(v=>v.kind==='V').reduce((s,v)=>s+v.bytes,0),supportBytes:r.filter(v=>v.kind==='S').reduce((s,v)=>s+v.bytes,0),visualResources:r.filter(v=>v.kind==='V').length,supportResources:r.filter(v=>v.kind==='S').length});
  const bytes=Buffer.from(JSON.stringify(candidate));
  assert.equal(sha(bytes),'dcc3191b4dc45db13c10b207709de38f1bcde8767f3a85bed7501146fb636b52');
  const review={schemaVersion:1,kind:'review-only',mountAllowed:false,originalSha256:legacyFrozenSha,fullChunks:reviewChunks,fullAssets:39,fullInstances:39,fullLedger:[...resources.values()],fullBudget:summarize([...resources.values()]),candidateChunks:complete,candidateAssets:Object.keys(candidate.sharedAssets).length,candidateResources,candidateBudget:summarize(candidateResources),candidateRegistrySha256:sha(bytes),historicalDigestCorrection:{assetId:north,historical:old.sharedAssetDigests[north],recomputed:baseline.sharedAssetDigests[north],sourceBuilderSha256:northBuilder,sidecarSha256:northS,sidecarBytes:northBytes.length,floors:1,blockers:52},holds:reviewChunks.filter(c=>c.unresolved.length),authority:'D sole host must explicitly select and authorize; complete means byte closure only, not walkability or production entry'};
  return {registry:candidate,bytes,sha256:sha(bytes),review,sourceBytes:new Map([...sourceBytes].filter(([uri])=>candidateUris.has(uri)).map(([uri,b])=>['/vertical-slice/'+uri,b]))};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const scratch=process.env.DEVSPACE_MANAGED_TEMP;assert(scratch,'use managed temp');
 const result=createLegacyBudgetSelection(process.cwd(),scratch);
 const base='assets-source/world-v4/legacy/runtime/c-legacy-budget-r1';
 for(const [p,b] of [[base+'.registry.json',result.bytes],[base+'.review.json',Buffer.from(JSON.stringify(result.review,null,2)+'\n')]]){
  if(process.argv.includes('--build')){assert(!existsSync(p));writeFileSync(p,b);}
  else assert.deepEqual(normalized(readFileSync(p)),b);
 }
 console.log(JSON.stringify({sha256:result.sha256,complete:result.review.candidateChunks,assets:result.review.candidateAssets,budget:result.review.candidateBudget,fullBudget:result.review.fullBudget,holds:result.review.holds.map(c=>[c.chunkId,c.unresolved.length]),correction:result.review.historicalDigestCorrection}));
}
