/** Content-pinned candidate intake. This never grants entry or changes the host.
 * The caller must explicitly pin an approved envelope, and retain server authority. */
import type { CompiledRegistry, CompiledChunk } from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type { PartitionManifest } from './world-partition';
import type { HlodManifest } from '../rendering/static-hlod';
import {validateLightmapSpec,type LightmapGroup} from '../rendering/static-lightmap';
import {validateDynamicBlocker,type DynamicBlockerSpec} from './dynamic-blocker';

export interface CandidateEnvelope {
  schemaVersion: 1;
  selectionId: string;
  candidateOnly: true;
  authority: 'none';
  scope: 'isolated-preparation' | 'indexed-review-only';
  entryAllowed: false;
  openApertures: false;
  registryUri: string;
  registrySha256: string;
  registryBytes: number;
  chunkIds: string[];
  domains: string[];
  counts: { chunks: number; instances: number; assets: number; resources: number };
  resources: { uri: string; kind: 'S' | 'V'; sha256: string; bytes: number }[];
}
const hex = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const safe = (s: unknown): s is string => typeof s === 'string' && /^\/models\/[a-zA-Z0-9_./-]+$/.test(s) && !s.split('/').some(v => v === '..' || v === '.');
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
async function fetchBytes(uri: string, signal?: AbortSignal) {
  const response = await fetch(uri, { signal });
  if (!response.ok) throw new Error(`candidate fetch HTTP ${response.status}: ${uri}`);
  return response.arrayBuffer();
}
async function verified(uri: string, hash: string, bytes: number | undefined, get: typeof fetchBytes, signal?: AbortSignal) {
  if (!safe(uri) || !hex(hash)) throw new Error('invalid candidate identity');
  signal?.throwIfAborted();
  const raw = await get(`${uri}?v=${hash}`, signal);
  signal?.throwIfAborted();
  if (bytes !== undefined && raw.byteLength !== bytes) throw new Error('candidate length mismatch');
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), b => b.toString(16).padStart(2,'0')).join('');
  if (digest !== hash) throw new Error('candidate hash mismatch');
  signal?.throwIfAborted();
  return JSON.parse(new TextDecoder().decode(raw));
}
export async function loadCandidateRegistry(pin: { envelopeUri: string; envelopeSha256: string; selectionId: string },
  options: { signal?: AbortSignal; fetchBytes?: typeof fetchBytes } = {}): Promise<{ envelope: CandidateEnvelope; registry: CompiledRegistry }> {
  const get = options.fetchBytes ?? fetchBytes;
  const e = await verified(pin.envelopeUri,pin.envelopeSha256,undefined,get,options.signal) as CandidateEnvelope;
  if (e.schemaVersion !== 1 || e.selectionId !== pin.selectionId || e.candidateOnly !== true || e.authority !== 'none'
      || e.entryAllowed !== false || e.openApertures !== false || !['isolated-preparation','indexed-review-only'].includes(e.scope)
      || !positive(e.registryBytes)) throw new Error('candidate scope not admitted');
  const r = await verified(e.registryUri,e.registrySha256,e.registryBytes,get,options.signal) as CompiledRegistry;
  validateCompiledSelection(e,r);
  return {envelope:e,registry:r};
}
function validateCompiledSelection(e:Pick<CandidateEnvelope,'counts'|'chunkIds'|'domains'|'resources'>,r:CompiledRegistry){
  if (r.schemaVersion !== 1 || !r.sharedAssets || !r.sharedAssetDigests || r.chunks.length !== e.counts.chunks
      || Object.keys(r.sharedAssets).length !== e.counts.assets || r.chunks.reduce((n,c)=>n+c.instances.length,0) !== e.counts.instances
      || JSON.stringify(r.chunks.map(c=>c.chunkId)) !== JSON.stringify(e.chunkIds)
      || new Set(e.chunkIds).size !== e.chunkIds.length
      || JSON.stringify([...new Set(r.chunks.map(c=>c.domainId))].sort()) !== JSON.stringify([...e.domains].sort())) throw new Error('candidate selection mismatch');
  const resources = new Map(e.resources.map(v=>[v.uri,v]));
  if (resources.size !== e.counts.resources || resources.size !== e.resources.length
      || e.resources.some(v=>!safe(v.uri)||!hex(v.sha256)||!positive(v.bytes)||!['V','S'].includes(v.kind))) throw new Error('candidate resource closure invalid');
  const check = (uri:string, kind:'S'|'V', hash?:string, bytes?:number) => {
    const v = resources.get(uri);
    if (!v || v.kind!==kind || v.sha256!==hash || v.bytes!==bytes) throw new Error(`unlisted candidate resource: ${uri}`);
  };
  for (const [id,a] of Object.entries(r.sharedAssets)) {
    if (a.assetId!==id || !hex(r.sharedAssetDigests[id])) throw new Error('candidate asset identity mismatch');
    check(a.collision.uri,'S',a.collision.sha256,a.collision.byteLength);
    for (const lod of a.visual.lods) check(lod.uri,'V',lod.sha256,lod.byteLength);
  }
}
/** Separately pinned geometry-only alternative for a single reviewed owner.
 * Normal candidate intake MUST continue rejecting these envelopes. This API
 * prepares detached V/S, never opens a legacy source, authorizes entry or
 * permits an in-place old/new owner swap. */
