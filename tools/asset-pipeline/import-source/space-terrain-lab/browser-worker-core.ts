/** Browser-worker protocol. No Node imports, old host, second engine or renderer.
 * Each stream has an immutable latest generation. CPU work cannot be interrupted;
 * stale completions are suppressed here AND must be rejected by the host. */
import {initCosmosBytes,WASM_SHA,type Planet,type Region} from './cosmos-core.ts';
import {createCanonicalTerrainLab} from './canonical.ts';
import {createSiteComposition,type SiteInput,type FrozenSiteMesh} from './site-composition.ts';
import type {Patch} from './patch.ts';
import {digestAsync,concatBytes} from './byte-hash.ts';
import {assertNewSphereScope} from './sphere-scope.ts';
type Base={domainId:string;stream:string;generation:number;requestId:string};
export type WorkerRequest=({op:'init';requestId:string;wasm:Uint8Array})|(Base&(
 {op:'patch';planetId:Planet['id'];region:Region;res?:number}|
 {op:'site';planetId:Planet['id'];input:SiteInput;expectedMeshHash:string;expectedSourceDigest:string;canonicalMesh?:FrozenSiteMesh}|
 {op:'sample-site';siteId:string;selectionKey:string;direction:[number,number,number];readyState:Parameters<Awaited<ReturnType<typeof createSiteComposition>>['readySelection']>[0];maxSlopeDegrees?:number}|
 {op:'cancel'}|{op:'release'}));
