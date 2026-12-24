// Package-byte-only gate for the other three original D09 berths.
// No triangle index build, native mount, gameplay authority, or route grants.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const root='assets-source/world-v4/space/';
export const closedD09ManifestPins=Object.freeze({
  interceptor:{path:root+'d09-native-interceptor/manifest.json',bytes:36339,sha256:'efdc05ea1ad8e41506038017824def22fb582c47b36ba4544be070ce74492ddd'},
  escort:{path:root+'d09-native-escort/manifest.json',bytes:35770,sha256:'d2b8501fcf6b0c2114ce55fe03d28a59b54471a21ef3500936478819a5948b8c'},
  'transport-engineering':{path:root+'d09-native-transport-engineering/manifest.json',bytes:37605,sha256:'d1813b8a9ee2b0a9b472005a96bd250edda7e3bc16fa598d68e73fc5b20d9a4b'},
});
const sourcePaths={
 registry:'assets-source/world-v4/review-d6-pre/registry-candidate.json',
 contract:'assets-source/world-v4/review-d6-pre/d-firstpiece-entry-contract.json',
 streaming:'assets-source/world-v4/review-d6-pre/room-streaming-candidate.json',
 variant:root+'d09-hatch-mount/variant.json',
 routes:root+'weiyang-expedition-r3/index.json'
};
const goodPath=p=>typeof p==='string'&&/^(?:assets-source\/world-v4\/|\/models\/world-v4\/)[a-zA-Z0-9._/-]+$/.test(p)&&p.split('/').every(x=>x!=='.'&&x!=='..');
const hash=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>a&&b&&a.bytes===b.bytes&&a.sha256===b.sha256&&(a.uri??a.path)===(b.uri??b.path);
const vec=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const defaultRead=p=>readFile(p.startsWith('/models/')?'public'+p:p);
const parse=b=>JSON.parse(b.toString('utf8'));
const unique=(list,key)=>{const m=new Map(list.map(x=>[x[key],x]));assert.equal(m.size,list.length,'duplicate '+key);return m;};
const noMount=(...xs)=>assert(xs.every(x=>x?.candidateOnly===true&&x?.mountAllowed===false),'source candidate/mount flag changed');
function glbDependencies(data,uri){
  assert(data.length>=20&&data.readUInt32LE(0)===0x46546c67&&data.readUInt32LE(4)===2&&data.readUInt32LE(8)===data.length, 'invalid GLB '+uri);
  const n=data.readUInt32LE(12);
  assert(n>0&&20+n<=data.length&&data.readUInt32LE(16)===0x4e4f534a,'invalid GLB JSON '+uri);
  const doc=parse(data.subarray(20,20+n)),result=new Set();
  for(const rec of [...(doc.images??[]),...(doc.buffers??[])])if(rec.uri){
    const u=new URL(rec.uri,'https://local.invalid'+uri);
    assert.equal(u.origin,'https://local.invalid','external GLB dependency');
    assert(!u.search&&!u.hash&&goodPath(u.pathname),'invalid GLB dependency');
    result.add(u.pathname);
  }
  return [...result].sort();
}
/** Pure read verifier. Each reviewed source and GLB byte pin is read once;
 * mesh payloads are read and checked one at a time (never mounted/indexed). */
