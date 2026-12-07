/** Public native Cosmos V/S consumption. Worker generation and selected
 * terrain queries remain the exact C17 implementation. No gameplay authority.
 * Mesh allocation and selection commits share the existing frame scheduler. */
import {Entity,Mesh,MeshInstance,StandardMaterial,type Application,type Material} from 'playcanvas';
import {beginTriangleSurfaceProvider,type SupportIndex,type SupportSurfaceProvider} from '../physics/support';
import type {StreamingResources} from './streaming';
import {createTerrainSelection,createTerrainProvider,assertNewSphereScope,hashPatch,stitchEdges,sharedNativeEdge,
 type Vec,type Region,type Patch,type NativeResource,type TerrainSelection,type TerrainProvider,type Neighbor,type SelectionSnapshot} from './cosmos-selection.generated.js';
import artifacts from './cosmos-runtime-artifacts.generated.json';
import {DerivedDataCache} from '../assets/derived-data-cache';
import {cosmosPatchCacheKey,decodeCosmosPatch,encodeCosmosPatch} from './cosmos-patch-cache';

type Frame={origin:Vec;east:Vec;north:Vec;up:Vec};
type Planet='red-gravel'|'floating-garden'|'silent-signal';
type Prepared={resource:NativeResource;root:Entity;mesh:Mesh;surface:SupportSurfaceProvider;releaseS?:()=>void;state:'staged'|'active'|'released';bytes:number};
export interface CosmosPrepared { readonly resource:NativeResource }
type Reply={ok:boolean;error?:string;cancelled?:boolean;requestId:string;generation?:number;patch?:Patch;meshHash?:string;released?:boolean;ownedCacheBytes?:number;metrics?:unknown};
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const key=(r:Region)=>[r.face,r.level,r.i,r.j].join('/');
const validVec=(v:Vec)=>v.length===3&&v.every(Number.isFinite);
function linkedSignal(lifecycle:AbortSignal,external?:AbortSignal){
 if(!external)return {signal:lifecycle,release:()=>{}};
 const c=new AbortController(),abort=()=>c.abort();
 lifecycle.addEventListener('abort',abort,{once:true});external.addEventListener('abort',abort,{once:true});
 if(lifecycle.aborted||external.aborted)abort();
 return {signal:c.signal,release:()=>{lifecycle.removeEventListener('abort',abort);external.removeEventListener('abort',abort)}};
}
async function abortable<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const abort=()=>{cleanup();reject(new DOMException('terrain operation cancelled','AbortError'))};
  const cleanup=()=>signal.removeEventListener('abort',abort);
  signal.addEventListener('abort',abort,{once:true});
  work.then(v=>{cleanup();resolve(v)},e=>{cleanup();reject(e)});
 });
}
async function verifiedBytes(asset:{uri:string;sha256:string;bytes:number},signal:AbortSignal){
 const response=await fetch(asset.uri+'?v='+asset.sha256,{signal});
 if(!response.ok)throw Error('Cosmos runtime HTTP '+response.status);
 const b=await response.arrayBuffer(),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 if(b.byteLength!==asset.bytes||sha!==asset.sha256)throw Error('Cosmos runtime artifact mismatch');
 return b;
}
export class CosmosTerrainRuntime {
 private worker?:Worker;
 private objectUrl?:string;
 private seq=0;
 private generation=0;
 private readonly pending=new Map<string,{resolve:(r:Reply)=>void;reject:(e:unknown)=>void;timer:ReturnType<typeof setTimeout>}>();
 private selection?:TerrainSelection;
 private provider?:TerrainProvider;
 private readonly prepared=new Map<NativeResource,Prepared>();
 private readonly material:Material;
 private readonly ownsMaterial:boolean;
 private closed=false;
 private readonly lifecycle=new AbortController();
 private initializing?:Promise<void>;
 private preparing=false;
 private preparationDone?:Promise<void>;
 private shutdown?:Promise<void>;
 private readonly frame:Frame;
 private readonly maxBytes:number;
 private readonly derived?:Pick<DerivedDataCache,'get'|'put'>;
 private readonly ownedCache?:DerivedDataCache;
 private cacheHits=0;
 private workerPatches=0;
 constructor(private readonly opts:{app:Application;support:SupportIndex;streaming:Pick<StreamingResources<unknown>,'scheduleFrameTask'>;
  domainId:string;planetId:Planet;frame:Frame;material?:Material;maxMeshBytes?:number;derivedCache?:Pick<DerivedDataCache,'get'|'put'>}){
  assertNewSphereScope(opts.domainId);
  const f=opts.frame;
  if(!Object.values(f).every(validVec)||[f.east,f.north,f.up].some(a=>Math.abs(Math.hypot(...a)-1)>1e-8)
     ||Math.abs(dot(f.east,f.north))>1e-8||Math.abs(dot(f.east,f.up))>1e-8||Math.abs(dot(f.north,f.up))>1e-8
     ||dot(cross(f.east,f.north),f.up)<1-1e-8)throw Error('invalid right-handed Cosmos ENH frame');
  this.frame={origin:[...f.origin],east:[...f.east],north:[...f.north],up:[...f.up]};
  this.maxBytes=opts.maxMeshBytes??32*1024*1024;
  if(!Number.isSafeInteger(this.maxBytes)||this.maxBytes<=0)throw Error('invalid terrain memory budget');
  this.material=opts.material??new StandardMaterial();
  this.ownsMaterial=!opts.material;
  // Share the existing town derived-data store and its 8MiB global budget.
  this.ownedCache=!opts.derivedCache&&typeof indexedDB!=='undefined'?new DerivedDataCache({budgetBytes:8*1024*1024}):undefined;
  this.derived=opts.derivedCache??this.ownedCache;
 }
 private assertOpen(){if(this.closed)throw Error('terrain runtime released')}
 async initialize(){
  this.assertOpen();
  if(this.worker||this.initializing)throw Error('terrain already initialized or initializing');
  const signal=this.lifecycle.signal;
  const run=async()=>{
   try{
    const [code,wasm]=await Promise.all([verifiedBytes(artifacts.worker,signal),verifiedBytes(artifacts.wasm,signal)]);
    this.assertOpen();signal.throwIfAborted();
    this.objectUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    this.worker=new Worker(this.objectUrl);
    this.worker.onmessage=e=>{const r=e.data as Reply,p=this.pending.get(r.requestId);if(!p)return;clearTimeout(p.timer);this.pending.delete(r.requestId);p.resolve(r)};
    this.worker.onerror=e=>{for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(e.message))}this.pending.clear()};
    const r=await this.send({op:'init',wasm:new Uint8Array(wasm)},[wasm],signal);
    if(!r.ok)throw Error(r.error??'Cosmos worker init failed');
   }catch(e){this.stopWorker();throw e}
  };
  const pending=run();this.initializing=pending;
  try{await pending}finally{if(this.initializing===pending)this.initializing=undefined}
 }
 private send(data:Record<string,unknown>,transfer:Transferable[]=[],signal?:AbortSignal):Promise<Reply>{
  if(!this.worker)return Promise.reject(Error('terrain worker unavailable'));
  if(signal?.aborted)return Promise.reject(new DOMException('terrain Worker request cancelled','AbortError'));
  const requestId='r'+(++this.seq);
  return new Promise((resolve,reject)=>{
   const cleanup=()=>{clearTimeout(timer);this.pending.delete(requestId);signal?.removeEventListener('abort',abort)};
   const fail=(e:unknown)=>{cleanup();reject(e)};
   const done=(r:Reply)=>{cleanup();resolve(r)};
   const abort=()=>fail(new DOMException('terrain Worker request cancelled','AbortError'));
   const timer=setTimeout(()=>fail(Error('terrain Worker timeout')),30000);
   this.pending.set(requestId,{resolve:done,reject:fail,timer});
   signal?.addEventListener('abort',abort,{once:true});
   if(signal?.aborted){abort();return}
   try{this.worker!.postMessage({...data,requestId},transfer)}catch(e){fail(e)}
  });
 }
 private async patch(region:Region,generation:number,signal?:AbortSignal){
  signal?.throwIfAborted();this.assertOpen();
  if(!this.worker)throw Error('terrain worker unavailable');
  const cacheKey=cosmosPatchCacheKey(this.opts.planetId,region);
  let cached:ReturnType<typeof decodeCosmosPatch>;
  try{const bytes=this.derived?await abortable(this.derived.get(cacheKey),signal??this.lifecycle.signal):undefined;if(bytes)cached=decodeCosmosPatch(bytes,this.opts.planetId,region)}catch{/* optional cache */}
  signal?.throwIfAborted();this.assertOpen();
  if(cached){
   const id={key:cached.patch.key,meshHash:cached.meshHash,generation};
   this.cacheHits++;
   return {...cached,generation,ready:{visual:id,support:id}} satisfies NativeResource;
  }
  const stream='native',base={domainId:this.opts.domainId,planetId:this.opts.planetId,stream};
  const epoch=++this.generation;
  const cancel=()=>{void this.send({...base,op:'cancel',generation:++this.generation}).catch(()=>{})};
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   const r=await this.send({...base,op:'patch',region,generation:epoch,res:65},[],signal);
   signal?.throwIfAborted();this.assertOpen();
   if(!r.ok||r.generation!==epoch||!r.patch||!r.meshHash||key(r.patch.region)!==key(region)||hashPatch(r.patch)!==r.meshHash)throw Error(r.error??'stale/invalid Cosmos patch');
   const p=r.patch,id={key:p.key,meshHash:r.meshHash,generation};
   this.workerPatches++;
   try{if(this.derived)await abortable(this.derived.put(cacheKey,encodeCosmosPatch(p,r.meshHash)),signal??this.lifecycle.signal)}catch{/* cache failure must not block */}
   signal?.throwIfAborted();this.assertOpen();
   return {patch:p,meshHash:r.meshHash,generation,ready:{visual:id,support:id}} satisfies NativeResource;
  }finally{signal?.removeEventListener('abort',cancel)}
 }
 private local(p:Vec):Vec{const d=sub(p,this.frame.origin);return [dot(d,this.frame.east),dot(d,this.frame.north),dot(d,this.frame.up)]}
 private createMesh(resource:NativeResource):Omit<Prepared,'surface'>&{builder:ReturnType<typeof beginTriangleSurfaceProvider>}{
  const p=resource.patch,positions=new Float32Array(p.positions.length),normals=new Float32Array(p.normals.length),vertices:Vec[]=[],triangles:Vec[]=[];
  const localOrigin=this.local([p.origin[0],p.origin[1],p.origin[2]]);
  if(Math.hypot(...localOrigin)>20000)throw Error('native patch outside local frame budget');
  for(let i=0;i<p.positions.length;i+=3){
   const x:Vec=[p.positions[i],p.positions[i+1],p.positions[i+2]],n:Vec=[p.normals[i],p.normals[i+1],p.normals[i+2]];
   positions.set([dot(x,this.frame.east),dot(x,this.frame.up),-dot(x,this.frame.north)],i);
   normals.set([dot(n,this.frame.east),dot(n,this.frame.up),-dot(n,this.frame.north)],i);
   // S uses the actual Float32 V vertices plus the exact same local origin.
   vertices.push([localOrigin[0]+positions[i],localOrigin[1]-positions[i+2],localOrigin[2]+positions[i+1]]);
  }
  for(let i=0;i<p.indices.length;i+=3)triangles.push([p.indices[i],p.indices[i+1],p.indices[i+2]]);
  const bytes=p.bytes+positions.byteLength+normals.byteLength+p.indices.byteLength;
  if(this.bytes+bytes>this.maxBytes)throw Error('native mesh budget exhausted');
  const builder=beginTriangleSurfaceProvider({id:'cosmos:'+this.opts.domainId+':'+key(p.region)+':'+resource.generation,domainId:this.opts.domainId,vertices,triangles});
  const mesh=new Mesh(this.opts.app.graphicsDevice),root=new Entity('cosmos:'+key(p.region));
  try{
   mesh.setPositions(positions);mesh.setNormals(normals);mesh.setIndices(p.indices);mesh.update();
   root.enabled=false;root.setLocalPosition(localOrigin[0],localOrigin[2],-localOrigin[1]);
   root.addComponent('render',{meshInstances:[new MeshInstance(mesh,this.material,root)]});
   return {resource,root,mesh,builder,state:'staged',bytes};
  }catch(e){root.destroy();mesh.destroy();throw e}
 }
 private async allocate(resource:NativeResource,signal?:AbortSignal){
  const raw=await this.opts.streaming.scheduleFrameTask({priority:80,bytes:resource.patch.positions.byteLength+resource.patch.normals.byteLength+resource.patch.indices.byteLength,estimatedMs:2,signal,run:()=>{this.assertOpen();return this.createMesh(resource)}});
  try{
   while(raw.builder.remaining){
    this.assertOpen();signal?.throwIfAborted();
    await this.opts.streaming.scheduleFrameTask({priority:80,bytes:0,estimatedMs:.5,signal,run:()=>{this.assertOpen();raw.builder.step(256)}});
   }
   this.assertOpen();signal?.throwIfAborted();
   const {builder,...rest}=raw,p:Prepared={...rest,surface:builder.finish()};
   this.prepared.set(resource,p);return p;
  }catch(e){raw.root.destroy();raw.mesh.destroy();throw e}
 }
 private get(handle:CosmosPrepared,state?:Prepared['state']){
  const p=this.prepared.get(handle.resource);if(!p||state&&p.state!==state)throw Error('unknown/stale terrain handle');return p;
 }
 async prepare(region:Region,generation:number,coarse:readonly CosmosPrepared[]=[],signal?:AbortSignal):Promise<CosmosPrepared>{
  this.assertOpen();
  if(this.preparing||!Number.isSafeInteger(generation)||generation<0)throw Error('one terrain preparation at a time / invalid generation');
  const link=linkedSignal(this.lifecycle.signal,signal);signal=link.signal;
  this.preparing=true;
  let finish!:()=>void;this.preparationDone=new Promise<void>(r=>finish=r);
  let raw:Prepared|undefined,stitched:Prepared|undefined;
  try{
   const resource=await this.patch(region,generation,signal);
   this.selection??=createTerrainSelection(this.opts.domainId,resource.patch.family);
   this.provider??=createTerrainProvider(this.selection);
   await this.selection.verifyNative(resource);signal?.throwIfAborted();
   raw=await this.allocate(resource,signal);
   const neighbors:Neighbor[]=coarse.flatMap(c=>{const n=this.get(c).resource,edge=sharedNativeEdge(resource.patch,n.patch);return edge?[{edge:edge.edge,coarse:n,coarseEdge:edge.coarseEdge}]:[]});
   if(!neighbors.length)return {resource};
   const patch=stitchEdges(resource.patch,neighbors.map(n=>({...n,coarse:n.coarse.patch}))).patch,meshHash=hashPatch(patch),id={key:patch.key,meshHash,generation};
   const next={patch,meshHash,generation,ready:{visual:id,support:id}};
   stitched=await this.allocate(next,signal);
   await this.selection.verifyStitchedNative(next,resource,neighbors);signal?.throwIfAborted();
   this.drop(raw);return {resource:next};
  }catch(e){if(stitched)this.drop(stitched);if(raw)this.drop(raw);throw e}finally{this.preparing=false;link.release();finish();this.preparationDone=undefined}
 }
 private drop(p:Prepared){if(p.state==='released')return;p.releaseS?.();p.releaseS=undefined;p.root.destroy();p.mesh.destroy();p.state='released';this.prepared.delete(p.resource)}
 /** All V/S objects are staged before a single existing frame-queue task.
  * Failed validation leaves previous selection, scene and S intact. */
 private async transaction(handles:readonly CosmosPrepared[],publish:(s:TerrainSelection)=>SelectionSnapshot,signal?:AbortSignal){
  const incoming=handles.map(h=>this.get(h,'staged'));
  if(new Set(incoming).size!==incoming.length||!this.selection)throw Error('invalid terrain transaction');
  const link=linkedSignal(this.lifecycle.signal,signal);signal=link.signal;
  try{return await this.opts.streaming.scheduleFrameTask({priority:100,bytes:0,estimatedMs:1,signal,run:()=>{
   this.assertOpen();signal?.throwIfAborted();
   if(incoming.some(p=>p.state!=='staged'))throw Error('terrain stage superseded');
   const attached:Prepared[]=[];
   let snapshot:SelectionSnapshot;
   try{
    for(const p of incoming){attached.push(p);this.opts.app.root.addChild(p.root);if(p.resource.patch.region.level>=11)p.releaseS=this.opts.support.registerSurface(p.surface)}
    snapshot=publish(this.selection!);
   }catch(e){for(const p of attached){p.releaseS?.();p.releaseS=undefined;p.root.parent?.removeChild(p.root)}throw e}
   const active=new Set(snapshot.native.map(n=>n.resource));
   for(const p of incoming){p.root.enabled=true;p.state='active'}
   for(const p of [...this.prepared.values()])if(p.state==='active'&&!active.has(p.resource))this.drop(p);
   return snapshot;
  }});}finally{link.release()}
 }
 install(handles:readonly CosmosPrepared[],signal?:AbortSignal){return this.transaction(handles,s=>s.installNativeBatch(handles.map(h=>h.resource)),signal)}
 split(parent:Region,children:CosmosPrepared[],restitch:CosmosPrepared[]=[],signal?:AbortSignal){return this.transaction([...children,...restitch],s=>s.replaceParent(parent,children.map(h=>h.resource),restitch.map(h=>h.resource)),signal)}
 restore(parent:CosmosPrepared,restitch:CosmosPrepared[],occupants:number,signal?:AbortSignal){return this.transaction([parent,...restitch],s=>s.restoreParent(parent.resource,restitch.map(h=>h.resource),occupants),signal)}
 query(direction:Vec){return this.closed?undefined:this.provider?.query(direction)}
 discard(handle:CosmosPrepared){this.drop(this.get(handle,'staged'))}
 get cacheDiagnostics(){return {hits:this.cacheHits,workerPatches:this.workerPatches}}
 get revision(){return this.selection?.currentRevision()??0}
 get bytes(){return [...this.prepared.values()].reduce((n,p)=>n+p.bytes,0)}
 get active(){return [...this.prepared.values()].filter(p=>p.state==='active').length}
 private stopWorker(){this.worker?.terminate();this.worker=undefined;if(this.objectUrl)URL.revokeObjectURL(this.objectUrl);this.objectUrl=undefined;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('terrain worker released'))}this.pending.clear()}
 async dispose(occupants:number){
  if(occupants!==0)throw Error('occupied terrain release denied');
  if(this.shutdown)return this.shutdown;
  this.closed=true;this.lifecycle.abort();
  this.shutdown=(async()=>{
   // The lifecycle signal cancels queued mesh/index/commit jobs even when
   // the host has stopped pumping frames. Wait for raw staged mesh cleanup.
   await this.initializing?.catch(()=>{});
   await this.preparationDone;
   for(const p of [...this.prepared.values()])this.drop(p);
   this.provider?.dispose();this.ownedCache?.close();if(this.ownsMaterial)this.material.destroy();
   try{if(this.worker){const r=await this.send({op:'release',domainId:this.opts.domainId,stream:'lifecycle',generation:++this.generation});if(!r.ok||!r.released||r.ownedCacheBytes!==0)throw Error('worker release not acknowledged')}}finally{this.stopWorker()}
  })();
  return this.shutdown;
 }
}
