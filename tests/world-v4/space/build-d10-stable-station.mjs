/* D-P02 deterministic, non-mounted overlay on the frozen station selection.
 * A candidate never removes the production wall; approved atomic swap only.
 * Build in memory; actual AB compiler, all unchanged records retained. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const AB='63e53468833c2226c466122c28125e59633ad543',B='assets-source/world-v4/review-d6-pre/',S='assets-source/world-v4/space/',root=process.cwd();
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const R=read(B+'registry-candidate.json'),rooms=read(B+'room-streaming-candidate.json'),piece=read(B+'r6-first-piece-station.json'),joint=read(B+'d07-canonical-joint-v2.json'),pv=read(S+'d07-pressure-leaves/variant.json'),pressure=read(pv.replacement),hv=read(S+'d09-hatch-mount/variant.json'),d08=read(B+'d08-movable-source-receipt.json');
assert(R.candidateOnly&&!R.mountAllowed&&joint.candidateOnly&&!joint.mountAllowed&&hv.candidateOnly&&!hv.mountAllowed);
assert.equal(sha(pv.exclusiveWith),pv.sourceChunkSha256);
const domains=['candidate-weiyang-service','candidate-weiyang-tremor'];
const original=R.registryPayload.chunks.filter(c=>domains.includes(c.domainId)),chunks=clone(original),defs=new Map(),placements=new Map(),changes=[];
for(const c of chunks)for(const a of c.assets)defs.set(a.assetId,a);
for(const c of chunks)for(const i of c.instances){assert(!placements.has(i.instanceId));placements.set(i.instanceId,{c,i});}
const before=placements.size;
const yaw=a=>[0,0,Math.sin(a/2),Math.cos(a/2)];
function addDef(c,a){if(!c.assets.some(x=>x.assetId===a.assetId))c.assets.push(a);defs.set(a.assetId,a);}
function newDef(id,uri,hash,bounds,sidecar,kind='repeated-static',licenseId='Project-authored'){
 assert.equal(sha('public'+uri),hash);assert.equal(read(sidecar).assetId,id);
 return {schemaVersion:1,assetId:id,revision:hash.slice(0,16),owner:'D',kind,source:{licenseId,path:'D independent geometry revision; original source preserved',sourceRevision:'D07-D09'},visual:{bounds,lods:[{level:0,uri}],materialFamily:'space'},collision:{uri:sidecar,supportRequired:!!read(sidecar).surfaces?.length},anchors:[],dependencies:[]};
}
function expand(c,i,a){const t=i.transform;const angle=2*Math.atan2(t.rotation[2],t.rotation[3]),cs=Math.cos(angle),sn=Math.sin(angle);
 for(const e of [a.visual.bounds.min[0],a.visual.bounds.max[0]])for(const n of [a.visual.bounds.min[1],a.visual.bounds.max[1]])for(const h of [a.visual.bounds.min[2],a.visual.bounds.max[2]]){
  const p=[t.position[0]+cs*e-sn*n,t.position[1]+sn*e+cs*n,t.position[2]+h];for(let j=0;j<3;j++){c.bounds.min[j]=Math.min(c.bounds.min[j],p[j]);c.bounds.max[j]=Math.max(c.bounds.max[j],p[j]);}
 }}
function add(c,id,a,t){assert(!placements.has(id));addDef(c,a);const i={instanceId:id,assetId:a.assetId,chunkId:c.chunkId,domainId:c.domainId,transform:t};c.instances.push(i);placements.set(id,{c,i});expand(c,i,a);changes.push({id,action:'add',assetId:a.assetId,transform:t});return i;}
function replace(id,a,t){const {c,i}=placements.get(id);const old=i.assetId;addDef(c,a);i.assetId=a.assetId;if(t)i.transform=t;expand(c,i,a);changes.push({id,action:'replace',oldAssetId:old,assetId:a.assetId,transform:i.transform});}
const cap=placements.get('r4-canonical-cap');assert(cap);cap.c.instances=cap.c.instances.filter(i=>i.instanceId!=='r4-canonical-cap');placements.delete('r4-canonical-cap');changes.push({id:'r4-canonical-cap',action:'remove-only-in-approved-atomic-variant'});
for(const p of joint.placements){const a=joint.assets.find(a=>a.name===p.asset);add(cap.c,p.id,newDef(a.assetId,a.uri,a.sha256,a.boundsENH,joint.sidecars[a.assetId],p.closedYaw===undefined?'repeated-static':'dynamic-interactive'),{position:p.position,rotation:yaw(p.closedYaw??p.yaw),scale:[1,1,1]});}
for(const a of pv.assetRevisions){const d=pressure.assets.find(x=>x.assetId===a.assetId);assert.equal(sha('public'+a.uri),a.source.sha256);for(const id of a.instances)replace(id,d);}
const oldLeaf=defs.get(hv.sourceLeaf.assetId),leaf=clone(oldLeaf);leaf.assetId=hv.newLeafAssetId;leaf.revision=sha(hv.leafSidecar).slice(0,16);leaf.collision.uri=hv.leafSidecar;
assert.equal(sha('public'+hv.sourceLeaf.uri),hv.sourceLeaf.sha256);
const ma=hv.mountAsset,mount=newDef(ma.assetId,ma.uri,ma.sha256,ma.boundsENH,ma.sidecar);
for(const ship of hv.shipIds){const id='port-'+ship+'-cabin-17',{c,i}=placements.get(id),t=clone(i.transform);replace(id,leaf,{...t,position:t.position.map((x,j)=>x+hv.shiftInAssemblyWorldENH[j])});add(c,'port-'+ship+'-d09-hinge-mount',mount,t);}
for(const c of chunks){const used=new Set(c.instances.map(i=>i.assetId));c.assets=c.assets.filter(a=>used.has(a.assetId)||c.assets.some(x=>used.has(x.assetId)&&x.dependencies?.includes(a.assetId)));assert(c.instances.every(i=>c.assets.some(a=>a.assetId===i.assetId)));}
assert.equal(placements.size,before+7);assert(placements.has('r4-tremor-cap'));assert(original.some(c=>c.instances.some(i=>i.instanceId==='r4-canonical-cap')));
const groupSets=Object.fromEntries(Object.entries(rooms.groups).map(([k,g])=>[k,{instances:[...g.instances],P:g.P}]));
groupSets['sealed-canonical-approach'].instances=groupSets['sealed-canonical-approach'].instances.filter(x=>x!=='r4-canonical-cap').concat(joint.placements.map(p=>p.id));
for(const ship of hv.shipIds)groupSets['exterior-'+ship].instances.push('port-'+ship+'-d09-hinge-mount');
const grouped=Object.values(groupSets).flatMap(g=>g.instances);assert.equal(new Set(grouped).size,grouped.length);assert.equal(grouped.length,rooms.partitionedInstances+7);assert(grouped.every(x=>placements.has(x)));
const portals=clone(rooms.portals);
for(const p of portals){assert(p.closedDefault&&!p.enabled&&p.authority===null);if(p.id.startsWith('hatch-')){for(const t of [p.closedPoseLocal,p.openPoseLocalOfflineOnly])t.position=t.position.map((x,j)=>x+hv.shiftInServiceLocalENH[j]);}if(p.id==='sealed-canonical')p.variantOnly={...joint.portal,leafPlacementIds:joint.placements.filter(x=>x.closedYaw!==undefined).map(x=>x.id),authority:null,enabled:false};}
function closure(ids,far=null){
 const assetIds=new Set(),visual=new Set(),support=new Set(),hashes={};
 const includeUri=u=>{if(visual.has(u))return;visual.add(u);const f=R.resourceIndex[u];if(f){assert.equal(sha(f.path),f.sha256,u);for(const d of f.externalDependencies??[])includeUri(typeof d==='string'?d:d.uri);}else assert(fs.existsSync('public'+u),u);hashes['public'+u]=sha('public'+u);};
 for(const id of [...new Set(ids)]){const {i}=placements.get(id);const a=defs.get(i.assetId);assetIds.add(a.assetId);support.add(a.collision.uri);for(const dep of a.dependencies??[]){const d=defs.get(dep);assert(d);assetIds.add(dep);support.add(d.collision.uri);includeUri(d.visual.lods[0].uri);}
 if(!far)includeUri(a.visual.lods[0].uri);}
 if(far)for(const x of far)includeUri(x.uri);
 for(const p of support)hashes[p]=sha(p);
 return {placementIds:[...new Set(ids)].sort(),assetIds:[...assetIds].sort(),visualUris:[...visual].sort(),supportReferences:[...support].sort(),resourceHashes:hashes,visualBytes:[...visual].reduce((n,u)=>n+fs.statSync('public'+u).size,0),mountAllowed:false};
}
const coreIds=piece.coreGroups.flatMap(k=>groupSets[k].instances),boundary=piece.boundaryClosedLeafResourceClosure.placementIds;
assert.equal(coreIds.length,38);assert(boundary.every(x=>placements.has(x)));
const ships=rooms.ships.map(s=>{const ids=s.sourceGroups.flatMap(k=>groupSets[k].instances);assert.equal(ids.length,22);const far=s.exteriorFar.map(x=>{const y=clone(x);if(y.placementId===s.closedHatch){y.assetId=leaf.assetId;y.revision=leaf.revision;y.transform=placements.get(y.placementId).i.transform;}return y;});return {id:s.id,near:closure(ids),far:closure(ids,far),farPlacements:far,sameSupport:true,closedHatch:s.closedHatch,nearFarExclusive:true,return:s.actualRouteAssemblyENH.slice().reverse()};});
const cache=path.join(root,'.evidence/d10-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(cache,'tools/asset-pipeline/export-legacy/compile-legacy-world.mjs')).href);
const opt={assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root};const compiled=buildCompiledRegistry(chunks,opt);assert.equal(compiled.chunks.length,original.length);
assert.throws(()=>buildCompiledRegistry([...chunks,original[0]],opt),/duplicate chunk/);
const sourceFiles=[B+'registry-candidate.json',B+'room-streaming-candidate.json',B+'activities-candidate.json',B+'r6-first-piece-station.json',B+'d07-canonical-joint-v2.json',B+'d07-joint-pressure-receipt.json',S+'d07-pressure-leaves/variant.json',pv.replacement,S+'d09-hatch-mount/variant.json',B+'d09-four-ship-receipt.json',B+'d08-plant-source-support.json',B+'d08-tremor-source-receipt.json',B+'d08-movable-source-receipt.json',B+'r6-first-piece-admission.json'];
const receipt={schema:'uw.d.d10.stable-station.v1',AB,candidateOnly:true,mountAllowed:false,sourceHashes:Object.fromEntries(sourceFiles.map(p=>[p,sha(p)])),defaultSelection:'frozen original sealed; never mount variant without total-controller approval',compiledDigest:digest(compiled),selectionDigest:digest(chunks),chunks:chunks.length,placements:placements.size,previousPlacements:before,uniqueAssets:Object.keys(compiled.sharedAssets).length,changes,groups:groupSets,portals,core:closure(coreIds),boundary:closure(boundary),ships,protected:piece.protected,canonicalSwap:{removeOnlyWhenApproved:joint.excludedOnlyInApprovedVariant,originalFiveCabins:joint.keep,closedDefault:true,actualOldWallRemoval:'external canonical host approval required'},bsp:{...d08.sourceHashes,sourceCells:d08.cells,movingModels:d08.movingModels,cargo:d08.cargo,exactPlant:B+'d08-plant-source-support.json',originalCapClosed:true,frameSwitchAuthority:null},authority:null,limits:['all 19 portals remain disabled; no permission/production mounts','not all station S sources have actual public provider consumption; retain raw source refs and approved evidence, no fake collision','single ship prewarm; not recursively load room graph','no final performance or multi-visitor proof']};
export {chunks,receipt};
if(process.argv.includes('--verify-receipts')&&!process.argv.includes('--compose-d13')){
 const sections={base:Object.fromEntries(Object.entries(receipt).filter(([k])=>!['ships','core','boundary','groups','portals'].includes(k))),core:receipt.core,boundary:receipt.boundary,groups:receipt.groups,portals:receipt.portals,...Object.fromEntries(receipt.ships.map(s=>[s.id,s]))};
 for(const [k,v] of Object.entries(sections))assert.deepEqual(read(B+'d10-stable-station-'+k+'.json'),v,k);
 console.log('PASS D10 all nine receipt sections reproduce exactly');
}
const section=process.argv.includes('--compose-d13')?undefined:process.argv.find(x=>x.startsWith('--section='))?.slice(10);
if(section){const val=section==='base'?Object.fromEntries(Object.entries(receipt).filter(([k])=>!['ships','core','boundary','groups','portals'].includes(k))):section.startsWith('ship:')?receipt.ships.find(s=>s.id===section.slice(5)):receipt[section];assert(val);console.log(JSON.stringify(val));}
else if(process.argv.includes('--full'))console.log(JSON.stringify(receipt));else if(!process.argv.includes('--compose-d13'))console.log('D10 '+JSON.stringify({chunks:receipt.chunks,placements:receipt.placements,previous:before,uniqueAssets:receipt.uniqueAssets,groups:Object.keys(groupSets).length,grouped:grouped.length,portals:portals.length,core:coreIds.length,boundary:boundary.length,ships:ships.map(s=>({id:s.id,near:s.near.placementIds.length,far:s.farPlacements.length,nearBytes:s.near.visualBytes,farBytes:s.far.visualBytes})),compiledDigest:receipt.compiledDigest,selectionDigest:receipt.selectionDigest,receiptDigest:digest(receipt)}));
