import {replaceOriginalCraterGroundDetail} from './original-crater-ground-detail';
import {replaceOriginalCraterWorkshopStatic} from './original-crater-workshop-split';
import {replaceOriginalUpperTile} from './original-upper-tile';
/** The original west wire room owns this world-space C terrain. The closed
 * review envelope stays unchanged; the server alone authorizes E0 crossing. */
import {loadCraterIntake} from './crater-intake';
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const westSeamUri='/models/world-v4/legacy/original-town-west-seam-r1/manifest.json';
export const westSeamSha='8bab7890653f16ecd660c96e4df0a8eb0834fb018aee8a37da4a2f3826e17203';
type Foot={east:number;north:number;height:number};
type Pin=VerifiedVisualPin&{kind:'V'|'S'};
type Manifest={schemaVersion:1;registry:CompiledRegistry;visual:Pin;collision:Pin};
export const westActivation=(domain:string,p:Foot)=>domain==='west'||domain==='town'&&p.east<=100&&p.north>=140&&p.north<=220;
export function westCrossing(domain:string,from:Foot,to:{east:number;north:number}){
 const de=to.east-from.east;
 if(!(domain==='town'&&de<0||domain==='west'&&de>0))return;
 const t=-from.east/de;if(t<0||t>1)return;
 const north=from.north+(to.north-from.north)*t;
 if(north<140||north>220)return;
 return {point:{east:0,north,height:from.height},target:domain==='town'?'west':'town'};
}
export async function loadOriginalWestCraterWalk(options:Parameters<typeof loadCraterIntake>[0]={}){
 const get=options.fetchBytes??(async(uri:string,signal?:AbortSignal)=>{const r=await fetch(uri,{signal});if(!r.ok)throw Error('west seam HTTP '+r.status);return r.arrayBuffer()});
 const [c,raw]=await Promise.all([loadCraterIntake(options),get(westSeamUri+'?v='+westSeamSha,options.signal)]);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==westSeamSha)throw Error('west seam manifest pin mismatch');
 const m=JSON.parse(new TextDecoder().decode(raw)) as Manifest;
 if(c.registry.chunks.length!==50||c.envelope.domains.join()!=='crater'||m.schemaVersion!==1||m.registry.chunks.length!==1||m.registry.chunks[0]?.chunkId!=='original-town-west-seam')throw Error('west intake identity');
 const chunks=c.registry.chunks.map(ch=>{
  if(ch.domainId!=='crater'||ch.portals?.length||ch.instances.length!==1)throw Error('west source ownership');
  const i=ch.instances[0]!;
  if(i.stateBinding||i.domainId!=='crater'||JSON.stringify(i.transform)!=='{"position":[-120,185,10.7773],"rotation":[0,0,-0.630028,0.776572],"scale":[1,1,1]}')throw Error('west transform mismatch');
  const asset=c.registry.sharedAssets?.[i.assetId];
  if(asset?.visual.basis!=='ENH'||asset.stateBinding||!asset.collision.uri.startsWith('/models/world-v4/legacy/c/crater-r1/'))throw Error('west asset ownership');
  const chunkId='original-west/'+ch.chunkId;
  return {...ch,chunkId,domainId:'west',instances:[{...i,instanceId:'original-west/'+i.instanceId,chunkId,domainId:'west'}]};
 });
 const registry:CompiledRegistry={schemaVersion:1,domainId:'original-west-crater',chunks:[...chunks,...m.registry.chunks],sharedAssets:{...c.registry.sharedAssets,...m.registry.sharedAssets},sharedAssetDigests:{...c.registry.sharedAssetDigests,...m.registry.sharedAssetDigests}};
 const visualDependencies=new Map(c.visualDependencies);visualDependencies.set(m.visual.uri,[m.visual]);
 const returnGeometry=await replaceOriginalUpperTile(registry,visualDependencies,get,options.signal);
 await replaceOriginalCraterWorkshopStatic(registry,visualDependencies,get,options.signal);
 await replaceOriginalCraterGroundDetail(registry,visualDependencies,get,options.signal);
 return {registry,visualDependencies,returnGeometry};
}

/** The original outdoor seam is continuous at E=0. Its three actual crater
 * edge GLBs are clipped there at all LODs (not their conservative bounds).
 * Keep only a small, explicit adjoining scenic set in normal residency
 * near the crossing. This does not prepare/accept a realm transition. */
export function originalWestScenicNeighbors(domain:string,foot:Foot):{domainId:string;chunkId:string;foot:Foot}[]{
 if(!Number.isFinite(foot.east)||!Number.isFinite(foot.north)||foot.north<124||foot.north>236)return [];
 if(domain==='town'&&foot.east>=0&&foot.east<=64)return [-1,0,1].map(i=>({domainId:'west',chunkId:'original-west/q1-crater/'+i+':1',foot}));
 if(domain==='west'&&foot.east<=0&&foot.east>=-64)return [
  'original-town-west-seam','town-core-town-fill-rime-grove','town-core-town-fill-reed-marsh',
  'town-street','town-street-props','town-street-mascot-sheep-pen-266','town-street-cabins-204',
  'town-core-tavern-captured','town-skyline',
 ].map(chunkId=>({domainId:'town',chunkId,foot}));
 return [];
}
