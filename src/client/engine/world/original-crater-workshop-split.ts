import {craterWorkshopSplitManifest,craterWorkshopSplitPins} from '../../../shared/original-crater-workshop-split-r3-pins';
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
type Asset=NonNullable<CompiledRegistry['sharedAssets']>[string];
type Cell={chunkId:string;assetId:string;originalRevision:string;asset:Asset;assetDigest:string;pins:VerifiedVisualPin[]};
export async function replaceOriginalCraterWorkshopStatic(registry:CompiledRegistry,deps:Map<string,readonly VerifiedVisualPin[]>,get:(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>,signal?:AbortSignal){
 const pin=craterWorkshopSplitManifest,b=await get(pin.uri+'?v='+pin.sha256,signal);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
 if(b.byteLength!==pin.bytes||hash!==pin.sha256)throw Error('workshop split manifest mismatch');
 const m=JSON.parse(new TextDecoder().decode(b)) as {schema:number;authority:string;cells:Cell[]};
 const assets=registry.sharedAssets,digests=registry.sharedAssetDigests;
 const required=new Set(['0:-1','0:0','0:1','1:-1','-1:-1','-1:0'].map(x=>'original-west/q1-crater/'+x));
 if(!assets||!digests||m.schema!==1||m.authority!=='none'||m.cells.length!==required.size)throw Error('workshop split manifest shape');
 const changes=m.cells.map(c=>{
  const old=assets[c.assetId],chunk=registry.chunks.find(ch=>ch.chunkId===c.chunkId);
  if(!required.delete(c.chunkId)||!old||!chunk?.assetIds?.includes(c.assetId)||old.revision!==c.originalRevision||c.asset.assetId!==c.assetId||
   JSON.stringify(old.collision)!==JSON.stringify(c.asset.collision)||old.visual.basis!==c.asset.visual.basis||old.kind!==c.asset.kind||
   c.pins.length!==3||c.asset.visual.lods.length!==3||!c.asset.visual.lods.every(l=>c.pins.some(p=>p.uri===l.uri&&p.sha256===l.sha256&&p.bytes===l.byteLength)&&old.visual.lods.some(o=>o.level===l.level&&typeof o.byteLength==='number'&&typeof l.byteLength==='number'&&o.byteLength>=l.byteLength))||
   !c.pins.every(p=>craterWorkshopSplitPins.some(q=>q.uri===p.uri&&q.sha256===p.sha256&&q.bytes===p.bytes))||!/^[a-f0-9]{64}$/.test(c.assetDigest))throw Error('workshop split owner mismatch '+c.chunkId);
  return {c,old};
 });
 if(required.size)throw Error('incomplete workshop split');
 for(const {c,old} of changes){for(const l of old.visual.lods)deps.delete(l.uri);assets[c.assetId]=c.asset;digests[c.assetId]=c.assetDigest;for(const p of c.pins)deps.set(p.uri,[p]);}
}
