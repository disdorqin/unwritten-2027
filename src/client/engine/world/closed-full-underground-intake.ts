/** D-host intake of C's exact full closed-r2 selection and v3 partition.
 * No new renderer, physics engine, authority or player position.
 * Load at most six chunks simultaneously through the existing workset owner. */
import {loadCandidateRegistry,loadCandidatePartition,loadCandidateVisualDependencies} from './candidate-registry';
import {closedBatchEncodedBytes} from './closed-candidate-encoded-budget';
import type {DomainLoader} from './domain-loader';
import type {ContainerRegistry} from '../assets/registry';
import type {SupportIndex} from '../physics/support';
const base='/models/world-v4/underground/runtime/';
export const FULL_UNDERGROUND_PIN={envelopeUri:base+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'};
export const FULL_PARTITION_PIN={uri:base+'c-full-closed-r2.partition-v3.json',sha256:'640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35'};
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message);};
export async function loadFullClosedUnderground(signal?:AbortSignal){
 const {registry,envelope}=await loadCandidateRegistry(FULL_UNDERGROUND_PIN,{signal});
 const partition=await loadCandidatePartition(FULL_PARTITION_PIN,envelope,{signal});
 const visualDependencies=await loadCandidateVisualDependencies({uri:base+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},envelope,{signal});
 check(visualDependencies.size===899,'full visual dependency closure mismatch');
 check(envelope.counts.chunks===94&&envelope.counts.instances===3533&&envelope.counts.assets===796&&envelope.counts.resources===1727&&envelope.domains.length===5,'full underground selection mismatch');
 check(partition.rooms.length===209&&partition.portals.length===178&&partition.unresolved.length===4&&partition.portals.every(p=>p.authority==='none'&&p.prefetchOnly&&!p.transferAllowed),'full underground partition mismatch');
 check(partition.rooms.every(r=>envelope.chunkIds.includes(r.chunkId)&&envelope.domains.includes(r.domainId)),'unknown full underground room');
 return {registry,envelope,partition,visualDependencies};
}
export async function prepareFullClosedUnderground(loader:DomainLoader,containers:ContainerRegistry,support:SupportIndex,selection:Awaited<ReturnType<typeof loadFullClosedUnderground>>,signal:AbortSignal,onProgress?:(progress:unknown)=>void){
 const {registry,envelope,partition}=selection;
 loader.indexVerifiedSelection({registry,visualDependencies:selection.visualDependencies});loader.indexPartition(partition);
 const domains:{domainId:string;chunks:number;instances:number;colliders:number;blockers:number;peakSharedTextures:number;peakSharedBytes:number;sharedHits:number;batches:number}[]=[];
 const ids=new Set(envelope.chunkIds);
 let peakEncodedVisualBytes=0,peakEncodedImageBytes=0,peakEncodedSupportBytes=0;
 let roomCenters=0,supportZones=0,doorStates=0,portalHints=0,totalChunks=0,totalInstances=0,totalColliders=0,totalBlockers=0;
 // Validate spatial metadata against the actual indexed source, not a
 // second index or supplied expected result. No room selects S by itself.
 for(const r of partition.rooms){
  const p=r.origin.map((v,i)=>v+.5*r.axes[0][i]!*r.size[0]+.5*r.axes[1][i]!*r.size[1]+.5*r.axes[2][i]!*r.size[2]);
  check(loader.getRoomsAt(r.domainId,p[0]!,p[1]!,p[2]!).some(x=>x.id===r.id),'room center not indexed '+r.id);
  check(!loader.getRoomsAt('town',p[0]!,p[1]!,p[2]!).some(x=>x.id===r.id),'foreign room leaked '+r.id);roomCenters++;
 }
 for(const p of partition.portals){
  if(p.a.domainId!==p.b.domainId)continue;
  const r=partition.rooms.find(r=>r.id===p.a.roomId);
  if(!r)continue;
  const at=r.origin.map((v,i)=>v+.5*r.axes[0][i]!*r.size[0]+.5*r.axes[1][i]!*r.size[1]+.5*r.axes[2][i]!*r.size[2]);
  const hints=loader.getPartitionHints(r.domainId,{east:at[0]!,north:at[1]!,height:at[2]!});
  check(hints.current.has(r.chunkId),'source room dispatch hint missing '+p.id);portalHints++;
 }
 try{
  for(const domainId of envelope.domains){
   const chunks=registry.chunks.filter(c=>c.domainId===domainId);
   const row={domainId,chunks:0,instances:0,colliders:0,blockers:0,peakSharedTextures:0,peakSharedBytes:0,sharedHits:0,batches:0};
   const previousHits=containers.textureSharingDiagnostics?.hits??0;
   for(let offset=0;offset<chunks.length;offset+=6){
    signal.throwIfAborted();
    const batch=chunks.slice(offset,offset+6),batchIds=batch.map(c=>c.chunkId);
    const encoded=closedBatchEncodedBytes(registry,batch,selection.visualDependencies,8*1024*1024,8*1024*1024);
    peakEncodedVisualBytes=Math.max(peakEncodedVisualBytes,encoded.visualBytes);
    peakEncodedImageBytes=Math.max(peakEncodedImageBytes,encoded.imageBytes);
    peakEncodedSupportBytes=Math.max(peakEncodedSupportBytes,encoded.supportBytes);
    const lease=await loader.stageWorkset(batchIds,signal);
    try{
     check(lease.ready(),'full workset not ready '+batchIds.join(','));
     const actual=loader.report().chunks.filter(c=>batchIds.includes(c.chunkId));
     check(actual.length===batchIds.length&&actual.every(c=>c.state==='mounted'),'full workset incomplete');
     const instances=actual.reduce((n,c)=>n+c.runtime.sceneEntities,0),colliders=actual.reduce((n,c)=>n+c.runtime.colliders,0),blockers=actual.reduce((n,c)=>n+c.runtime.blockers,0);
     check(instances===batch.reduce((n,c)=>n+c.instances.length,0),'full workset instance mismatch');
     for(const r of partition.rooms.filter(r=>batchIds.includes(r.chunkId)&&(r.id.endsWith('/porch')||r.id.endsWith('/retained-walkway')))){
      const [east,north,height]=r.origin.map((v,i)=>v+.5*r.axes[0][i]!*r.size[0]+.5*r.axes[1][i]!*r.size[1]);
      const hit=support.query({domainId:r.domainId,east:east!,north:north!,heightH:height!+.04,maxDrop:.08});
      check(hit&&Math.abs(hit.topH-height!)<1e-5&&loader.getRoomsAt(r.domainId,east!,north!,height!+.01).some(x=>x.id===r.id),'open-zone S mismatch '+r.id);supportZones++;
      if(r.id.endsWith('/porch')){
       const p=partition.portals.find(p=>p.a.roomId===r.id&&p.kind==='dynamicDoor');
       check(p,'missing original dynamic door '+r.id);
       const blocked=support.bodyBlocked({domainId:r.domainId,east:p!.point[0],north:p!.point[1],standH:height!,radius:.27,bodyHeight:1.8});
       check(blocked===(r.domainId!=='underground/mine'),'door state changed '+r.id);doorStates++;
      }
     }
     const pool=containers.textureSharingDiagnostics;
     check(pool&&pool.references>=pool.textures&&pool.textures>0,'full verified pool unavailable');
     row.peakSharedTextures=Math.max(row.peakSharedTextures,pool!.textures);
     row.peakSharedBytes=Math.max(row.peakSharedBytes,pool!.gpuEstimatedBytes);
     row.chunks+=actual.length;row.instances+=instances;row.colliders+=colliders;row.blockers+=blockers;row.batches++;
     totalChunks+=actual.length;totalInstances+=instances;totalColliders+=colliders;totalBlockers+=blockers;
    }finally{lease.release();}
    const remaining=loader.report().chunks.filter(c=>ids.has(c.chunkId)&&c.runtime.lod>=0);
    check(remaining.length===0,'candidate batch retained V/S');
    const pool=containers.textureSharingDiagnostics;
    check(pool&&pool.references===0&&pool.textures===0&&pool.gpuEstimatedBytes===0,'candidate batch retained texture references');
    onProgress?.({domainId,totalChunks,totalInstances,supportZones,doorStates,batches:row.batches});
   }
   row.sharedHits=(containers.textureSharingDiagnostics?.hits??0)-previousHits;
   domains.push(row);
  }
  check(totalChunks===94&&totalInstances===3533&&totalColliders+totalBlockers===9017&&roomCenters===209&&supportZones===14&&doorStates===13,'full host coverage mismatch');
  return {id:'c-full-closed' as const,chunks:totalChunks,instances:totalInstances,colliders:totalColliders,blockers:totalBlockers,probes:[],
    diagnostic:{domains,visualDependencyGlbs:selection.visualDependencies.size,peakEncodedVisualBytes,peakEncodedImageBytes,peakEncodedSupportBytes,encodedBatchLimitBytes:8*1024*1024,roomCenters,portalHints,partitionRooms:partition.rooms.length,partitionPortals:partition.portals.length,unresolved:partition.unresolved.length,supportZones,doorStates,texturePoolAfter:containers.textureSharingDiagnostics,scope:'full-closed-batched-host',simultaneousFullMap:false},
    entryAllowed:false as const,authority:'none' as const};
 }finally{
  for(const domainId of envelope.domains)loader.exitDomain(domainId);
 }
}
