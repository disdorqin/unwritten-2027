/** Content-pinned candidate intake. This never grants entry or changes the host.
 * The caller must explicitly pin an approved envelope, and retain server authority. */
import type { CompiledRegistry } from './domain-loader';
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
  return {envelope:e,registry:r};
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
