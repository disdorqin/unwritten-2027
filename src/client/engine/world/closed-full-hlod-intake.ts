/** Consume C's independently pixel-verified parent selections in D's sole
 * actual host. One chunk at a time: do not compose alternative selections,
 * do not admit the five held legacy groups, do not grant player entry. */
import type {Application} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import type {DomainLoader} from './domain-loader';
import type {HlodManifest} from '../rendering/static-hlod';
import {loadCandidateHlod} from './candidate-registry';
import {loadFullClosedUnderground} from './closed-full-underground-intake';
import {prepareClosedHlod} from './closed-hlod-intake';
import {closedBatchEncodedBytes} from './closed-candidate-encoded-budget';
const base='/models/world-v4/underground/runtime/';
const pins={
 scale:{uri:base+'c-full-closed-r2.scale-hlod-verified.json',sha256:'9703c9055931344fb166637cd1ce21cc017fcdbfe36a2c788e9db70048f0ac9f',groups:100,members:862,chunks:32,bytes:26317768,held:0},
 legacy:{uri:base+'c-full-closed-r2.legacy-hlod-verified.json',sha256:'103c7997a4cdb67fdc1fef33dc684be124aad2a6cccbde1faa1764754bec5ca0',groups:15,members:123,chunks:5,bytes:12129136,held:5},
} as const;
export type FullHlodKind=keyof typeof pins;
export async function loadFullClosedHlod(kind:FullHlodKind,signal?:AbortSignal){
 const selection=await loadFullClosedUnderground(signal);
 const pin=pins[kind];
 const manifest=await loadCandidateHlod(pin,selection.envelope,{signal}) as HlodManifest & {heldGroups:unknown[];pixelGate:string};
 const groups=manifest.groups;
 if(groups.length!==pin.groups||groups.reduce((n,g)=>n+g.members.length,0)!==pin.members||
    groups.reduce((n,g)=>n+g.bytes,0)!==pin.bytes||new Set(groups.map(g=>g.chunkId)).size!==pin.chunks||
    new Set(groups.map(g=>g.id)).size!==groups.length||manifest.heldGroups?.length!==pin.held||
    manifest.pixelGate!=='individual and combined chunk render; SwiftShader; original source V/S retained')throw Error('full HLOD verified scope mismatch');
 const seen=new Set<string>();
 for(const g of groups){
   const chunk=selection.registry.chunks.find(c=>c.chunkId===g.chunkId);
   if(!chunk||chunk.domainId!==g.domainId)throw Error('HLOD chunk identity mismatch');
   for(const m of g.members){
     const key=g.chunkId+'\u0000'+m.instanceId;
     if(seen.has(key)||!chunk.instances.some(i=>i.instanceId===m.instanceId&&i.assetId===m.assetId))throw Error('HLOD selected member mismatch');
     seen.add(key);
   }
 }
 return {...selection,manifest,kind};
}
export async function prepareFullClosedHlod(app:Application,loader:DomainLoader,containers:ContainerRegistry,
 selection:Awaited<ReturnType<typeof loadFullClosedHlod>>,signal:AbortSignal,onProgress?:(p:unknown)=>void){
 const {registry,envelope,partition,manifest,kind,visualDependencies}=selection;
 loader.indexVerifiedSelection({registry,visualDependencies});loader.indexPartition(partition);
 const ids=[...new Set(manifest.groups.map(g=>g.chunkId))];
 const results:Awaited<ReturnType<typeof prepareClosedHlod>>[]=[];
 let instances=0,colliders=0,blockers=0,peakEncodedUpperBytes=0;
 const limit=32*1024*1024;
 try{
  for(const id of ids){
   signal.throwIfAborted();
   const chunk=registry.chunks.find(c=>c.chunkId===id)!;
   const groups=manifest.groups.filter(g=>g.chunkId===id);
   const encoded=closedBatchEncodedBytes(registry,[chunk],visualDependencies,limit,8*1024*1024);
   // Conservative upper bound counts shared parent image bytes more than once.
   // The child and parent V/S stay resident until children are restored.
   const parentBytes=groups.reduce((n,g)=>n+g.bytes+g.images.reduce((x,p)=>x+p.bytes,0),0);
   const upper=encoded.visualBytes+parentBytes;
   if(upper>limit)throw Error('full HLOD parent overlap budget exceeded '+id);
   peakEncodedUpperBytes=Math.max(peakEncodedUpperBytes,upper);
   const lease=await loader.stageWorkset([id],signal);
   try{
    if(!lease.ready())throw Error('full HLOD source workset not ready');
    const before=loader.report().chunks.find(c=>c.chunkId===id)!;
    if(before.runtime.sceneEntities!==chunk.instances.length)throw Error('full HLOD source instance mismatch');
    const result=await prepareClosedHlod(app,loader,{...manifest,groups},signal);
    if(!lease.ready()||!result.restored||result.groups!==groups.length||result.drawn.some(r=>r.pixels<16))throw Error('full HLOD draw or restore failed '+id);
    const after=loader.report().chunks.find(c=>c.chunkId===id)!;
    if(after.runtime.colliders!==before.runtime.colliders||after.runtime.blockers!==before.runtime.blockers||
       after.runtime.sceneEntities!==before.runtime.sceneEntities)throw Error('full HLOD mutated source V/S');
    instances+=before.runtime.sceneEntities;colliders+=before.runtime.colliders;blockers+=before.runtime.blockers;
    results.push(result);
   }finally{lease.release();}
   if(loader.report().chunks.some(c=>envelope.chunkIds.includes(c.chunkId)&&c.runtime.lod>=0)||
      containers.textureSharingDiagnostics?.references!==0||containers.textureSharingDiagnostics?.textures!==0)throw Error('full HLOD release residual '+id);
   onProgress?.({kind,chunks:results.length,groups:results.reduce((n,r)=>n+r.groups,0),total:ids.length});
  }
  const groups=results.reduce((n,r)=>n+r.groups,0);
  if(groups!==pins[kind].groups)throw Error('full HLOD incomplete');
  return {id:kind==='scale'?'c-full-hlod-scale' as const:'c-full-hlod-legacy' as const,chunks:results.length,instances,colliders,blockers,probes:[],
    diagnostic:{kind,groups,members:pins[kind].members,held:pins[kind].held,parentBytes:pins[kind].bytes,peakEncodedUpperBytes,encodedLimitBytes:limit,
      drawn:results.flatMap(r=>r.drawn),restored:results.every(r=>r.restored),remainingTextures:containers.textureSharingDiagnostics?.textures??null,
      remainingReferences:containers.textureSharingDiagnostics?.references??null,scope:'single-host-closed-chunk-alternatives',entryAllowed:false,authority:'none'},
    entryAllowed:false as const,authority:'none' as const};
 }finally{for(const d of envelope.domains)loader.exitDomain(d);}
}