export interface ApertureReviewEnvelope extends Omit<CandidateEnvelope,'scope'|'openApertures'> {
 scope:'isolated-aperture-review';
 openApertures:true;
 group:'mine'|'river'|'city'|'palace';
 ownerChunk:string;
 domainId:string;
 baseSelectionId:string;
 baseRegistrySha256:string;
 sourceFreezeSha256:string;
 frozenOwnerOldHash:string;
 frozenOwnerNewHash:string;
 frozenResourceDigest:string;
 oldOwner:CompiledChunk;
 oldSourceUnchanged:true;
 requiresAtomicOldVAndSReplacement:true;
 defaultClosed:true;
 sourceSelectors:unknown[];
 sourceReplacement:unknown[];
 sourceRevisionSha256:string;
 selectionSha256:string;
 sources:{path:string;sha256:string}[];
 visualDependencies:[string,string[]][];
 links:{a:string;b:string;point:number[];width:number;height:number;enabled:false;authority:'unbound';oldSafeFoot?:number[];requiresExactSourceSelectors?:true}[];
 worldRoute:number[][];
}
const finiteFoot=(p:unknown):p is number[]=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export async function loadCandidateApertureReview(
 pin:{envelopeUri:string;envelopeSha256:string;selectionId:string},
 base:{envelope:CandidateEnvelope;registry:CompiledRegistry},
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}
):Promise<{envelope:ApertureReviewEnvelope;registry:CompiledRegistry;visualDependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>}>{
 const get=options.fetchBytes??fetchBytes;
 const e=await verified(pin.envelopeUri,pin.envelopeSha256,undefined,get,options.signal) as ApertureReviewEnvelope;
 const old=base.registry.chunks.find(c=>c.chunkId===e.ownerChunk);
 const expectedDomain={mine:'underground/mine',river:'underground/mine-2',city:'underground/warrior-city',palace:'underground/palace'}[e.group];
 if(e.schemaVersion!==1||e.selectionId!==pin.selectionId||e.selectionId!=='c-aperture-'+e.group+'-review'||!expectedDomain||expectedDomain!==e.domainId
  ||e.candidateOnly!==true||e.authority!=='none'||e.entryAllowed!==false||e.scope!=='isolated-aperture-review'||e.openApertures!==true
  ||e.defaultClosed!==true||e.oldSourceUnchanged!==true||e.requiresAtomicOldVAndSReplacement!==true
  ||base.envelope.selectionId!=='c-full-closed-r2'||base.envelope.openApertures!==false||e.baseSelectionId!==base.envelope.selectionId||e.baseRegistrySha256!==base.envelope.registrySha256
  ||!old||old.domainId!==e.domainId||JSON.stringify(old)!==JSON.stringify(e.oldOwner)
  ||e.counts.chunks!==1||e.chunkIds.length!==1||e.chunkIds[0]!==e.ownerChunk||e.domains.length!==1||e.domains[0]!==e.domainId||!positive(e.registryBytes)
  ||![e.sourceFreezeSha256,e.frozenOwnerOldHash,e.frozenOwnerNewHash,e.frozenResourceDigest,e.sourceRevisionSha256,e.selectionSha256].every(hex)
  ||e.frozenOwnerOldHash===e.frozenOwnerNewHash||!Array.isArray(e.sourceSelectors)||!e.sourceSelectors.length||!Array.isArray(e.sourceReplacement)||!e.sourceReplacement.length
  ||!Array.isArray(e.sources)||!e.sources.length||e.sources.some(s=>!s.path||!hex(s.sha256))
  ||!Array.isArray(e.links)||e.links.length!==2||e.links.some(l=>!finiteFoot(l.point)||![l.width,l.height].every(n=>Number.isFinite(n)&&n>0)||l.enabled!==false||l.authority!=='unbound')
  ||!e.links[1].requiresExactSourceSelectors||!finiteFoot(e.links[1].oldSafeFoot)||!Array.isArray(e.worldRoute)||e.worldRoute.length<3||!e.worldRoute.every(finiteFoot))
  throw Error('aperture review scope/base mismatch');
 const registry=await verified(e.registryUri,e.registrySha256,e.registryBytes,get,options.signal) as CompiledRegistry;
 validateCompiledSelection(e,registry);
 const chunk=registry.chunks[0],instanceIds=new Set(chunk.instances.map(i=>i.instanceId)),assetIds=new Set(chunk.assetIds);
 if(instanceIds.size!==chunk.instances.length||assetIds.size!==Object.keys(registry.sharedAssets!).length
  ||chunk.instances.some(i=>i.chunkId!==e.ownerChunk||i.domainId!==e.domainId||!assetIds.has(i.assetId)||!registry.sharedAssets![i.assetId]))
   throw Error('aperture owner identity mismatch');
 const pins=new Map(e.resources.map(p=>[p.uri,p])),glbs=new Set(Object.values(registry.sharedAssets!).flatMap(a=>a.visual.lods.map(l=>l.uri)));
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>(),used=new Set<string>();
 for(const [uri,uris] of e.visualDependencies){
  if(!glbs.has(uri)||visualDependencies.has(uri)||new Set(uris).size!==uris.length||!uris.includes(uri))throw Error('aperture dependency mismatch');
  const deps=uris.map(u=>{const p=pins.get(u);if(!p||p.kind!=='V'||u!==uri&&!u.endsWith('.png'))throw Error('aperture dependency pin missing');used.add(u);return Object.freeze({...p})});
  visualDependencies.set(uri,Object.freeze(deps));
 }
 if(visualDependencies.size!==glbs.size||used.size!==e.resources.filter(p=>p.kind==='V').length)throw Error('aperture dependency closure incomplete');
 return {envelope:e,registry,visualDependencies};
}
/** Independently pinned compact GLB -> PNG closure for encoded budget
 * admission. Sorted URI order is bytewise, not locale dependent. No old
 * registry/envelope bytes are changed. The actual decoder rechecks the closure. */
