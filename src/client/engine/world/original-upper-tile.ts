import {verifyOriginalReturnShaftManifest,originalReturnShaftManifestPin,bindOriginalReturnShaftVisual} from './original-return-shaft';
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {ReturnCabinPresentation} from '../../../shared/underground-trip-presentation';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {Entity} from 'playcanvas';
type Manifest=Awaited<ReturnType<typeof verifyOriginalReturnShaftManifest>>;
type Asset=NonNullable<CompiledRegistry['sharedAssets']>[string];
export const upperTilePin={uri:'/models/world-v4/legacy/original-upper-tile-r1/manifest.json',sha256:'aec27c9a11ab3a7fb9ea3272ace3107a59435a994d79f8668147182095da5c4f'};
export const originalReturnWestChunk='original-west/q1-crater/0:-1';
export const returnShaftInstance=(chunkId:string)=>chunkId+'.return-cage.scene';
export function appendReturnCage(chunk:CompiledChunk,m:Manifest,assets:Record<string,Asset>){
 const p=m.assets.find(v=>v.id==='shaft-headframe');if(!p)throw Error('no original return cage');
 const id=chunk.chunkId+'.return-cage';
 assets[id]={assetId:id,kind:'dynamic-interactive',revision:p.sha256,visual:{materialFamily:'original-return-cage',lods:[{level:0,uri:p.uri,sha256:p.sha256,byteLength:p.bytes}]},collision:{uri:'',supportRequired:false}};
 chunk.instances.push({instanceId:returnShaftInstance(chunk.chunkId),assetId:id,chunkId:chunk.chunkId,domainId:chunk.domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}});
 return p;
}
export async function replaceOriginalUpperTile(registry:CompiledRegistry,dependencies:Map<string,readonly VerifiedVisualPin[]>,get:(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>,signal?:AbortSignal){
 const [b,m]=await Promise.all([get(upperTilePin.uri+'?v='+upperTilePin.sha256,signal),get(originalReturnShaftManifestPin.uri+'?v='+originalReturnShaftManifestPin.sha256,signal).then(verifyOriginalReturnShaftManifest)]);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
 if(sha!==upperTilePin.sha256)throw Error('original upper cut hash mismatch');
 const t=JSON.parse(new TextDecoder().decode(b)),ch=registry.chunks.find(c=>c.chunkId===originalReturnWestChunk),assets=registry.sharedAssets;
 if(!ch||!assets||!registry.sharedAssetDigests||ch.instances.length!==1||t.authority!=='none'||t.entryAllowed!==false||t.mountAllowed!==false||t.candidateOnly!==true||t.originalDonor!==originalReturnShaftManifestPin.sha256||t.asset.assetId!==ch.instances[0]!.assetId||assets[t.asset.assetId]?.revision!==t.original||t.dependencies.length!==4)throw Error('ambiguous upper return owner');
 for(const lod of assets[t.asset.assetId]!.visual.lods)dependencies.delete(lod.uri);
 assets[t.asset.assetId]=t.asset;registry.sharedAssetDigests[t.asset.assetId]=t.assetDigest;
 for(const p of t.dependencies)if(p.uri.endsWith('.glb'))dependencies.set(p.uri,[p]);
 const cage=appendReturnCage(ch,m,assets);dependencies.set(cage.uri,[cage]);
 ch.assetIds?.push(ch.instances.at(-1)!.assetId);
 return m.geometry;
}
/** Only one visible cage, even if the other domain's phase is staged in the same frame. */
export function createReturnCageDraw(geometry:Manifest['geometry'],report:(error:unknown)=>void=()=>{}){
 let last:Entity|undefined,rig:ReturnType<typeof bindOriginalReturnShaftVisual>|undefined,broken=false;
 return (root:Entity|undefined,s:(ReturnCabinPresentation&{now:number})|undefined)=>{
  try{
   if(root!==last){if(last)last.enabled=false;last=root;rig=undefined;broken=false;if(root){root.enabled=false;rig=bindOriginalReturnShaftVisual(root,geometry);}}
   if(!root||!rig||broken)return false;
   if(!s){root.enabled=false;return false;}
   rig.updateAccepted(s.dock,s.ride,s.now);root.enabled=true;return true;
  }catch(error){if(root)root.enabled=false;rig=undefined;if(!broken){broken=true;report(error);}return false;}
 };
}
