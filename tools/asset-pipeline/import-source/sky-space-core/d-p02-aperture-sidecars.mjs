/** Extend the D10 station selection with source-exact D12 aperture boxes.
 * The original source floor slabs are physical floors, not absent support.
 * All original closed poses remain unchanged. No portal or player grant. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseCollisionSidecar,toSupportColliders} from '../../../../src/client/engine/physics/collision-sidecar.ts';
process.argv.push('--compose-d13');
const {chunks,receipt}=await import('../../../../tests/world-v4/space/build-d10-stable-station.mjs');
const sha=b=>createHash('sha256').update(b).digest('hex'), read=p=>JSON.parse(fs.readFileSync(p));
const root='assets-source/world-v4/space/',base=root+'d-p02-structural-runtime-v1/',out=root+'d-p02-aperture-runtime-v1/';
const structural=read(base+'selection.json'),proof=read(root+'d12-facility-aperture-v1/source-proof.json');
assert.equal(receipt.selectionDigest,structural.sourceSelectionSha256);
assert(proof.candidateOnly&&!proof.mountAllowed);
const ids=new Set([...receipt.core.placementIds,...receipt.boundary.placementIds]);
const rows=chunks.flatMap(c=>c.instances.filter(i=>ids.has(i.instanceId)));
const defs=new Map(chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a])));
const files=[], converted=[], excluded=[];
for(const row of structural.excluded){
 const pr=proof.rows.find(p=>p.assetId===row.assetId);
 if(!pr){excluded.push(row);continue;}
 const a=defs.get(row.assetId);
 assert.equal(pr.originalSidecar,row.source);
 assert.equal(pr.originalSidecarSha256,row.sourceSha256);
 assert.equal(sha(fs.readFileSync(row.source)),row.sourceSha256);
 assert.equal(sha(fs.readFileSync('public'+pr.sourceUri)),pr.sourceSha256);
 assert.equal(a.visual.lods[0].uri,pr.sourceUri);
 const candidate=read(pr.candidateSidecar);
 assert.equal(candidate.colliders.length+pr.floorComponents.length,pr.solidComponents);
 assert.equal(candidate.floors.length,0);
 const s={...candidate,source:pr.sourceUri+'#sha256='+pr.sourceSha256,
  floors:pr.floorComponents};
 const parsed=parseCollisionSidecar(s,row.assetId);
 for(const i of rows.filter(i=>i.assetId===row.assetId)){
  const c=toSupportColliders(parsed,i.instanceId,i.transform,{domainId:'weiyang-hub'});
  assert(!c.truncated);
  assert.equal(c.floors.length,pr.floorComponents.length);
  assert.equal(c.blockers.length,candidate.colliders.length);
 }
 if(a.collision.supportRequired)assert(s.floors.length>0);
 const path=out+row.assetId+'.json',content=JSON.stringify(s)+'\n';
 files.push({path,content});
 converted.push({...row,path,sha256:sha(content),sourceVisualSha256:pr.sourceSha256,
  exactBoxProof:pr.candidateSidecar,exactBoxProofSha256:sha(fs.readFileSync(pr.candidateSidecar)),
  solidComponents:pr.solidComponents,floors:s.floors.length,blockers:s.colliders.length});
}
assert.equal(converted.length,4);assert.equal(converted.flatMap(r=>r.placements).length,7);
assert.equal(excluded.flatMap(r=>r.placements).length,12);
const selection={id:'d-p02-aperture-only',sourceSelectionSha256:receipt.selectionDigest,
 structuralSelectionSha256:sha(fs.readFileSync(base+'selection.json')),entryAllowed:false,authority:'none',
 totalPlacements:45,adaptedPlacements:33,converted,excluded};
if(process.argv.includes('--verify')){
 assert.deepEqual(read(out+'selection.json'),selection);
 for(const f of files)assert.equal(fs.readFileSync(f.path,'utf8'),f.content);
 console.log(JSON.stringify({verified:true,adaptedPlacements:33,remaining:12,sourceComponents:converted.reduce((n,x)=>n+x.solidComponents,0),floorSlabs:converted.reduce((n,x)=>n+x.floors,0),blockers:converted.reduce((n,x)=>n+x.blockers,0),entryAllowed:false}));
}else console.log(JSON.stringify({selection,files}));
