/** Read-only historical loss audit. Rows are generated with the original
 * export traversal, never by allocating 120 fictitious texture IDs.
 * A matching image alone is not proof of a restored node/material slot. */
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
const require=createRequire(import.meta.url),{PNG}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'));
import {createHash} from 'node:crypto';
import {invokeBuilder,makeAssetId} from '../asset-pipeline/export-legacy/b-legacy-common.mjs';
const historical='9d657049171018d600c02c730113879347891ecc';
const baseline='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
const candidate=process.argv.find(x=>x.startsWith('--candidate='))?.slice(12)??'25e29a990212db49a75430cbadde85664c4876ee';
const git=(...args:string[])=>execFileSync('git',args,{maxBuffer:64*1024*1024});
const json=(rev:string,p:string)=>JSON.parse(git('show',rev+':'+p).toString());
const prefix='assets-source/world-v4/legacy/';
const ledger=json(historical,prefix+'runtime/object-region-ledger.json');
const builders=json(historical,prefix+'q1/q1-current-ledger.json');
const activities=json(historical,prefix+'runtime/b-activity-port-map.json');
const registry=json(candidate,prefix+'legacy-world.registry.json');
const batch=['b-batch-assets.json','b-batch-assets-wave2.json'].flatMap(f=>json(historical,'tools/asset-pipeline/export-legacy/'+f).entries);
const mapKeys=['map','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap','aoMap','bumpMap','envMap','lightMap','displacementMap'];
const hash=(b:Buffer|Uint8Array)=>createHash('sha256').update(b).digest('hex');
const readGlb=(rev:string,path:string)=>{
 const b=git('show',rev+':'+path);
 if(b.toString('ascii',0,4)!=='glTF')throw Error('not GLB '+path);
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
 return {sha256:hash(b),bytes:b.length,images:j.images?.length??0,textureSlots:(j.materials??[]).reduce((n:number,m:any)=>n+['baseColorTexture','metallicRoughnessTexture'].filter(k=>m.pbrMetallicRoughness?.[k]!==undefined).length+['normalTexture','occlusionTexture','emissiveTexture'].filter(k=>m[k]!==undefined).length,0)};
};
const listed=new Set(registry.chunks.flatMap((c:any)=>c.instances.map((i:any)=>i.assetId)));
const workRevision=git('rev-parse','HEAD').toString().trim();
// A historical ledger ID can be wrong about the original region. Keep the
// original ID stable but identify the actual source owner and replacement.
const localCandidates=git('ls-files','public/models/world-v4/legacy').toString().split(/\r?\n/).filter(f=>f.endsWith('.glb'));
const sourceCandidates=(id:string)=>localCandidates.filter(f=>id.includes('tavern-surfaces')||id.includes('warrior-forge-dressing')?f.includes('/original-warrior-city-r1/'):id.includes('palace-dressing')?f.includes('/original-palace-r1/'):id.includes('first-mine-deep-works')?f.includes('/original-first-mine-workface-r1/')||f.includes('/original-mine-waterline-r1/'):id.includes('interlayer-lift')?f.includes('/original-second-shaft-arrival-r1/'):id.includes('return-relocation')?f.includes('/original-return-r1/')||f.includes('/original-return-r2-aperture/')||f.includes('/original-mine-camp-recovery-r1/'):false);
function materialPixels(path:string){
 const b=git('show',workRevision+':'+path),len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len).toString()),bin=b.subarray(28+len),images:string[]=[];
 for(const [i,m] of (j.images??[]).entries()){
  if(m.mimeType!=='image/png'||m.bufferView===undefined)continue;
  const v=j.bufferViews[m.bufferView],png=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);let end=8;
  while(end+12<=png.length){const n=png.readUInt32BE(end),type=png.toString('ascii',end+4,end+8);end+=n+12;if(type==='IEND')break;}
  images[i]=hash(PNG.sync.read(png.subarray(0,end)).data);
 }
 const result:{path:string;node:string;key:string;pixelSHA:string;sha256:string}[]=[];
 const sha256=hash(b);
 for(const n of j.nodes??[]){if(n.mesh===undefined||!n.name)continue;for(const prim of j.meshes[n.mesh].primitives){
  const m=j.materials?.[prim.material];
  for(const [key,ti] of [['map',m?.pbrMetallicRoughness?.baseColorTexture?.index],['emissiveMap',m?.emissiveTexture?.index],['normalMap',m?.normalTexture?.index],['aoMap',m?.occlusionTexture?.index]] as const){
   if(ti===undefined)continue;const h=images[j.textures[ti]?.source];if(h)result.push({path,node:n.name,key,pixelSHA:h,sha256});
  }
 }}return result;
}
const materialCache=new Map<string,ReturnType<typeof materialPixels>>();
// Use F7's actual frozen gate implementation, not a second minimum-list definition.
const gateCode=git('show',candidate+':tools/q2-release-qa/migration-parity-gate.mjs');
const {legacyRequired}=await import('data:text/javascript;base64,'+gateCode.toString('base64'));
const required=legacyRequired(ledger,builders,activities);
const checklist=required.map((r:any)=>{
 const assetId=r.id.startsWith('asset:')?r.id.slice(6):undefined;
 const a=assetId&&registry.sharedAssets[assetId],v=a?.visual?.lods?.[0];
 return {...r,rawRegistry:assetId&&listed.has(assetId)?{assetId:a.assetId,uri:v?.uri,sha256:v?.sha256}:null,status:'unverified',gap:assetId?'raw listing is not actual normal host mounting; identify effective selection and prove V/S/visual':'normal-host replacement and real original behavior evidence'};
});
const rows=[];
for(const a of ledger.objects){
 const lost=Number(a.warnings.join(' ').match(/(\d+) texture map\(s\) dropped/)?.[1]??0);if(!lost)continue;
 const spec=batch.find((s:any)=>makeAssetId(s.domainId,s.chunkId,s.semantic)===a.assetId);
 const maps:any[]=[],errors:string[]=[];
 try{
  if(!spec)throw Error('missing frozen builder spec');
  const {owner}=await invokeBuilder(spec);
  let mesh=0;
  owner.traverse((n:any)=>{
   if(!n.isMesh||!n.material)return;
   const index=mesh++,materials=Array.isArray(n.material)?n.material:[n.material];
   materials.forEach((m:any,slot:number)=>{for(const key of mapKeys){
    const t=m[key];if(!t)continue;
    const img=t.image,bytes=ArrayBuffer.isView(img?.data)?Buffer.from(img.data.buffer,img.data.byteOffset,img.data.byteLength):undefined;
    maps.push({mesh:index,node:n.name||null,material:slot,materialName:m.name||null,key,texture:t.name||null,size:[img?.width??null,img?.height??null],pixelSHA:bytes?hash(bytes):null,status:'slot-unverified'});
   }});
  });
 }catch(e){errors.push(String(e));}
 const sourceBlob=spec?git('rev-parse',baseline+':'+spec.module).toString().trim():null;
 const worktreeBlob=spec?git('hash-object',spec.module).toString().trim():null;
 const definition=registry.sharedAssets[a.assetId],v=definition?.visual?.lods?.[0];
 let rawRegistryVisual:any=null;if(v&&listed.has(a.assetId))try{rawRegistryVisual={uri:v.uri,...readGlb(candidate,prefix+v.uri)};}catch(e){errors.push(String(e));}
 const replacements=sourceCandidates(a.assetId),all=[];
 for(const p of replacements)try{let slots=materialCache.get(p);if(!slots){slots=materialPixels(p);materialCache.set(p,slots);}all.push(...slots);}catch(e){errors.push(p+': '+String(e));}
 const exactBuilderFile=sourceBlob===worktreeBlob;
 for(const m of maps){
  // Unnamed nodes, changed source, and pixel-only evidence never establish
  // exact source-material bindings. Require the same unique authored name.
  const hits=m.node&&m.pixelSHA?all.filter(x=>x.node===m.node&&x.key===m.key&&x.pixelSHA===m.pixelSHA):[];
  m.matches=hits;
  if(exactBuilderFile&&hits.length===1&&maps.filter(q=>q.node===m.node&&q.key===m.key).length===1)m.status='source-slot-byte-match-pending-host';
 }
 rows.push({id:a.assetId,actualScope:a.assetId.includes('tavern-surfaces')?'underground/warrior-city/tavern':a.domainId,expectedHistoricalSlots:lost,enumeratedSlots:maps.length,sourceBlob,worktreeBlob,exactBuilderFile,rawRegistryVisual,replacements,matchedSlots:maps.filter(m=>m.status==='source-slot-byte-match-pending-host').length,maps,errors,verdict:'unverified'});
}
const extras=[['town-light-trail','town-lights.ts'],['scenery-street-lamps','scenery.ts'],['scenery-plaza-pavers','scenery.ts'],['plaza-snow-supply','plaza-snow-supply.ts'],['town-window-activity','town-window.ts'],['tavern-table-cups','tavern-table-cups.ts'],['town-sky-clouds','town-sky-clouds.ts'],['forest-campfires','town-campfires.ts'],['town-district-housing','viewer.ts'],['original-town-label-atlas','museum-label-atlas.ts'],['ceremony-frost','viewer.ts'],['rail-night-board','viewer.ts']];
const result={baseline,candidate,historical,workRevision,minimum:checklist.length,checklist,extraGaps:extras.map(([id,path])=>({id,status:'unverified',source:'tools/voxel-tavern/town-blockout/'+path})),textureHistoricalSlots:rows.reduce((n,r)=>n+r.expectedHistoricalSlots,0),textureEnumeratedSlots:rows.reduce((n,r)=>n+r.enumeratedSlots,0),matchedSlots:rows.reduce((n,r)=>n+r.matchedSlots,0),rows};
if(process.argv.includes('--summary'))console.log(JSON.stringify({...result,checklist:undefined,rows:rows.map(({maps,...r})=>r)},null,2));else console.log(JSON.stringify(result));