export async function loadCandidateVisualDependencies(pin:{uri:string;sha256:string},envelope:CandidateEnvelope,
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}):Promise<ReadonlyMap<string,readonly VerifiedVisualPin[]>>{
 const m=await verified(pin.uri,pin.sha256,undefined,options.fetchBytes??fetchBytes,options.signal) as {
  schemaVersion:number;authority:string;selectionId:string;registrySha256:string;glbCount:number;pngCount:number;masks:string[]
 };
 const cmp=(a:VerifiedVisualPin,b:VerifiedVisualPin)=>a.uri<b.uri?-1:a.uri>b.uri?1:0;
 const glbs=envelope.resources.filter(p=>p.kind==='V'&&p.uri.endsWith('.glb')).sort(cmp);
 const pngs=envelope.resources.filter(p=>p.kind==='V'&&p.uri.endsWith('.png')).sort(cmp);
 if(m.schemaVersion!==1||m.authority!=='none'||m.selectionId!==envelope.selectionId||m.registrySha256!==envelope.registrySha256
  ||m.glbCount!==glbs.length||m.pngCount!==pngs.length||!Array.isArray(m.masks)||m.masks.length!==glbs.length
  ||envelope.resources.filter(p=>p.kind==='V').length!==glbs.length+pngs.length)throw Error('visual dependency selection mismatch');
 const result=new Map<string,readonly VerifiedVisualPin[]>(),used=new Set<string>();
 for(let i=0;i<glbs.length;i++){
  const mask=m.masks[i];
  if(typeof mask!=='string'||! /^(0|[1-9a-f][0-9a-f]*)$/.test(mask)||mask.length>Math.max(1,Math.ceil(pngs.length/4)))throw Error('invalid visual dependency mask');
  const bits=BigInt('0x'+mask);
  if(bits>>BigInt(pngs.length))throw Error('visual dependency mask overflow');
  const deps=pngs.filter((p,j)=>{const hit=!!(bits&(1n<<BigInt(j)));if(hit)used.add(p.uri);return hit});
  result.set(glbs[i].uri,Object.freeze([glbs[i],...deps].map(p=>Object.freeze({...p}))));
 }
 if(used.size!==pngs.length)throw Error('unused visual dependency pin');
 return result;
}
/** A separate pin preserves the accepted envelope/registry bytes. */
export async function loadCandidatePartition(pin:{uri:string;sha256:string},envelope:CandidateEnvelope,
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}):Promise<PartitionManifest>{
 const m=await verified(pin.uri,pin.sha256,undefined,options.fetchBytes??fetchBytes,options.signal) as PartitionManifest;
 if(m.schemaVersion!==1||m.authority!=='none'||m.selectionId!==envelope.selectionId||m.registrySha256!==envelope.registrySha256)
   throw Error('partition selection mismatch');
 return m;
}
/** Separate opt-in exact static parent manifest. No accepted registry rewrite. */
export async function loadCandidateHlod(pin:{uri:string;sha256:string},envelope:CandidateEnvelope,
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}):Promise<HlodManifest>{
 const m=await verified(pin.uri,pin.sha256,undefined,options.fetchBytes??fetchBytes,options.signal) as HlodManifest;
 if(m.schemaVersion!==1||m.candidateOnly!==true||m.authority!=='none'||m.selectionId!==envelope.selectionId||m.registrySha256!==envelope.registrySha256||!Array.isArray(m.groups))
   throw Error('HLOD selection mismatch');
 return m;
}
/** Lighting is separately pinned and only consumed under an explicit
 * static-lighting policy; the original registry remains the fallback. */
