/** Visual-only original crater finish. The old Q1/S and split V remain
 * immutable; four verified near-tier replacements partition only existing
 * original ground triangles and reconstruct the original fragment colour
 * chain as one shared texture, leaving all props, positions, normals, and
 * collision authorities unchanged. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {craterGroundDetailManifest,craterGroundDetailVisuals,craterGroundDetailTexture} from '../../../shared/original-crater-ground-detail-pins';
type Cell={chunkId:string;assetId:string;original:VerifiedVisualPin;visual:VerifiedVisualPin;originalTriangles:number;groundTriangles:number;propTriangles:number};
type Detail={schemaVersion:number;authority:string;candidateOnly:boolean;sourceShaderGitBlob:string;sourceGroundTriangles:number;texture:VerifiedVisualPin;textureResolution:number;cells:Cell[]};
const equal=(a:VerifiedVisualPin,b:VerifiedVisualPin)=>a.uri===b.uri&&a.sha256===b.sha256&&a.bytes===b.bytes;
const hash=async(b:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b as BufferSource)),v=>v.toString(16).padStart(2,'0')).join('');
export async function replaceOriginalCraterGroundDetail(registry:CompiledRegistry,deps:Map<string,readonly VerifiedVisualPin[]>,get:(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>,signal?:AbortSignal){
 const p=craterGroundDetailManifest,raw=await get(p.uri+'?v='+p.sha256,signal);signal?.throwIfAborted();
 if(raw.byteLength!==p.bytes||await hash(raw)!==p.sha256)throw Error('original crater detail manifest pin');
 const m=JSON.parse(new TextDecoder().decode(raw)) as Detail, assets=registry.sharedAssets,digests=registry.sharedAssetDigests;
 if(m.schemaVersion!==1||m.authority!=='none'||!m.candidateOnly||m.sourceShaderGitBlob!=='522a2aa4979867d644bb205104e013ffb567d77a'||m.sourceGroundTriangles!==77110||m.textureResolution!==2048||!equal(m.texture,craterGroundDetailTexture)||m.cells.length!==4||!assets||!digests)throw Error('original crater detail manifest shape');
 const allowed=new Set(['0:-1','0:0','-1:-1','-1:0'].map(x=>'original-west/q1-crater/'+x));
 const changes=await Promise.all(m.cells.map(async c=>{
  const old=assets[c.assetId],ch=registry.chunks.find(x=>x.chunkId===c.chunkId),near=old?.visual.lods.find(x=>x.level===0);
  if(!allowed.delete(c.chunkId)||!ch?.assetIds?.includes(c.assetId)||!old||!near||near.uri!==c.original.uri||near.sha256!==c.original.sha256||near.byteLength!==c.original.bytes||!craterGroundDetailVisuals.some(v=>equal(v,c.visual))||c.groundTriangles<=0||c.propTriangles<=0||c.groundTriangles+c.propTriangles!==c.originalTriangles)throw Error('original crater detail owner mismatch '+c.chunkId);
  const asset={...old,revision:old.revision+'-ground-'+c.visual.sha256.slice(0,12),visual:{...old.visual,lods:old.visual.lods.map(l=>l.level===0?{...l,uri:c.visual.uri,sha256:c.visual.sha256,byteLength:c.visual.bytes}:l)}};
  const digest=await hash(new TextEncoder().encode(JSON.stringify(asset)));
  return {c,asset,digest};
 }));
 signal?.throwIfAborted();
 if(allowed.size)throw Error('incomplete original crater detail owner set');
 for(const {c,asset,digest} of changes){assets[c.assetId]=asset;digests[c.assetId]=digest;deps.delete(c.original.uri);deps.set(c.visual.uri,[c.visual,m.texture]);}
}
