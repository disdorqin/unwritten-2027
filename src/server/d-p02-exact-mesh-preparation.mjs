/** Fixed D-P02 source extraction using the existing C triangle sidecar and
 * compiler. Only the four frozen, untransformed TLS GLBs are accepted.
 * Temporary compiler inputs live in the isolated ledger scratch, never in
 * the historical selection. No second collider implementation or entry grant. */
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {resolve,dirname,join,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {decodeGlb} from '../../tools/asset-pipeline/import-source/sky-space-core/extract-original-sky-core.mjs';
import {buildCompiledRegistry} from '../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
import {createDP02ClosedPreparation} from './d-p02-closed-preparation.mjs';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='assets-source/world-v4/space/d-p02-aperture-runtime-v1/';
const prefix='/d-p02-exact-source/';
const sourcePin='e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16';
const reviewPin='37fba5c5a76f8a4f5515e92d8b9c89b96afaf3134194a481cd4757cd31f08e87';
const selectionPin='c707efa7a079479461e1999d422fe861214012bc7417b57fe508c827a78b9856';
export const dP02ExactRegistryPin='8b961ce4600aa9f6231216cbb0f28184d653121e20690640b0246cec10ae501c';
const invariant=(v,m)=>{if(!v)throw Error(m)};
const readPin=(root,path,hash)=>{const raw=readFileSync(resolve(root,path));if(path.endsWith('.json'))return exactPinnedJson(raw,hash);invariant(sha(raw)===hash,'D-P02 exact source pin mismatch '+path);return raw};
function primitiveData(j,bin,i,type,component,width){
 const a=j.accessors[i],v=j.bufferViews[a?.bufferView];
 invariant(a&&v&&a.type===type&&a.componentType===component&&!a.normalized&&!a.sparse&&v.buffer===0&&!v.byteStride&&!v.extensions&&Number.isSafeInteger(a.count)&&a.count>0,'D-P02 unsupported accessor');
 const off=(a.byteOffset??0)+(v.byteOffset??0),bytes=a.count*width;
 invariant(off>=0&&off+bytes<=bin.length&&(a.byteOffset??0)+bytes<=v.byteLength,'D-P02 accessor range');
 return {count:a.count,data:bin.subarray(off,off+bytes)};
}
export function deriveExactStationSidecar(bytes,row,lowSource){
 invariant(sha(bytes)===row.geometrySha256,'D-P02 geometry identity mismatch');
 const {j,bin}=decodeGlb(bytes);
 invariant(j.nodes.length===1&&j.meshes.length===1&&j.scenes[j.scene??0].nodes.join(',')==='0'&&j.nodes[0].mesh===0&&!['matrix','translation','rotation','scale','skin','extensions','children'].some(k=>j.nodes[0][k]!==undefined)&&!j.animations?.length&&j.buffers.length===1&&!j.buffers[0].uri,'D-P02 geometry transform unsupported');
 const vertices=[],triangles=[];
 for(const p of j.meshes[0].primitives){
  invariant((p.mode??4)===4&&!p.targets&&!p.extensions&&p.indices!==undefined,'D-P02 unsupported primitive');
  const pos=primitiveData(j,bin,p.attributes.POSITION,'VEC3',5126,12),idx=primitiveData(j,bin,p.indices,'SCALAR',5123,2),offset=vertices.length;
  invariant(idx.count%3===0,'D-P02 non-triangular indices');
  for(let k=0;k<pos.count;k++){
   const v=[pos.data.readFloatLE(k*12),-pos.data.readFloatLE(k*12+8),pos.data.readFloatLE(k*12+4)];
   invariant(v.every(Number.isFinite),'D-P02 nonfinite vertex');vertices.push(v.map(x=>Object.is(x,-0)?0:x));
  }
  for(let k=0;k<idx.count;k+=3){
   const t=[0,1,2].map(n=>idx.data.readUInt16LE((k+n)*2));invariant(t.every(i=>i<pos.count),'D-P02 invalid index');triangles.push(t.map(i=>i+offset));
  }
 }
 invariant(triangles.length===row.sourceTriangles,'D-P02 source triangle count mismatch');
 const surfaces=[];
 if(row.support){
  const s=lowSource.lowSupport;invariant(s.sourceSha256===row.geometrySha256&&s.triangles.length===row.support.sourceLowTriangles,'D-P02 low source identity');
  const keep=s.triangles.filter(ids=>{
   const [a,b,c]=ids.map(i=>s.verticesENH[i]),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
   const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);
   return Math.min(a[2],b[2],c[2])>=-.005&&Math.max(a[2],b[2],c[2])<=.22&&l>1e-10&&Math.abs(n[2])>=Math.cos(Math.PI/6)*l;
  });
  invariant(keep.length===row.support.floorTriangles,'D-P02 low source count');
  surfaces.push({id:'verified-low-support',vertices:s.verticesENH,triangles:keep});
 }
 return {schemaVersion:2,assetId:row.assetId,source:row.geometryUri+'#sha256='+row.geometrySha256,frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],surfaces,obstacles:[{id:'source-mesh-two-sided',vertices,triangles}]};
}
export function createDP02ExactMeshPreparation(root,scratchRoot){
 root=realpathSync(root);scratchRoot=realpathSync(scratchRoot);
 const previous=createDP02ClosedPreparation(root),historical=JSON.parse(readPin(root,base+'closed-resource-selection.json',selectionPin));
 const frozen=JSON.parse(readPin(root,'assets-source/world-v4/review-d6-pre/registry-candidate.json',sourcePin));
 const reviewed=JSON.parse(readPin(root,base+'complex-mesh-source.json',reviewPin));
 invariant(reviewed.entryAllowed===false&&reviewed.authority==='none'&&reviewed.rows.length===4,'D-P02 review scope changed');
 const chunks=structuredClone(historical.chunks),sourceBytes=new Map(),generated=[];
 for(const a of Object.values(previous.registry.sharedAssets)){
  const raw=previous.sourceBytes.get('/d-p02-source/'+a.collision.uri);invariant(raw&&raw.length===a.collision.byteLength&&sha(raw)===a.collision.sha256,'D-P02 retained sidecar identity');sourceBytes.set(a.collision.uri,raw);
 }
 const omitted=new Set(historical.missingPlacements);
 for(const row of reviewed.rows){
  invariant(row.geometryUri.startsWith('/models/world-v4/space/tls-v1/')&&!row.geometryUri.includes('..'),'D-P02 unsafe geometry');
  const source=frozen.resourceIndex[row.sidecar];
  invariant(source?.path===row.sidecar&&source.sha256===row.sidecarSha256&&Number.isSafeInteger(source.bytes)&&source.bytes>0,'D-P02 frozen sidecar mismatch');
  const original=JSON.parse(exactPinnedJson(readFileSync(resolve(root,row.sidecar)),source.sha256,source.bytes));
  const visual=readPin(root,'public'+row.geometryUri,row.geometrySha256),raw=deriveExactStationSidecar(visual,row,original);
  const b=Buffer.from(JSON.stringify(raw)),hash=sha(b),uri='generated-d-p02/'+row.assetId+'.json';
  sourceBytes.set(uri,b);
  const asset=structuredClone(frozen.assetDefinitions[row.assetId]);
  invariant(asset&&asset.visual.lods.length===1&&asset.visual.lods[0].uri===row.geometryUri&&asset.collision.uri===row.sidecar&&asset.collision.supportRequired===!!row.support,'D-P02 frozen asset mismatch');
  asset.collision={...asset.collision,uri};asset.revision=sha(Buffer.from(asset.revision+':'+hash)).slice(0,16);
  for(const p of row.placements){
   const c=chunks.find(c=>c.chunkId===p.chunkId),src=frozen.registryPayload.chunks.find(c=>c.chunkId===p.chunkId),i=src?.instances.find(i=>i.instanceId===p.instanceId);
   invariant(c&&i&&omitted.delete(p.instanceId)&&i.assetId===row.assetId&&c.domainId===p.domainId&&JSON.stringify(i.transform)===JSON.stringify(p.transform),'D-P02 frozen placement mismatch');
   if(!c.assets.some(a=>a.assetId===asset.assetId))c.assets.push(asset);c.instances.push(i);
  }
  generated.push({assetId:row.assetId,sha256:hash,bytes:b.length,triangles:row.sourceTriangles,placements:row.placements.length,walkable:row.support?.floorTriangles??0});
 }
 invariant(omitted.size===0&&chunks.reduce((n,c)=>n+c.instances.length,0)===45,'D-P02 omitted placements remain');
 const dir=mkdtempSync(join(scratchRoot,'d-p02-exact-'));
 try{
  // Only compiler sidecars, no duplicated GLB or project files.
  for(const [uri,b] of sourceBytes){const p=resolve(dir,uri);invariant(p.startsWith(dir+sep),'D-P02 temporary path escape');mkdirSync(dirname(p),{recursive:true});writeFileSync(p,b);}
  const registry=buildCompiledRegistry(chunks,{assetRoot:root,publicRoot:resolve(root,'public/models'),sidecarRoot:dir,sidecarBaseUrl:'/d-p02-exact-source',includeCollisionIntegrity:true});
  const bytes=Buffer.from(JSON.stringify(registry));
  invariant(Object.keys(registry.sharedAssets).length===28&&registry.chunks.length===8&&registry.chunks.every(c=>!c.portals?.length),'D-P02 exact registry scope');
  invariant(bytes.length===43191&&sha(bytes)===dP02ExactRegistryPin,'D-P02 exact compiled pin mismatch');
  return {bytes,registry,sha256:sha(bytes),sourceBytes:new Map([...sourceBytes].map(([uri,b])=>[prefix+uri,b])),generated,entryAllowed:false,authority:'none'};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
