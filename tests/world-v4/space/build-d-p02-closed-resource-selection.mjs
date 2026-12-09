/** Diagnostic V/S subset only: original frozen D10 45 placements, exactly
 * 33 fully adapted placements. No missing mesh is declared traversable. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {buildCompiledRegistry} from '../../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar.ts';
process.argv.push('--compose-d13');
const {chunks,receipt}=await import('./build-d10-stable-station.mjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>JSON.parse(fs.readFileSync(p)),hash=p=>sha(fs.readFileSync(p));
const dir='assets-source/world-v4/space/d-p02-aperture-runtime-v1/';
const structPath='assets-source/world-v4/space/d-p02-structural-runtime-v1/selection.json',aperturePath=dir+'selection.json';
const structural=read(structPath),aperture=read(aperturePath);
assert.equal(hash(structPath),aperture.structuralSelectionSha256);
assert.equal(receipt.selectionDigest,aperture.sourceSelectionSha256);
assert.equal(receipt.selectionDigest,structural.sourceSelectionSha256);
assert(!aperture.entryAllowed&&!structural.entryAllowed);
const expected=new Set([...receipt.core.placementIds,...receipt.boundary.placementIds]);
const missing=new Set(aperture.excluded.flatMap(r=>r.placements));
assert.equal(expected.size,45);assert.equal(missing.size,12);
const variants=new Map([...structural.converted,...aperture.converted].map(r=>[r.assetId,r]));
const kept=new Map(structural.kept.map(r=>[r.assetId,r]));
const found=new Set(),assets=new Set();
const selected=[];
for(const original of chunks){
 const instances=original.instances.filter(i=>expected.has(i.instanceId)&&!missing.has(i.instanceId));
 if(!instances.length)continue;
 const ids=new Set(instances.map(i=>i.assetId));
 const defs=original.assets.filter(a=>ids.has(a.assetId)).map(a=>{
  const v=variants.get(a.assetId),old=kept.get(a.assetId);
  assert(v||old,a.assetId);assert.equal(hash(a.collision.uri),(v??old).sourceSha256);
  assert(!a.dependencies?.length,'unexpected unresolved dependency');
  const copy=structuredClone(a);
  if(v){assert.equal(hash(v.path),v.sha256);copy.collision.uri=v.path;copy.revision=sha(a.revision+':'+v.sha256).slice(0,16);}
  const s=parseCollisionSidecar(read(copy.collision.uri),copy.assetId);
  for(const i of instances.filter(i=>i.assetId===copy.assetId)){
    const c=toSupportColliders(s,i.instanceId,i.transform,{domainId:i.domainId});
    assert(!c.truncated);assert(c.floors.length+c.blockers.length+c.surfaces.length>0);
  }
  assets.add(copy.assetId);return copy;
 });
 for(const i of instances){assert(!found.has(i.instanceId));found.add(i.instanceId);}
 // Preserve original domain and transform; never insert into weiyang-hub.
 // Remove any authored portals; partial selection is diagnostic only.
 const c={...structuredClone(original),instances,assets:defs,portals:[]};
 selected.push(c);
}
assert.equal(found.size,33);
assert.deepEqual([...new Set([...found,...missing])].sort(),[...expected].sort());
const envelope={id:'d-p02-station-closed-resources',entryAllowed:false,authority:'none',
 sourceSelectionSha256:receipt.selectionDigest,structuralSelectionSha256:hash(structPath),
 apertureSelectionSha256:hash(aperturePath),missingPlacements:[...missing].sort(),
 counts:{chunks:selected.length,instances:found.size,assets:assets.size},chunks:selected};
const compiled=buildCompiledRegistry(selected,{assetRoot:process.cwd(),publicRoot:process.cwd()+'/public/models',sidecarRoot:process.cwd(),sidecarBaseUrl:'/d-p02-source',includeCollisionIntegrity:true});
assert.equal(compiled.chunks.length,selected.length);
assert.equal(Object.keys(compiled.sharedAssets).length,assets.size);
assert(compiled.chunks.every(c=>!c.portals?.length));
const bytes=Buffer.from(JSON.stringify(compiled));
const output={envelope,registrySha256:sha(bytes),registryBytes:bytes.length,resources:Object.values(compiled.sharedAssets).reduce((n,a)=>n+1+a.visual.lods.length,0)};
if(process.argv.includes('--verify')){
 assert.deepEqual(read(dir+'closed-resource-selection.json'),envelope);
 console.log(JSON.stringify({verified:true,counts:envelope.counts,missing:missing.size,registrySha256:output.registrySha256,registryBytes:output.registryBytes,resources:output.resources}));
}else console.log(JSON.stringify(output));
