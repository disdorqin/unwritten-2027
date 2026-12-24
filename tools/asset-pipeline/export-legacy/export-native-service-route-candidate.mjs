// Exact reviewed first-piece service route, candidate only. Dynamic bindings
// remain unapproved; no other room/ship groups or original cap are opened.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),read=p=>readFileSync(resolve(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
const pins={
 registry:['assets-source/world-v4/review-d6-pre/registry-candidate.json','e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16'],
 contract:['assets-source/world-v4/review-d6-pre/d-firstpiece-entry-contract.json','cf26ba4b73557e9c4c60516a28c76cecf8b60334ac942ba64d00195f414c7fa6'],
 streaming:['assets-source/world-v4/review-d6-pre/room-streaming-candidate.json','add47db402a04535398e1c323a8bfa67d7d63b669351490eafb515a8de42a6a7'],
 service:['assets-source/world-v4/space/weiyang-service-r2/index.json','fd54de926bc58991e1275b84d8fad83b9c1c6ebf84ee3012eb06da367e87d488'],
 pressure:['assets-source/world-v4/space/d07-pressure-leaves/variant.json','60c976ce6869b7a2cffaa784cc33817960324793cdc4287b0f378bd38aca9aa9'],
};
const sourcePins={},source={};for(const [k,[path,sha256]] of Object.entries(pins)){const b=read(path);assert.equal(hash(b),sha256);sourcePins[k]={path,sha256,bytes:b.length};source[k]=JSON.parse(b);}
const {registry,contract,streaming,service,pressure}=source;
assert([registry,contract,streaming,pressure].every(x=>x.candidateOnly&&!x.mountAllowed));assert.equal(contract.station.canonicalJoint.authority,null);assert.equal(contract.station.pressureVestibule.authority,null);
const groups=['deck--6','expedition-outfit','expedition-outfit-airlock','port-common'];
assert.deepEqual(contract.station.coreGroups,['sealed-canonical-approach',...groups]);
const pressureRows=new Map();for(const r of pressure.assetRevisions)for(const id of r.instances)pressureRows.set(id,r);
const resources=new Map(),sidecars=new Map(),placements=[];
function resource(uri){
 const x=registry.resourceIndex[uri];assert(x&&x.uri===uri&&x.path==='public'+uri);const b=read(x.path);assert.equal(b.length,x.bytes);assert.equal(hash(b),x.sha256);
 const row={uri,bytes:x.bytes,sha256:x.sha256};resources.set(uri,row);
 for(const dep of x.externalDependencies??[])resource(typeof dep==='string'?dep:dep.uri);
 return row;
}
for(const group of groups){
 const g=streaming.groups[group];assert(g.id===group&&!g.mountAllowed&&!g.support.ready);
 for(const id of g.instances){
  const a=registry.placements[id],def=registry.assetDefinitions[a.assetId],near=g.nearVisual.find(x=>x.placementId===id);
  assert(a&&def&&near);assert.deepEqual(a.compiledTransform,near.transform);
  let assetId=a.assetId,visual,collision;
  const revised=pressureRows.get(id);
  if(revised){
   assetId=revised.assetId;
   const raw=read('public'+revised.uri);assert.equal(raw.length,revised.source.bytes);assert.equal(hash(raw),revised.source.sha256);
   visual={uri:revised.uri,bytes:raw.length,sha256:hash(raw)};resources.set(visual.uri,visual);
   const s=read(revised.sidecar);collision={path:revised.sidecar,bytes:s.length,sha256:hash(s)};
  }else{
   visual=resource(near.uri);const x=registry.sidecarIndex[a.assetId]?.source;
   if(x){
    const s=read(x.path),text=s.toString('utf8');assert.deepEqual(Buffer.from(text),s,'UTF-8 exact sidecar');
    const canonical=Buffer.from(text.replace(/\r\n/g,'\n')),crlf=Buffer.from(canonical.toString().replace(/\n/g,'\r\n'));
    const representation=canonical.length===x.bytes&&hash(canonical)===x.sha256?'LF':crlf.length===x.bytes&&hash(crlf)===x.sha256?'CRLF':undefined;
    assert(representation,'historical exact source identity mismatch '+x.path);
    collision={path:x.path,bytes:canonical.length,sha256:hash(canonical),historical:{bytes:x.bytes,sha256:x.sha256,representation}};
   }
  }
  if(collision)sidecars.set(collision.path,collision);
  placements.push({group,instanceId:id,assetId,sourceAssetId:a.assetId,transform:a.compiledTransform,visual,collision:collision??null});
 }
}
assert.equal(new Set(placements.map(x=>x.instanceId)).size,placements.length);assert.equal(placements.length,32);
assert(!placements.some(x=>x.instanceId==='r4-canonical-cap'));
assert(placements.filter(x=>pressureRows.has(x.instanceId)).every(x=>x.assetId.startsWith('uw.space.d07-pressure.')));
const west=['west-leaf--6--1','west-leaf--6-1'].map(instanceId=>{
 const p=placements.find(x=>x.instanceId===instanceId),o=service.openLeafPoses[instanceId];assert(p&&o);
 return {instanceId,closed:p.transform.position,open:[256-o.position[1],344+o.position[0],o.position[2]],rotation:p.transform.rotation};
});
const pressureLeaves=contract.station.pressureVestibule.leaves.map(x=>{
 const p=placements.find(y=>y.instanceId===x.id);assert(p&&JSON.stringify(p.transform.position)===JSON.stringify(x.closedAssemblyENH));
 return {instanceId:x.id,closed:x.closedAssemblyENH,open:x.openAssemblyENH,rotation:p.transform.rotation};
});
const result={schemaVersion:1,candidateOnly:true,mountAllowed:false,authority:null,sourcePins,groups,placements,
 resources:[...resources.values()].sort((a,b)=>a.uri.localeCompare(b.uri)),sidecars:[...sidecars.values()].sort((a,b)=>a.path.localeCompare(b.path)),
 gates:{west,inner:contract.station.pressureVestibule.inner,outer:contract.station.pressureVestibule.outer,pressureLeaves,chamberWaitENH:contract.station.pressureVestibule.chamberWaitENH,sequence:contract.station.pressureVestibule.sequence,forbidden:contract.station.pressureVestibule.forbidden},
 routeENH:contract.station.canonicalJoint.routeENH,blockedNeighborGroups:contract.station.blockedNeighborGroups,scope:'exact authored center service V/S source selection; no support provider, pressure authority, mount, other ship or transfer permission'};
const out=Buffer.from(JSON.stringify(result,null,2)+'\n'),file='assets-source/world-v4/space/d07-pressure-leaves/native-service-route-candidate.json';
if(process.argv.includes('--check'))assert.deepEqual(read(file),out);else writeFileSync(resolve(root,file),out);
console.log(JSON.stringify({placements:placements.length,visual:resources.size,sidecars:sidecars.size,bytes:out.length,sha256:hash(out),scope:result.scope}));