export async function verifyClosedD09Sources(read=defaultRead,ships=Object.keys(closedD09ManifestPins)){
 const cache=new Map(),sources=new Map();
 async function pin(p,expectedPath=p.uri??p.path,{retain=false}={}){
  assert(goodPath(expectedPath)&&expectedPath===(p.uri??p.path)&&Number.isSafeInteger(p.bytes)&&p.bytes>0&&/^[a-f0-9]{64}$/.test(p.sha256),'unsafe source pin '+expectedPath);
  const old=cache.get(expectedPath);
  if(old){assert(same(old.pin,p),'conflicting pin '+expectedPath);if(old.data)return old.data;if(!retain)return undefined;}
  const b=Buffer.from(await read(expectedPath));assert.equal(b.length,p.bytes,'byte mismatch '+expectedPath);assert.equal(hash(b),p.sha256,'SHA mismatch '+expectedPath);
  cache.set(expectedPath,{pin:p,...(retain?{data:b}:{})});return b;
 }
 const result=[];
 for(const ship of ships){
  const frozen=closedD09ManifestPins[ship];assert(frozen,'unexpected closed D09 ship '+ship);
  const m=parse(await pin(frozen));noMount(m);
  assert.equal(m.schema,1);assert.equal(m.authority,null);assert.equal(m.scope,'single '+ship+' near group exact source only, original neighbor group remains blocked; no seat, flight or release grant');
  assert.deepEqual(Object.keys(m.sourcePins).sort(),Object.keys(sourcePaths).sort());
  for(const [id,path] of Object.entries(sourcePaths)){
   const p=m.sourcePins[id],b=await pin(p,path,{retain:true});
   if(!sources.has(id))sources.set(id,parse(b));
  }
  const registry=sources.get('registry'),contract=sources.get('contract'),streaming=sources.get('streaming'),variant=sources.get('variant'),routes=sources.get('routes');
  noMount(registry,contract,streaming,variant);assert.equal(contract.authority,null);
  assert(contract.station.blockedNeighborGroups.includes('exterior-'+ship),'original neighbor block absent '+ship);
  assert.equal(contract.station.expeditionHatch.enabled,false);assert.equal(contract.station.expeditionHatch.authority,null);
  assert(variant.shipIds.includes(ship));
  assert.equal(routes.state,'offline candidate; no network/domain registration or runtime permission');
  const route=routes.routes.find(x=>x.id==='port-'+ship);assert(route);
  assert.deepEqual(route.pointsENH.map(p=>[256-p[1],344+p[0],p[2]]),m.routeENH);
  assert.deepEqual(m.approachENH,m.routeENH[2]);assert.deepEqual(m.insideENH,m.routeENH[3]);
  assert.deepEqual(m.capsuleTube,{centerRadius:.45,extractionMargin:1,minH:-6.35,maxH:-3.65});
  const groups=['exterior','corridor','habitat','cockpit'].map(x=>x+'-'+ship);
  assert.deepEqual(m.groups,groups);
  const streamShip=streaming.ships.find(x=>x.id===ship);
  const leafId='port-'+ship+'-cabin-17',mountId='d09-'+ship+'-mount';
  assert.equal(streamShip.closedHatch,leafId);assert.deepEqual(streamShip.sourceGroups,groups);assert.equal(streamShip.supportSameAllModes.ready,false);
  const base=registry.placements[leafId].compiledTransform,mount=variant.mountAsset;
  const expectedIds=[mountId],placementGroups=new Map();
  for(const g of groups){
   const source=streaming.groups[g];assert.equal(source.mountAllowed,false);assert.equal(source.support.ready,false);assert.equal(source.N,'unbound');
   for(const id of source.instances){assert(!placementGroups.has(id));placementGroups.set(id,g);expectedIds.push(id);}
  }
  assert.equal(m.placements.length,22);assert.equal(m.resources.length,15);assert.equal(m.meshes.length,20);
  const placements=unique(m.placements,'instanceId'),resources=unique(m.resources,'uri'),meshes=unique(m.meshes,'path');
  assert.deepEqual([...placements.keys()].sort(),expectedIds.sort());
  const dependencies=new Set(),meshPaths=new Set(),dynamic=[];
  for(const p of placements.values()){
   assert(resources.has(p.visual.uri)&&same(resources.get(p.visual.uri),p.visual),'placement V pin mismatch '+p.instanceId);
   dependencies.add(p.visual.uri);
   if(p.instanceId===mountId){
    assert.deepEqual(p.transform,base);assert.equal(p.group,'exterior-'+ship);assert.equal(p.assetId,mount.assetId);assert.equal(p.visual.uri,mount.uri);assert.equal(p.visual.sha256,mount.sha256);
    assert.equal(p.dynamic,false);assert.equal(p.support,false);assert.equal(p.mesh,null);continue;
   }
   const original=registry.placements[p.instanceId],def=registry.assetDefinitions[original.assetId],g=placementGroups.get(p.instanceId),near=streaming.groups[g].nearVisual.find(x=>x.placementId===p.instanceId);
   assert.equal(p.group,g);assert.equal(p.assetId,original.assetId);assert.equal(near.uri,p.visual.uri);assert.deepEqual(near.transform,original.compiledTransform);
   if(p.instanceId===leafId){
    dynamic.push(p.instanceId);assert.equal(p.dynamic,true);assert.equal(p.support,false);assert.equal(p.mesh,null);
    assert.equal(p.visual.sha256,variant.sourceLeaf.sha256);
    assert.deepEqual(p.transform,{position:[base.position[0],base.position[1]-.06,base.position[2]],rotation:[0,0,0,1],scale:[1,1,1]});
   }else{
    assert.equal(p.dynamic,false);assert.equal(p.support,def.collision.supportRequired===true);assert.deepEqual(p.transform,original.compiledTransform);
    const path=root+'d09-native-'+ship+'/'+p.instanceId+'.mesh.json';
    assert(p.mesh?.path===path&&meshes.has(path)&&same(p.mesh,meshes.get(path))&&!meshPaths.has(path),'placement S pin mismatch '+p.instanceId);
    assert.deepEqual(p.mesh,meshes.get(path));meshPaths.add(path);
    const x=parse(await pin(p.mesh,path));
    assert.equal(x.schema,1);assert.deepEqual(x.source,p.visual);assert.deepEqual(x.placement,{instanceId:p.instanceId,transform:p.transform});
    assert.equal(x.sourceTriangles,p.mesh.sourceTriangles);assert.equal(p.mesh.sourceSha256,p.visual.sha256);
    assert.equal(x.vertices.length,p.mesh.vertices);assert.equal(x.triangles.length,p.mesh.triangles);assert(x.triangles.length<=x.sourceTriangles);
    assert(x.vertices.every(t=>vec(t,3))&&x.triangles.every(t=>Array.isArray(t)&&t.length===3&&t.every(i=>Number.isSafeInteger(i)&&i>=0&&i<x.vertices.length)),'invalid source triangle payload '+p.instanceId);
   }
  }
  assert.deepEqual(dynamic,[leafId]);assert.deepEqual([...meshPaths].sort(),[...meshes.keys()].sort());
  // Walk actual GLB external image/buffer references, not merely filenames.
  for(const p of resources.values()){
   const isMount=p.uri===mount.uri;
   if(isMount)assert.equal(p.sha256,mount.sha256);
   else{const r=registry.resourceIndex[p.uri];assert(r&&r.path==='public'+p.uri&&same(r,p),'original registry resource pin mismatch '+p.uri);}
   const b=await pin(p,p.uri,{retain:true});
   if(p.uri.endsWith('.glb')){
    const refs=glbDependencies(b,p.uri);
    if(!isMount)assert.deepEqual(refs,[...(registry.resourceIndex[p.uri].externalDependencies??[])].sort());
    for(const d of refs){assert(resources.has(d),'unclosed GLB dependency '+d);dependencies.add(d);}
   }
  }
  assert.deepEqual([...dependencies].sort(),[...resources.keys()].sort(),'unreferenced/missing V closure');
  result.push({ship,manifestSha256:frozen.sha256,placements:placements.size,visualPins:resources.size,meshPins:meshes.size,candidateOnly:true,mountAllowed:false,originalNeighborBlocked:true});
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 console.log(JSON.stringify({ships:await verifyClosedD09Sources(),scope:'exact closed source package only, no mounted gameplay or production grant'}));
}
