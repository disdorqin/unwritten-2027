/** Convert only exact authored station structure, never synthesize mesh walls.
 * stdout records consumed by D's independent revision; no original source edit.
 * All ports stay closed; 19 mesh-dependent placements are excluded from this
 * structural subset, so it must never constitute an entry-ready selection. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseCollisionSidecar,toSupportColliders} from '../../../../src/client/engine/physics/collision-sidecar.ts';
process.argv.push('--compose-d13');
const {chunks,receipt}=await import('../../../../tests/world-v4/space/build-d10-stable-station.mjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='assets-source/world-v4/review-d6-pre/';
assert.equal(receipt.selectionDigest,'bd3e428cd841fe128f5eb5515050e74594bd978a7f82e384222d36defbc6e3b6');
for(const key of ['core','boundary']){
 const saved=JSON.parse(fs.readFileSync(base+'d10-stable-station-'+key+'.json'));
 assert.deepEqual(receipt[key],saved);
}
const ids=new Set([...receipt.core.placementIds,...receipt.boundary.placementIds]);
const assets=new Map(chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a])));
const rows=chunks.flatMap(c=>c.instances.filter(i=>ids.has(i.instanceId)));
assert.equal(rows.length,45);
const output=[],excluded=[],kept=[];
const out='assets-source/world-v4/space/d-p02-structural-runtime-v1/';
const box=b=>({min:b.centerENH.map((v,j)=>v-b.sizeENH[j]/2),max:b.centerENH.map((v,j)=>v+b.sizeENH[j]/2),...(b.yawRadians?{yawRadians:b.yawRadians}:{})});
const polygon=(p,id)=>{
 assert.equal(p.length,4);assert(p.every(v=>v.length===3&&v.every(Number.isFinite)&&v[2]===p[0][2]));
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
 const signs=p.map((a,i)=>Math.sign(cross(a,p[(i+1)%4],p[(i+2)%4])));
 assert(signs.every(v=>v!==0&&v===signs[0]),'not a convex authored rectangle');
 return {id,vertices:p,triangles:signs[0]>0?[[0,1,2],[0,2,3]]:[[0,2,1],[0,3,2]]};
};
for(const id of [...new Set(rows.map(i=>i.assetId))].sort()){
 const a=assets.get(id),source=fs.readFileSync(a.collision.uri),d=JSON.parse(source),placements=rows.filter(i=>i.assetId===id);
 const src={assetId:id,source:a.collision.uri,sourceSha256:sha(source),placements:placements.map(i=>i.instanceId)};
 if(d.kind==='actual-source-mesh-collision-reference'){excluded.push({...src,geometryUri:d.geometryUri,reason:'exact source mesh body/low-support consumption required'});continue;}
 let s=d,method='original V2 preserved';
 if(d.schemaVersion!==2){
  s={schemaVersion:2,assetId:id,source:a.collision.uri+'#sha256='+sha(source),frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],surfaces:[]};
  if(d.kind==='actual flush mounted overhead department sign'){
   assert.equal(d.support,false);assert.equal(a.collision.supportRequired,false);s.colliders=[a.visual.bounds];method='authored overhead sign envelope, no support';
  }else{
   let polys=d.floorPolygons??(d.floorPolygonENH?[d.floorPolygonENH]:d.polygon?[d.polygon]:[]);
   if(id.endsWith('.stair-entry-landing')){
    assert.equal(d.kind,'explicit-structure');const b=d.boxes[0];assert.deepEqual(b.centerENH,[1.5,0,-.15]);assert.deepEqual(b.sizeENH,[3,7,.3]);polys=[[[0,-3.5,0],[3,-3.5,0],[3,3.5,0],[0,3.5,0]]];
   }
   assert(polys.length>0,id+' requires explicit authored support');
   s.surfaces=polys.map((p,i)=>polygon(p,'deck-'+i));
   s.colliders=(d.obstacles??d.guards??d.boxes??[]).map(box);
   method='exact authored deck polygons, oriented structure boxes';
  }
  const content=JSON.stringify(s)+'\n';
  output.push({...src,method,path:out+id+'.json',sha256:sha(content),content,surfaces:s.surfaces.length,blockers:s.colliders.length});
 }else kept.push({...src,method});
 const parsed=parseCollisionSidecar(s,id);
 for(const i of placements){const x=toSupportColliders(parsed,i.instanceId,i.transform,{domainId:'weiyang-hub'});assert(!x.truncated,id);}
}
assert.equal(output.length,12);assert.equal(kept.length,8);assert.equal(excluded.length,8);
assert.equal(excluded.flatMap(x=>x.placements).length,19);
const selection={id:'d-p02-structural-only',sourceSelectionSha256:receipt.selectionDigest,entryAllowed:false,authority:'none',expectedFullPlacements:45,structuralPlacements:26,converted:output.map(({content,...r})=>r),kept,excluded};
if(process.argv.includes('--verify')){
 assert.deepEqual(JSON.parse(fs.readFileSync(out+'selection.json')),selection);
 for(const {path,content,sha256} of output){const bytes=fs.readFileSync(path);assert.equal(sha(bytes),sha256,path);assert.equal(bytes.toString(),content,path);}
 console.log(JSON.stringify({verified:true,selectedPlacements:26,convertedAssets:12,originalV2:8,excludedMeshPlacements:19,excludedMeshAssets:8,sourcePolygons:output.reduce((n,x)=>n+x.surfaces,0),sourceBoxes:output.reduce((n,x)=>n+x.blockers,0),entryAllowed:false,authority:'none'}));
}else console.log(JSON.stringify({selection,files:output.map(({path,content})=>({path,content}))}));
