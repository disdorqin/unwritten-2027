/** Explicit pre-index closed/open selection for the single candidate loader.
 * Historical closed and aperture envelopes remain byte immutable. This
 * composition is a reviewed resource closure, NOT a production entry grant
 * or an in-place mutation of a currently mounted chunk. */
import {loadCandidateRegistry,loadCandidateApertureReview,loadCandidateVisualDependencies,type CandidateEnvelope} from './candidate-registry';
import type {CompiledRegistry,DomainLoader,PreparedWorkset} from './domain-loader';
import {Entity,type Application} from 'playcanvas';
import type {ContainerRegistry,LoadKey,LoadedContainer} from '../assets/registry';
import type {SupportIndex} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {originalMineAperturePin,verifyOriginalMineApertureOwner,createOriginalMineApertureOwner} from '../physics/original-mine-aperture-owner';
import {originalDeepAperturePins,verifyOriginalDeepApertureOwner,createOriginalDeepApertureOwner,type DeepApertureGroup} from '../physics/original-deep-aperture-owner';
export type UndergroundApertureGroup='mine'|DeepApertureGroup;
const root='/models/world-v4/underground/runtime/';
const groups=['mine','river','city','palace'] as const;
const apertureHashes={
 mine:'edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4',
 river:'fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca',
 city:'ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253',
 palace:'02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332'
};
type FetchBytes=(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
async function getBytes(uri:string,signal?:AbortSignal){const r=await fetch(uri,{signal});if(!r.ok)throw Error('joined selection HTTP '+r.status);return r.arrayBuffer()}
type Resource=CandidateEnvelope['resources'][number];
// Only a source returned by verified selection intake carries an owner revision.
const reviewedOwners=new WeakMap<object,{chunk:CompiledRegistry['chunks'][number];assets:NonNullable<CompiledRegistry['chunks'][number]['assets']>}>();
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const pinIdentity=(p:VerifiedVisualPin)=>JSON.stringify([p.uri,p.sha256,p.bytes,p.kind??null]);
const samePins=(a:readonly VerifiedVisualPin[],b:readonly VerifiedVisualPin[])=>same(a.map(pinIdentity).sort(),b.map(pinIdentity).sort());
export async function loadJoinedUndergroundSelection(open:readonly UndergroundApertureGroup[],options:{signal?:AbortSignal;fetchBytes?:FetchBytes}={}){
 if(new Set(open).size!==open.length||open.some(g=>!groups.includes(g)))throw Error('invalid joined aperture selection');
 const selection=Object.freeze(groups.filter(g=>open.includes(g))),signal=options.signal,get=options.fetchBytes??getBytes;
 const base=await loadCandidateRegistry({envelopeUri:root+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'},options);
 const visual=new Map(await loadCandidateVisualDependencies({uri:root+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},base.envelope,options));
 const chunks=new Map(base.registry.chunks.map(c=>[c.chunkId,c])),assets=new Map(Object.entries(base.registry.sharedAssets!)),digests=new Map(Object.entries(base.registry.sharedAssetDigests!));
 const resourcePool=new Map(base.envelope.resources.map(p=>[p.uri,p]));
 const oldSources=[];
 for(const group of selection){
  signal?.throwIfAborted();
  const id='c-aperture-'+group+'-review',hash=apertureHashes[group];
  const alt=await loadCandidateApertureReview({selectionId:id,envelopeUri:root+id+'.envelope.json',envelopeSha256:hash},base,options);
  const p=group==='mine'?originalMineAperturePin:originalDeepAperturePins[group];
  const bytes=await get(p.uri+'?v='+p.sha256,signal);
  const source=group==='mine'?await verifyOriginalMineApertureOwner(bytes):await verifyOriginalDeepApertureOwner(group,bytes);
  if(source.ownerChunk!==alt.envelope.ownerChunk||source.domainId!==alt.envelope.domainId||source.apertureEnvelopeSha256!==hash||!same(source.oldSafeFoot,alt.envelope.links[1].oldSafeFoot)||!same(source.boundary,alt.envelope.links[1].point))throw Error('joined old source binding mismatch '+group);
  const scoped=group==='mine'?createOriginalMineApertureOwner(source as Awaited<ReturnType<typeof verifyOriginalMineApertureOwner>>,'joined:'+group,'open-review'):createOriginalDeepApertureOwner(source as Awaited<ReturnType<typeof verifyOriginalDeepApertureOwner>>,'joined:'+group,'open-review');
  const companion=Object.freeze({group,ownerChunk:source.ownerChunk,domainId:source.domainId,supportPin:Object.freeze({...p}),visual:Object.freeze({...scoped.visual}),closedVisual:source.oldV,oldSafeFoot:source.oldSafeFoot,boundary:source.boundary,worldRoute:alt.envelope.worldRoute,links:alt.envelope.links,lease:scoped.lease});
  const owner=alt.registry.chunks[0];
  reviewedOwners.set(companion,structuredClone({chunk:owner,assets:owner.assetIds?owner.assetIds.map(id=>alt.registry.sharedAssets![id]):owner.assets??[]}));
  oldSources.push(companion);
  chunks.set(alt.envelope.ownerChunk,alt.registry.chunks[0]);
  for(const [assetId,a] of Object.entries(alt.registry.sharedAssets!)){
   if(assets.has(assetId)&&!same(assets.get(assetId),a))throw Error('joined asset conflict '+assetId);
   const digest=alt.registry.sharedAssetDigests![assetId];if(digests.has(assetId)&&digests.get(assetId)!==digest)throw Error('joined digest conflict '+assetId);
   assets.set(assetId,a);digests.set(assetId,digest);
  }
  for(const p of alt.envelope.resources){const prior=resourcePool.get(p.uri);if(prior&&!same(prior,p))throw Error('joined resource conflict '+p.uri);resourcePool.set(p.uri,p)}
  for(const [uri,pins] of alt.visualDependencies){const prior=visual.get(uri);if(prior&&!samePins(prior,pins))throw Error('joined visual dependency conflict '+uri);visual.set(uri,pins)}
 }
 signal?.throwIfAborted();
 const ids=new Set([...chunks.values()].flatMap(c=>c.assetIds??[]));
 const sharedAssets=Object.fromEntries([...ids].sort().map(id=>{const a=assets.get(id);if(!a)throw Error('joined missing asset '+id);return [id,a]}));
 const registry:CompiledRegistry={...base.registry,chunks:[...chunks.values()],sharedAssets,sharedAssetDigests:Object.fromEntries([...ids].sort().map(id=>[id,digests.get(id)!]))};
 const dependencies=new Map<string,readonly VerifiedVisualPin[]>(),resources=new Map<string,Resource>();
 const add=(uri:string)=>{const p=resourcePool.get(uri);if(!p)throw Error('joined missing resource '+uri);resources.set(uri,p)};
 for(const a of Object.values(sharedAssets)){
  add(a.collision.uri);
  for(const l of a.visual.lods){const pins=visual.get(l.uri);if(!pins)throw Error('joined missing visual dependencies '+l.uri);dependencies.set(l.uri,pins);for(const p of pins)add(p.uri)}
 }
 const counts={chunks:registry.chunks.length,instances:registry.chunks.reduce((n,c)=>n+c.instances.length,0),assets:ids.size,resources:resources.size};
 if(counts.chunks!==94||selection.length===0&&(counts.instances!==3533||counts.assets!==796||counts.resources!==1727)||selection.length===4&&(counts.instances!==3584||counts.assets!==848||counts.resources!==1835))throw Error('joined selection closure mismatch '+JSON.stringify(counts));
 return {candidateOnly:true as const,entryAllowed:false as const,authority:'none' as const,selection,baseEnvelope:base.envelope,registry,visualDependencies:dependencies,resources:[...resources.values()].sort((a,b)=>a.uri<b.uri?-1:a.uri>b.uri?1:0),oldSources,counts};
}
type Source=Awaited<ReturnType<typeof loadJoinedUndergroundSelection>>['oldSources'][number];
/** Prepare original source companions without publishing V or S. Caller
 * must already have selected exactly one candidate owner before indexing.
 * Explicit isolated activation requires the matching prepared owner workset;
 * there is deliberately no production cutover or permission API here. */
export async function prepareJoinedApertureSource(o:{source:Source;app:Application;loader:DomainLoader;containers:ContainerRegistry;support:SupportIndex;signal:AbortSignal}){
 const {source,signal:external}=o,p=source.visual;
 external.throwIfAborted();
 const reviewed=reviewedOwners.get(source);
 if(!reviewed)throw Error('scoped companion source not verified');
 o.loader.assertScopedCompanionOwner(reviewed.chunk,reviewed.assets,o);
 const controller=new AbortController(),signal=controller.signal;
 const generation=o.containers.currentGeneration;
 const key:LoadKey={assetId:'review:joined-original:'+source.group,revision:p.sha256,uri:p.uri,byteLength:p.bytes,contentHash:p.sha256,verifiedPins:[p]};
 const reservation=o.loader.reserveScopedCompanion(source.ownerChunk,key,source.supportPin);
 let entry:LoadedContainer|undefined,entity:Entity|undefined,acquired=false,released=false,releaseS:(()=>void)|undefined,untrack:(()=>void)|undefined,unbind:(()=>void)|undefined;
 const release=()=>{if(released)return;released=true;external.removeEventListener('abort',release);controller.abort();unbind?.();untrack?.();releaseS?.();if(entry&&entity)o.containers.disposeInstance(entry,entity);if(acquired)o.containers.release(key);if(entry)o.containers.unload(key);reservation.release()};
 try{
  untrack=o.loader.trackScopedCompanion(source.ownerChunk,release);
  external.addEventListener('abort',release,{once:true});external.throwIfAborted();
  entry=await o.containers.load(key,{signal,generation});
  if(released||signal.aborted){o.containers.unload(key);throw Error('scoped companion cancelled')}
  if(!o.containers.acquire(key))throw Error('scoped companion V lease unavailable');acquired=true;
  entity=entry.instantiate('joined-original-'+source.group);entity.enabled=false;
  signal.throwIfAborted();
  const activateIsolatedReview=(workset:PreparedWorkset)=>{
   if(released||releaseS||entity!.parent||generation!==o.containers.currentGeneration)throw Error('scoped companion owner not ready');
   signal.throwIfAborted();
   unbind=o.loader.bindScopedCompanionWorkset(source.ownerChunk,workset,release);
   try{releaseS=source.lease(o.support);o.app.root.addChild(entity!);entity!.enabled=true}
   catch(e){release();throw e}
  };
  return {entity,activateIsolatedReview,release,authority:'none' as const};
 }catch(e){release();throw e}
}
