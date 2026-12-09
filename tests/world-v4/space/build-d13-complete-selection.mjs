/** D-P03 complete local-content candidate. No production mounting, new
 * domains, second terrain engine or new permissions. Original source is
 * immutable; D06 and D10 replacements are unique and reversible. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
process.argv.push('--compose-d13');
const {selected:sky,summary:skyReceipt}=await import('../sky/verify-d06-stable-sky-package.mjs');
const {chunks:station,receipt:stationReceipt}=await import('./build-d10-stable-station.mjs');
const AB='63e53468833c2226c466122c28125e59633ad543',B='assets-source/world-v4/review-d6-pre/',root=process.cwd();
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const R=read(B+'registry-candidate.json'),act=read(B+'activities-candidate.json'),d12=read(B+'d12-selected-landing-receipt.json'),frames=read(B+'d12-local-frames.json'),seams=read(B+'d18-authored-site-seams-receipt.json'),admit=read(B+'r6-first-piece-admission.json');
assert(R.candidateOnly&&!R.mountAllowed&&d12.candidateOnly&&!d12.mountAllowed);
const replaced=new Map([...sky,...station].map(c=>[c.chunkId,c]));
assert.equal(replaced.size,222);
const selected=R.registryPayload.chunks.map(c=>replaced.get(c.chunkId)??c);
assert.equal(selected.length,704);assert.equal(new Set(selected.map(c=>c.chunkId)).size,704);
const ids=new Map(),assets=new Map(),domains={};
for(const c of selected){
 const d=domains[c.domainId]??={chunks:[],instances:0,assets:new Set(),resources:new Set()};
 d.chunks.push(c.chunkId);d.instances+=c.instances.length;
 for(const a of c.assets){assets.set(a.assetId,a);d.assets.add(a.assetId);assert(!a.stateBinding,'unapproved asset state');}
 for(const i of c.instances){assert(!ids.has(i.instanceId));ids.set(i.instanceId,{i,c});assert(!i.stateBinding,'unapproved placement state');}
}
assert.equal(ids.size,R.stats.instances+8);
for(const p of R.parentAlternatives){
 assert.equal(p.children.length,64);assert.equal(new Set(p.children).size,64);assert(!p.collision&&p.hideOnlyWhenChildrenReady);
 const parent=selected.find(c=>c.chunkId===p.parent);assert(parent&&parent.assets.every(a=>!a.collision.supportRequired));
 assert(p.children.every(id=>selected.some(c=>c.chunkId===id&&c.domainId===parent.domainId)));
}
assert(!ids.has('r4-canonical-cap')&&ids.has('r4-tremor-cap'));
assert(!assets.has('uw.sky.academy.door-left')&&!assets.has('uw.sky.academy.door-right'));
assert(admit.originalStarportReference.id==='original-starport-S1'&&admit.allOriginalPortalStatesPreserved);
const dynamic=[];
for(const old of R.dynamic){
 const v=ids.get(old.instanceId);
 assert(v,'unexpected lost dynamic '+old.instanceId);assert(old.approvedBinding===null&&!old.enabled);
 dynamic.push({...old,assetId:v.i.assetId,defaultTransform:v.i.transform,approvedBinding:null,enabled:false});
}
for(const x of ['df2-joint-left','df2-joint-right']){const v=ids.get(x);assert(v);dynamic.push({instanceId:x,assetId:v.i.assetId,defaultTransform:v.i.transform,approvedBinding:null,enabled:false,source:'D07 independent candidate'});}
assert.equal(new Set(dynamic.map(x=>x.instanceId)).size,dynamic.length);
assert(stationReceipt.portals.every(p=>p.closedDefault&&!p.enabled&&p.authority===null));
const cache=path.join(root,'.evidence/d13-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));}
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(cache,'tools/asset-pipeline/export-legacy/compile-legacy-world.mjs')).href);
const compiled=buildCompiledRegistry(selected,{assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root});
assert.equal(compiled.chunks.length,704);assert.equal(Object.keys(compiled.sharedAssets).length,assets.size);
const resourceCache=new Map(),deltaResources={};
function resource(uri,set){
 if(set.has(uri))return;set.add(uri);
 const old=R.resourceIndex[uri],f=uri.startsWith('/models/')?'public'+uri:uri;
 assert(fs.existsSync(f),uri);
 if(!resourceCache.has(uri)){const h=sha(f),bytes=fs.statSync(f).size;
  if(old){assert.equal(h,old.sha256,uri);assert.equal(bytes,old.bytes,uri);}
  const rec={path:f,sha256:h,bytes};resourceCache.set(uri,rec);if(!old)deltaResources[uri]=rec;
 }
 for(const dep of old?.externalDependencies??[])resource(typeof dep==='string'?dep:dep.uri,set);
}
const category={};
for(const [id,a] of assets){
 const old=R.sidecarIndex[id];
 const c=old?.category??'new-revision-v2-source';
 category[c]=(category[c]??0)+1;
 assert(!a.collision.uri.startsWith('unresolved://'));
 for(const x of a.dependencies??[])assert(assets.has(x));
}
function assetResources(id,set,visited){
 if(visited.has(id))return;visited.add(id);
 const a=assets.get(id);assert(a);
 for(const l of a.visual.lods)resource(l.uri,set);
 resource(a.collision.uri,set);
 const source=R.sidecarIndex[id];
 for(const u of source?.sourceReferences??[]){if(typeof u==='string'&&(u.startsWith('/models/')||R.resourceIndex[u]))resource(u,set);}
 for(const x of a.dependencies??[])assetResources(x,set,visited);
}
const domainSummary={};
for(const [id,d] of Object.entries(domains)){
 const visited=new Set();for(const a of d.assets)assetResources(a,d.resources,visited);
 const uris=[...d.resources].sort();
 domainSummary[id]={chunks:d.chunks.length,instances:d.instances,uniqueAssets:d.assets.size,resourceUris:uris.length,resourceBytes:uris.reduce((n,u)=>n+resourceCache.get(u).bytes,0),resourceDigest:digest(uris.map(u=>[u,resourceCache.get(u)])),selectionDigest:digest(selected.filter(c=>c.domainId===id))};
}
// Include room V alternatives, independent S references and source BSP
// tables that are not direct compiled LOD slots.
const supplementary=new Set();
for(const s of stationReceipt.ships)for(const part of [s.near,s.far])for(const f of [...part.visualUris,...part.supportReferences])resource(f,supplementary);
for(const p of [stationReceipt.core,stationReceipt.boundary])for(const f of [...p.visualUris,...p.supportReferences])resource(f,supplementary);
for(const f of Object.keys(stationReceipt.bsp).filter(x=>x.startsWith('assets-source/')))resource(f,supplementary);
resource(B+'d08-plant-source-support.json',supplementary);
const files=execFileSync('git',['ls-files','assets-source/world-v4','tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref'],{encoding:'utf8'}).split(/\r?\n/).filter(x=>/(?:license|notice|upstream)/i.test(x)&&!x.startsWith('"'));
const notices=Object.fromEntries(files.map(f=>[f,sha(f)]));assert(files.some(f=>f.includes('usstremor-v1/LICENSE'))&&files.some(f=>f.includes('tls-v1/LICENSE')));
const sourceFiles=[B+'registry-candidate.json',R.sourceSelection.selection,R.sourceSelection.integrity,B+'d06-stable-sky-package-receipt.json',B+'d10-stable-station-base.json',B+'d10-stable-station-core.json',B+'d10-stable-station-boundary.json',B+'d10-stable-station-groups.json',B+'d10-stable-station-portals.json',...stationReceipt.ships.map(s=>B+'d10-stable-station-'+s.id+'.json'),B+'d12-local-frames.json',B+'d12-selected-landing-receipt.json',B+'d18-authored-site-seams-receipt.json',B+'r6-old-return-receipt.json',B+'r6-old-return-isles-detour.json',B+'r6-candidate-return-strip.json',B+'activities-candidate.json',B+'df2-fixed-donor-doors.json',...fs.readdirSync(B).filter(f=>/^r6-provider-.*\.json$/.test(f)).map(f=>B+f)];
const originalAssetIds=Object.keys(R.assetDefinitions),added=[...assets.keys()].filter(id=>!R.assetDefinitions[id]).sort(),removed=originalAssetIds.filter(id=>!assets.has(id)).sort();
const changed=added.map(id=>({assetId:id,definition:assets.get(id),resourceHashes:[...assets.get(id).visual.lods.map(l=>l.uri),assets.get(id).collision.uri].map(u=>[u,resourceCache.get(u)])}));
const receipt={schema:'uw.d.d13.complete-local-content.v1',AB,sourceCommit:'262cf899895266e726eea5d9a34136a9751b0cae',candidateOnly:true,mountAllowed:false,defaultSelection:'original sealed and immutable; separate reviewed overlay only',sourceHashes:Object.fromEntries(sourceFiles.map(f=>[f,sha(f)])),licenseNotices:notices,original:R.sourceSelection,compiledDigest:digest(compiled),selectionDigest:digest(selected),resourceDigest:digest([...resourceCache.entries()].sort((a,b)=>a[0].localeCompare(b[0]))),chunks:selected.length,placements:ids.size,assets:assets.size,domainSummary,sharedAssetReferences:selected.reduce((n,c)=>n+c.assets.length,0)-assets.size,resourceCount:resourceCache.size,resourceBytes:[...resourceCache.values()].reduce((n,r)=>n+r.bytes,0),added,removed,changed,deltaResources,categories:category,dynamicCount:dynamic.length,dynamic,sourceParents:R.parentAlternatives,nearFar:'D06/D10 room/ship and original six parent alternatives; independent S, no simultaneous V parent+children',legacyAuthority:{...R.oldAuthority,originalStarport:admit.originalStarportReference.id,allExistingPortalStatesPreserved:true},donor:{selection:'separate fixed C donor, never overwrite with D residential masters',source:B+'df2-fixed-donor-doors.json',C06:'C independent route witness, rotated stair provider/authority outstanding; not inserted into D 704 chunks'},landings:frames.rows,activitySource:B+'activities-candidate.json',authority:null,limitations:['D13 local-content candidate only, not spherical replacement; six direct seams rejected by C17 survey','actual public S provider source consumption not full runtime certification; 175 source packet retained','D02 separate donor geometry is not D housing replacement','formal AB A63/A64/A65/A72/A73/A74/A83 gates and PC/mobile tests outstanding']};
assert(seams.rows.every(x=>!x.directSeamAllowed));assert.equal(d12.rows.length,6);
const section=process.argv.find(a=>a.startsWith('--section='))?.slice(10);
const sections={base:Object.fromEntries(Object.entries(receipt).filter(([k])=>!['dynamic','sourceParents','changed','deltaResources','landings'].includes(k))),parents:receipt.sourceParents,delta:{changed,deltaResources},landings:frames.rows,...Object.fromEntries(Array.from({length:Math.ceil(dynamic.length/50)},(_,i)=>['dynamic-'+i,dynamic.slice(i*50,(i+1)*50)]))};
if(process.argv.includes('--verify-receipts'))for(const [key,val] of Object.entries(sections))assert.deepEqual(read(B+'d13-stable-selection-'+key+'.json'),val,key);
if(section){assert(sections[section]);console.log(JSON.stringify(sections[section]));}
else if(!process.argv.includes('--compose-final-d'))console.log('D13 '+JSON.stringify({chunks:receipt.chunks,placements:receipt.placements,assets:receipt.assets,resourceCount:receipt.resourceCount,resourceBytes:receipt.resourceBytes,dynamicCount:receipt.dynamicCount,added,removed,domains:domainSummary,selectionDigest:receipt.selectionDigest,compiledDigest:receipt.compiledDigest,resourceDigest:receipt.resourceDigest,receiptDigest:digest(receipt),verified:process.argv.includes('--verify-receipts')}));
export {selected,compiled,receipt,resourceCache};
