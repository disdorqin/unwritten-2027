/** Verify the latest actual AB compiler, without altering the frozen D13
 * selection or mounting any of the mutually exclusive landing variants. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
process.argv.push('--compose-final-d');
const {selected,compiled:old,receipt,resourceCache}=await import('./build-d13-complete-selection.mjs');
const AB='1d424274238e7630531b0fc7ecc82af69378640e',B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-landing-kit/',root=process.cwd();
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const cache=path.join(root,'.evidence/d13-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(cache,'tools/asset-pipeline/export-legacy/compile-legacy-world.mjs')).href),opts={assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root};
const current=buildCompiledRegistry(selected,opts),base=read(B+'d13-stable-selection-base.json');
assert.equal(digest(selected),base.selectionDigest);assert.equal(receipt.resourceDigest,base.resourceDigest);
assert.equal(digest(old),base.compiledDigest);assert.deepEqual(current.chunks,old.chunks);
assert.equal(Object.keys(current.sharedAssets).length,813);
assert.equal(current.chunks.length,704);assert.equal(current.chunks.reduce((n,c)=>n+c.instances.length,0),2537);
let lods=0,encodedBytes=0;const urls=new Set();
function strip(a){return {...a,visual:{...a.visual,lods:a.visual.lods.map(({sha256,byteLength,...l})=>l)}};}
for(const [id,a] of Object.entries(current.sharedAssets)){
 assert.deepEqual(strip(a),strip(old.sharedAssets[id]));
 for(const l of a.visual.lods){
  const r=resourceCache.get(l.uri);assert(r);
  assert.equal(l.sha256,r.sha256);assert.equal(l.byteLength,r.bytes);
  lods++;if(!urls.has(l.uri)){urls.add(l.uri);encodedBytes+=l.byteLength;}
 }
}
const variant=read(V+'variant.json'),defs=new Map(variant.assetDefinitions.map(a=>[a.assetId,a]));
function definition(a){return {schemaVersion:1,assetId:a.assetId,owner:a.owner,revision:a.revision,kind:a.kind,source:{path:'tools/asset-pipeline/import-source/sky-space-d19-landing-kit.py',licenseId:a.licenseId,sourceRevision:variant.sourceCommit},visual:{lods:a.lods,bounds:a.boundsENH,materialFamily:'ship-landing-kit'},collision:{uri:a.sidecar,supportRequired:a.supportRequired},anchors:[],dependencies:a.dependencies};}
const alts=[],held=[],seen=new Set(),definitions=[...defs.values()].map(definition);
const files=[...variant.geometryProofs,variant.rotatedAlternatives['candidate-x02'].geometryProof];
for(const f of files){const p=read(f);assert(p.candidateOnly&&!p.mountAllowed);
 for(const r of p.rows){
  const id=p.site+'/'+r.role;
  if(!r.rampCertified){held.push(id);continue;}
  assert(!seen.has(id));seen.add(id);
  const selectedIds=[r.gearAsset,r.rampAsset],assets=selectedIds.map(id=>definition(defs.get(id)));
  const chunkId='d19-deployed-kit-'+p.site+'-'+r.role,roomId='deployed-'+r.role,domainId=p.site;
  const instances=[{instanceId:chunkId+'/gear',assetId:r.gearAsset,domainId,chunkId,roomId,transform:{position:r.gearPlacementENH,rotation:r.rotationENH??[0,0,0,1],scale:[1,1,1]}},{instanceId:chunkId+'/ramp',assetId:r.rampAsset,domainId,chunkId,roomId,transform:r.rampTransformENH}];
  const pts=[];
  for(const inst of instances){const a=assets.find(x=>x.assetId===inst.assetId),t=inst.transform;
   assert(t.rotation[0]===0&&t.rotation[1]===0);
   const z=t.rotation[2],w=t.rotation[3],c=1-2*z*z,s=2*z*w;
   for(const x of [a.visual.bounds.min[0],a.visual.bounds.max[0]])for(const y of [a.visual.bounds.min[1],a.visual.bounds.max[1]])for(const h of [a.visual.bounds.min[2],a.visual.bounds.max[2]]){
    const [e,n,u]=[x,y,h].map((v,i)=>v*t.scale[i]);pts.push([t.position[0]+c*e-s*n,t.position[1]+s*e+c*n,t.position[2]+u]);
   }pts.push(t.position);
  }
  const bounds={min:[0,1,2].map(i=>Math.min(...pts.map(x=>x[i]))),max:[0,1,2].map(i=>Math.max(...pts.map(x=>x[i])))};
  const chunk={schemaVersion:1,chunkId,domainId,roomId,bounds,assets,instances};
  assert(!selected.some(c=>c.chunkId===chunkId));assert(instances.every(i=>!i.stateBinding));
  const cr=buildCompiledRegistry([chunk],opts);assert.equal(cr.chunks.length,1);assert.equal(Object.keys(cr.sharedAssets).length,2);
  for(const id of selectedIds){const a=defs.get(id),l=cr.sharedAssets[id].visual.lods[0];assert.equal(l.sha256,a.sha256);assert.equal(l.byteLength,a.bytes);assert.equal(sha('public'+a.uri),a.sha256);}
  alts.push({id,domainId,role:r.role,chunk,sourceGeometryProof:f,sourceGeometrySha256:sha(f),compiledDigest:digest(cr),required:'sole host reviewed deployment, matching hull pose, selected S/V leases and pressure/occupancy state',defaultEnabled:false,mountAllowed:false,authority:null});
 }
}
assert.equal(alts.length,24);assert.deepEqual(held.sort(),['candidate-x02/expedition','candidate-x02/transport-engineering']);
const out={schema:'uw.d.final.ab-compiler.v1',AB,baseSourceSha256:sha(B+'d13-stable-selection-base.json'),frozenSelectionDigest:base.selectionDigest,oldCompiledDigest:base.compiledDigest,newCompiledDigest:digest(current),resourceDigest:base.resourceDigest,baseChunks:704,basePlacements:2537,baseAssets:813,encodedLodSlots:lods,uniqueEncodedLods:urls.size,uniqueEncodedLodBytes:encodedBytes,kitAssets:definitions.map(a=>({definition:a,visualSha256:defs.get(a.assetId).sha256,supportSha256:sha(a.collision.uri)})),kitAlternatives:24,originalZeroYawHeld:held,selectedBaseUnchanged:true,candidateOnly:true,mountAllowed:false,authority:null,scope:'Latest AB actual compiler only. No runtime, no selection of deployed kit by default, no formal host or cache performance claim.'};
if(process.argv.includes('--verify-final')){
 assert.deepEqual(read(B+'d-final-ab-compiler-receipt.json'),out);
 for(const site of new Set(alts.map(x=>x.domainId))){
  const p=read(B+'d-final-kit-'+site+'.json');assert(p.candidateOnly&&!p.mountAllowed&&p.defaultSelection===null);
  const expected=alts.filter(x=>x.domainId===site).map(({chunk,...a})=>({...a,chunk:{...chunk,assets:chunk.assets.map(x=>x.assetId)}}));
  assert.deepEqual(p.alternatives,expected);
 }
}
const section=process.argv.find(x=>x.startsWith('--final-section='))?.slice(16);
if(section==='all')console.log(JSON.stringify({base:out,alternatives:alts.map(({chunk,...a})=>({...a,chunk:{...chunk,assets:chunk.assets.map(x=>x.assetId)}}))}));
else if(section==='base')console.log(JSON.stringify(out));
else if(section?.startsWith('candidate-x'))console.log(JSON.stringify(alts.filter(a=>a.domainId===section)));
else console.log('D_FINAL_AB_COMPILER '+JSON.stringify({...out,kitAssets:out.kitAssets.map(a=>a.definition.assetId)}));
