/** One fixed source selection; never activates a front/rear gate.
 * A host may choose either R1 or this R2, never mount both owner grids. */
import {LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as pin,prepareLegacyFrontRidgeConnectorSupport} from '../physics/legacy-front-ridge';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {Bounds,Transform} from '../../../shared/world-v4/schema';
type Tile={id:string;domainId:'mountain';scope:{west:number;east:number;south:number;north:number};bounds:Bounds;transform:Transform;lods:(VerifiedVisualPin&{level:number;vertices:number;triangles:number})[]};
type Manifest={schemaVersion:1;selectionId:string;baseSelectionId:string;baseReviewSha256:string;mutuallyExclusive:true;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';sourceRearConnected:true;productionRearConnected:false;support:VerifiedVisualPin;texture:VerifiedVisualPin;textureAliases:VerifiedVisualPin[];tiles:Tile[];reusedLodReferences:number;changedTiles:string[]};
async function fetchBytes(uri:string,signal?:AbortSignal){const r=await fetch(uri,{signal});if(!r.ok)throw Error('connector resource HTTP '+r.status);return r.arrayBuffer()}
const hex=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const hash=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
export async function loadOriginalFrontRidgeConnector(options:{fetchBytes?:typeof fetchBytes;signal?:AbortSignal}={}){
 const get=options.fetchBytes??fetchBytes;
 options.signal?.throwIfAborted();
 const raw=await get(pin.reviewUri+'?v='+pin.reviewSha256,options.signal);
 if(await hash(raw)!==pin.reviewSha256)throw Error('connector review hash mismatch');
 const m=JSON.parse(new TextDecoder().decode(raw)) as Manifest;
 if(m.schemaVersion!==1||m.selectionId!=='original-front-ridge-connector-r2'||m.baseSelectionId!=='original-front-ridge-r1'||m.baseReviewSha256!=='b30affeb0f77c2a4b52e3c5d221cc30153525812e401d3f44ea68d8af48fb3ce'||!m.mutuallyExclusive||!m.candidateOnly||m.mountAllowed!==false||m.entryAllowed!==false||m.authority!=='none'||m.sourceRearConnected!==true||m.productionRearConnected!==false||m.support.uri!==pin.supportUri||m.support.sha256!==pin.supportSha256||m.support.bytes!==pin.supportBytes||m.tiles.length!==78||new Set(m.tiles.map(t=>t.id)).size!==78||m.reusedLodReferences!==183||m.changedTiles.length!==17||m.textureAliases.length!==2)throw Error('connector selection mismatch');
 const deps=new Map<string,readonly VerifiedVisualPin[]>();
 const roots=['/models/world-v4/legacy/original-front-ridge-r1/','/models/world-v4/legacy/original-front-ridge-connector-r2/'];
 for(const t of m.tiles){
  if(t.domainId!=='mountain'||t.lods.length!==3||t.lods.some((l,i)=>l.level!==i)||!t.id.startsWith('d-r30-ridge-'))throw Error('connector tile mismatch');
  for(const l of t.lods){
   const root=roots.find(r=>l.uri.startsWith(r));
   if(!root||!l.uri.endsWith('.glb')||!hex(l.sha256)||!Number.isSafeInteger(l.bytes)||l.bytes<=0)throw Error('connector visual identity mismatch');
   const tex=m.textureAliases.find(t=>t.uri===root+'grain.png');
   if(!tex||tex.sha256!=='df256785b02f0eb856c5c19b4cbcfedca81b4554ab0be10811fc95bb2e550ea8'||tex.bytes!==2912)throw Error('connector texture mismatch');
   const pair=Object.freeze([Object.freeze({uri:l.uri,sha256:l.sha256,bytes:l.bytes}),Object.freeze({...tex})]);
   const old=deps.get(l.uri);if(old&&JSON.stringify(old)!==JSON.stringify(pair))throw Error('connector duplicate visual identity conflict');
   deps.set(l.uri,pair);
  }
 }
 if(deps.size!==208)throw Error('connector V closure mismatch');
 const supportBytes=await get(pin.supportUri+'?v='+pin.supportSha256,options.signal);
 options.signal?.throwIfAborted();
 const support=await prepareLegacyFrontRidgeConnectorSupport(supportBytes,pin.reviewSha256);
 options.signal?.throwIfAborted();
 return {manifest:m,support,visualDependencies:deps,entryAllowed:false as const,authority:'none' as const};
}