export async function loadCandidateLightmap(pin:{uri:string;sha256:string},envelope:CandidateEnvelope,
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}):Promise<LightmapGroup[]>{
 const m=await loadCandidateHlod(pin,envelope,options);
 return m.groups.map(g=>{
  if(!('lightmap' in g)||!g.lightmap||typeof g.lightmap!=='object')throw Error('missing lightmap sidecar');
  const group=g as LightmapGroup;
  validateLightmapSpec(group.lightmap);
  if(group.members.length!==1||group.dependencyHash!==group.lightmap.sourceReceiptSha256||!envelope.chunkIds.includes(group.chunkId))throw Error('lightmap candidate mismatch');
  return group;
 });
}
/** Source-pinned endpoint candidates only. Authority remains the host. */
export async function loadCandidateDynamicBlockers(pin:{uri:string;sha256:string},envelope:CandidateEnvelope,
 options:{signal?:AbortSignal;fetchBytes?:typeof fetchBytes}={}):Promise<DynamicBlockerSpec[]>{
 const m=await verified(pin.uri,pin.sha256,undefined,options.fetchBytes??fetchBytes,options.signal) as {schemaVersion:number;candidateOnly:boolean;authority:string;selectionId:string;registrySha256:string;rows:DynamicBlockerSpec[]};
 if(m.schemaVersion!==1||m.candidateOnly!==true||m.authority!=='none'||m.selectionId!==envelope.selectionId||m.registrySha256!==envelope.registrySha256||!Array.isArray(m.rows))throw Error('dynamic blocker selection mismatch');
 const seen=new Set<string>();
 for(const r of m.rows){
  validateDynamicBlocker(r);
  if(seen.has(r.instanceId)||!envelope.chunkIds.includes(r.chunkId)||!envelope.domains.includes(r.domainId))throw Error('dynamic blocker owner mismatch');
  seen.add(r.instanceId);
 }
 return m.rows;
}