type Comp=Awaited<ReturnType<typeof createSiteComposition>>;
type Api=ReturnType<typeof createCanonicalTerrainLab>;
type Send=(message:any,transfer?:ArrayBuffer[])=>void;
const maxContexts=3,maxSites=2,validHash=(s:string)=>/^[0-9a-f]{64}$/.test(s);
export function createBrowserTerrainWorker(send:Send){
 let ready=false,tail=Promise.resolve(),closed=false;
 const patchHashes=new WeakMap<Patch,Promise<string>>();const patchHash=(p:Patch)=>{let h=patchHashes.get(p);if(!h){h=digestAsync(concatBytes([p.heights,p.positions,p.indices,p.normals]));patchHashes.set(p,h);}return h;};
 const retiredDomains=new Set<string>();
 const domains=new Map<string,{api:Api;planetId:Planet['id'];sites:Map<string,{comp:Comp;generation:number}>}>(),latest=new Map<string,{generation:number;cancelled:boolean}>();
 const streamKey=(q:Base)=>q.domainId+'|'+q.stream,reply=(q:any,x:any,transfer?:ArrayBuffer[])=>send({requestId:q.requestId,domainId:q.domainId,stream:q.stream,generation:q.generation,...x},transfer);
 const isCurrent=(q:Base)=>{const x=latest.get(streamKey(q));return !closed&&!retiredDomains.has(q.domainId)&&x?.generation===q.generation&&!x.cancelled;};
 function context(q:Base&{planetId:Planet['id']}){
  let d=domains.get(q.domainId);if(d&&d.planetId!==q.planetId)throw Error('immutable body mismatch');
  if(!d){if(domains.size>=maxContexts)throw Error('context budget; release first');d={api:createCanonicalTerrainLab(q.domainId,q.planetId),planetId:q.planetId,sites:new Map()};domains.set(q.domainId,d);}return d;
 }
 function release(domainId:string){const d=domains.get(domainId);if(d){for(const s of d.sites.values())s.comp.dispose();d.api.dispose();domains.delete(domainId);}for(const k of latest.keys())if(k.startsWith(domainId+'|'))latest.delete(k);}
 function receive(q:WorkerRequest){
  try{
   if(closed||!q||typeof q.requestId!=='string'||!q.requestId)throw Error('invalid request');
   if(q.op==='init'){tail=tail.then(async()=>{try{await initCosmosBytes(q.wasm);ready=true;reply(q,{ok:true,wasmSha256:WASM_SHA,engine:'cosmos'});}catch(e){reply(q,{ok:false,error:String(e)});}});return;}
   assertNewSphereScope(q.domainId);if(retiredDomains.has(q.domainId))throw Error('released domain; use new generation-scoped domainId');if(q.domainId.includes('|')||!q.stream||q.stream.includes('|')||!Number.isSafeInteger(q.generation)||q.generation<0)throw Error('invalid generation/stream');
   const key=streamKey(q),prior=latest.get(key);
   if(prior&&q.generation<=prior.generation){reply(q,{ok:false,cancelled:true});return;}
   if(latest.size>=512&&!prior)throw Error('stream budget; release domain');
   latest.set(key,{generation:q.generation,cancelled:q.op==='cancel'});
   if(q.op==='cancel'){reply(q,{ok:false,cancelled:true});return;}
   if(q.op==='release'){if(retiredDomains.size>=512)throw Error('retired domain budget; recreate worker');retiredDomains.add(q.domainId);tail=tail.then(()=>{const before=domains.get(q.domainId)?.api.cacheStats();release(q.domainId);reply(q,{ok:true,released:true,cacheBefore:before,contexts:domains.size,ownedCacheBytes:[...domains.values()].reduce((n,d)=>n+d.api.cacheStats().bytes,0)});});return;}
   tail=tail.then(async()=>{try{
    if(!isCurrent(q)){reply(q,{ok:false,cancelled:true});return;}
    if(!ready)throw Error('verified WASM required');
    if(q.op==='patch'){
     const d=context(q),before=d.api.cacheStats(),t0=performance.now(),p=d.api.patch(q.region,q.res??65),t1=performance.now(),h=await patchHash(p),t2=performance.now(),{data,transfer}=d.api.workerData(p,q.generation),t3=performance.now(),after=d.api.cacheStats();
     if(!isCurrent(q)){reply(q,{ok:false,cancelled:true});return;}
     reply(q,{ok:true,kind:'patch',meshHash:h,patch:data,metrics:{cacheHit:after.hits>before.hits,cache:after,generationMs:t1-t0,hashMs:t2-t1,copyMs:t3-t2,transferBytes:transfer.reduce((n,b)=>n+b.byteLength,0),workerElapsedMs:t3-t0},mountAllowed:false,authority:'none'},transfer as ArrayBuffer[]);return;
    }
    if(q.op==='site'){const d=context(q);if(q.input.planetId!==q.planetId||q.input.sourceDigest!==q.expectedSourceDigest||!validHash(q.expectedMeshHash)||!validHash(q.expectedSourceDigest))throw Error('untrusted site identity');
     if(d.sites.has(q.input.id))throw Error('site already staged; use a new generation-scoped domain to preserve old selection');if(d.sites.size>=maxSites)throw Error('site budget; release first');
     if(q.canonicalMesh&&q.canonicalMesh.meshHash!==q.expectedMeshHash)throw Error('canonical packet not selected');
     const comp=await createSiteComposition(d.api,q.input,3,8,q.canonicalMesh);
     if(!isCurrent(q)||comp.meshHash!==q.expectedMeshHash){comp.dispose();if(!isCurrent(q)){reply(q,{ok:false,cancelled:true});return;}throw Error('site mesh identity mismatch '+JSON.stringify({expected:q.expectedMeshHash,actual:comp.meshHash,metrics:comp.metrics}));}
     d.sites.set(comp.site,{comp,generation:q.generation});
     const {data,transfer}=comp.workerData(q.generation);
     reply(q,{ok:true,kind:'site',site:comp.site,planetId:comp.planetId,selectionKey:comp.key,meshHash:comp.meshHash,sourceDigest:comp.sourceDigest,tileRefs:comp.tileRefs,coverage:comp.coverage,metrics:comp.metrics,mesh:data,frame:{anchor:q.input.anchor,east:q.input.east,north:q.input.north,up:q.input.up},gridSha256:comp.key?JSON.parse(comp.key)[5]:null,mountAllowed:false,authority:'none'},transfer as ArrayBuffer[]);return;
    }
    if(q.op==='sample-site'){const d=domains.get(q.domainId),s=d?.sites.get(q.siteId);if(!s||s.comp.key!==q.selectionKey)throw Error('missing selected site');const hit=q.readyState.generation===s.generation&&q.readyState.expectedGeneration===s.generation?s.comp.sampleReadyGround(q.direction,q.readyState,q.maxSlopeDegrees):undefined;if(!isCurrent(q)){reply(q,{ok:false,cancelled:true});return;}reply(q,{ok:true,kind:'sample',hit:hit??null,mountAllowed:false,authority:'none'});return;}
    throw Error('unknown op');
   }catch(e){reply(q,{ok:false,error:String(e)});}});
  }catch(e){reply(q??{},{ok:false,error:String(e)});}
 }
 return {receive,dispose(){closed=true;for(const d of [...domains.keys()])release(d);latest.clear();}};
}
