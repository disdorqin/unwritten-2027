/** Isolated legacy TOWN byte-ledger adaptation; never a whole-world replacement.
 * Reuse the public compiler and replay every original town asset/dependency
 * digest exactly. Other old domains are deliberately not indexed in this mode. */
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {resolve,dirname,join,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {buildCompiledRegistry} from '../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const normalized=b=>Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n'));
const json=v=>JSON.parse(JSON.stringify(v));
export const legacyRegistryPin='84fd827ce43bf8e8c15aae59b244c808d3c0987a7629c5fd3af7a564fcba234a';
export function createLegacyBudgetPreparation(root,scratchRoot){
 const assetRoot=realpathSync(resolve(root,'assets-source/world-v4/legacy'));
 // Compare against the historical budget fixture, not the current spatial
 // registry consumed by ordinary players. Keep the original digest exact.
 const original=readFileSync(resolve(assetRoot,'runtime/c-legacy-budget-r1.frozen-world.registry.json'));
 if(sha(original)!==legacyRegistryPin)throw Error('legacy frozen registry pin mismatch');
 const old=JSON.parse(original);
 const oldChunks=old.chunks.filter(c=>c.domainId==='town');
 const chunks=oldChunks.map(c=>JSON.parse(readFileSync(resolve(assetRoot,c.chunkId+'.chunk.json'),'utf8')));
 const ids=new Set(oldChunks.flatMap(c=>c.assetIds));
 if(chunks.length!==3||oldChunks.length!==3||ids.size!==18)throw Error('legacy town scope mismatch');
 const oldAssets=Object.fromEntries([...ids].map(id=>[id,old.sharedAssets[id]]));
 const oldDigests=Object.fromEntries([...ids].map(id=>[id,old.sharedAssetDigests[id]]));
 const sourceBytes=new Map();
 const dir=mkdtempSync(join(realpathSync(scratchRoot),'legacy-budget-'));
 try{
  for(const a of Object.values(oldAssets)){
   const uri=a.collision.uri;
   if(uri.startsWith('unresolved://'))throw Error('legacy town unresolved support');
   const p=realpathSync(resolve(assetRoot,uri)),dest=resolve(dir,uri);
   if(!p.startsWith(assetRoot+sep)||!dest.startsWith(dir+sep)||!uri.endsWith('.json'))throw Error('legacy sidecar outside root');
   const b=normalized(readFileSync(p));
   sourceBytes.set(uri,b);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,b);
  }
  const opts={assetRoot,publicRoot:resolve(root,'public/models'),sidecarRoot:dir};
  const baseline=json(buildCompiledRegistry(chunks,opts));
  if(!isDeepStrictEqual(baseline.chunks,oldChunks)||!isDeepStrictEqual(baseline.sharedAssets,oldAssets)||!isDeepStrictEqual(baseline.sharedAssetDigests,oldDigests))throw Error('legacy original town registry replay mismatch');
  const registry=json(buildCompiledRegistry(chunks,{...opts,includeCollisionIntegrity:true}));
  if(!isDeepStrictEqual(registry.chunks,oldChunks))throw Error('legacy placement change');
  const summary={visualBytes:0,supportBytes:0,assets:0,sidecars:sourceBytes.size};
  for(const [id,a] of Object.entries(registry.sharedAssets)){
   const before=oldAssets[id],{sha256,byteLength,...collision}=a.collision;
   if(!isDeepStrictEqual({...a,collision},before))throw Error('legacy definition change '+id);
   summary.assets++;
   for(const l of a.visual.lods)summary.visualBytes+=l.byteLength;
   const b=sourceBytes.get(a.collision.uri);
   if(!b||b.length!==byteLength||sha(b)!==sha256)throw Error('legacy sidecar identity '+id);
   summary.supportBytes+=byteLength;
  }
  const bytes=Buffer.from(JSON.stringify(registry));
  if(bytes.length!==24368||sha(bytes)!=='9238db70072e14d448b38842cbf8a111426ec4514f0396089e0cde0fee28aee5')throw Error('legacy town pinned budget registry mismatch');
  return {registry,bytes,sha256:sha(bytes),sourceBytes:new Map([...sourceBytes].map(([uri,b])=>['/vertical-slice/'+uri,b])),summary};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
