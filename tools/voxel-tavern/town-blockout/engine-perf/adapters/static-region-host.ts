/**
 * F-F02 cold-load host for offline static region packs. One instance owns the
 * residency of a small catalog of regions: fetch -> validate revision ->
 * decode/instantiate -> attach, and the reverse on walk-away or teleport.
 *
 * The runtime world stays authoritative. The host never hides it: a pack is
 * attached only after its bytes decode and match the expected revision, so any
 * fetch/decode/revision failure leaves the runtime build exactly as it was.
 * Callers wire `onFallback` to report and keep the runtime path.
 */

import type {Object3D} from 'three';
import type {PerfFoot} from '../residency.ts';
import {
  initialStaticRegionPolicy,
  planStaticRegionResidency,
  type StaticRegionBounds,
  type StaticRegionPolicy,
  type StaticRegionTier,
} from '../assets/static-region.ts';
import {decodeStaticPack, type StaticPack} from '../assets/static-pack.ts';
import {loadStaticPackFromDecoded, type LoadedStaticPack} from './static-pack-loader.ts';

export type StaticRegionSource = Readonly<{
  /** Stable catalog key; separate from packId so one pack can serve one region. */
  regionId:string;
  packId:string;
  domainId?:string;
  /** Revision of the built pack; a mismatch aborts the switch to that pack. */
  revision:string;
  bounds:StaticRegionBounds;
  /** Default catalog reader is `fetchStaticRegionBytes(url)`. */
  fetch:(signal:AbortSignal)=>Promise<Uint8Array>;
}>;

export type StaticRegionInstanceStats = Readonly<{
  chunks:number;draws:number;triangles:number;vertices:number;bytes:number;materialKeys:number;
}>;

export type StaticRegionInstance = Readonly<{
  object:Object3D;
  revision:string;
  stats:StaticRegionInstanceStats;
  dispose():void;
}>;

export type StaticRegionFailureReason = 'fetch'|'decode'|'revision'|'instantiate'|'cancelled';
export type StaticRegionFailure = Readonly<{
  regionId:string;revision:string;reason:Exclude<StaticRegionFailureReason,'cancelled'>;message:string;
}>;

export interface StaticRegionHostStats {
  readonly mode:'pack'|'runtime';
  readonly regions:number;
  readonly resident:number;
  readonly visible:number;
  readonly ready:number;
  readonly loading:number;
  readonly failed:number;
  readonly sourceBytes:number;
  readonly sourceLeases:number;
  readonly derivedLeases:number;
  readonly draws:number;
  readonly triangles:number;
  readonly vertices:number;
  readonly fetches:number;
  readonly decodes:number;
  readonly cancelled:number;
  readonly unloads:number;
  readonly fallbacks:number;
  readonly lastFailure:StaticRegionFailure|null;
  readonly lastLoadMs:number;
  readonly lastAttachMs:number;
}

export interface StaticRegionHostOptions {
  readonly regions:readonly StaticRegionSource[];
  readonly scene:Readonly<{add(object:Object3D):unknown;remove(object:Object3D):unknown}>;
  readonly policy?:StaticRegionPolicy;
  /** Hard cap on resident regions; nearest visible win (default 1). */
  readonly maxResident?:number;
  /** Attempts per residency window; leaving the region resets it (default 1). */
  readonly maxAttempts?:number;
  /** Keep fetched bytes across unloads so a revisit skips fetch+network (default true). */
  readonly keepSourceBytes?:boolean;
  /** Attach ready packs to the scene. false = warm/lease only, draw nothing (default true). */
  readonly attach?:boolean;
  readonly instantiate?:(source:StaticRegionSource, bytes:Uint8Array)=>StaticRegionInstance;
  readonly onAttach?:(instance:StaticRegionInstance, source:StaticRegionSource)=>void;
  readonly onDetach?:(instance:StaticRegionInstance, source:StaticRegionSource)=>void;
  readonly onFallback?:(failure:StaticRegionFailure)=>void;
}

export interface StaticRegionHost {
  /** Per-frame residency tick; cheap when nothing changes. */
  update(foot:PerfFoot):void;
  /** Discontinuous jump: release away regions immediately, ignore hysteresis. */
  teleport(foot:PerfFoot):void;
  stats():StaticRegionHostStats;
  dispose():void;
}

/** Indirection so `?staticPkg=0`/`off`/`false` stays off while `?staticPkg` and
 * `?staticPkg=1` turn the host on. The parameter is a preview gate, not truth. */
export function staticRegionEnabled(query:Readonly<{get(name:string):string|null}>):boolean{
  const raw=query.get('staticPkg');
  if(raw===null)return false;
  const value=raw.trim().toLowerCase();
  return value!=='0'&&value!=='off'&&value!=='false';
}

/** Classified failure raised by the default pack instantiation path. */
export class StaticRegionLoadError extends Error {
  readonly reason:Exclude<StaticRegionFailureReason,'cancelled'>;
  constructor(reason:Exclude<StaticRegionFailureReason,'cancelled'>,message:string){
    super(message);
    this.name='StaticRegionLoadError';
    this.reason=reason;
  }
}

export async function fetchStaticRegionBytes(url:string,signal:AbortSignal):Promise<Uint8Array>{
  const response=await fetch(url,{signal});
  if(!response.ok)throw new StaticRegionLoadError('fetch',`static pack ${response.status} ${response.statusText} ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Validates the pack against the catalog entry, then builds the three group.
 * One decode only: the loader accepts the decoded pack. */
export function instantiateStaticPackRegion(source:StaticRegionSource,bytes:Uint8Array):StaticRegionInstance{
  let pack:StaticPack;
  try{
    pack=decodeStaticPack(bytes);
  }catch(error){
    throw new StaticRegionLoadError('decode',`static pack decode failed: ${messageOf(error)}`);
  }
  const manifest=pack.manifest;
  if(manifest.revision!==source.revision){
    throw new StaticRegionLoadError('revision',`static pack revision ${manifest.revision} != expected ${source.revision}`);
  }
  if(manifest.packId!==source.packId){
    throw new StaticRegionLoadError('revision',`static pack id ${manifest.packId} != expected ${source.packId}`);
  }
  if(source.domainId!==undefined&&manifest.domainId!==source.domainId){
    throw new StaticRegionLoadError('revision',`static pack domain ${manifest.domainId} != expected ${source.domainId}`);
  }
  let loaded:LoadedStaticPack;
  try{
    loaded=loadStaticPackFromDecoded(pack);
  }catch(error){
    throw new StaticRegionLoadError('instantiate',`static pack instantiate failed: ${messageOf(error)}`);
  }
  return {
    object:loaded.group,
    revision:manifest.revision,
    stats:{
      chunks:loaded.stats.chunks,
      draws:loaded.stats.draws,
      triangles:loaded.stats.triangles,
      vertices:loaded.stats.vertices,
      bytes:loaded.stats.bytes,
      materialKeys:loaded.materials.length,
    },
    dispose:loaded.dispose,
  };
}

type EntryState='idle'|'loading'|'ready'|'failed';

interface RegionEntry {
  readonly source:StaticRegionSource;
  tier:StaticRegionTier;
  state:EntryState;
  resident:boolean;
  desiredVisible:boolean;
  attempts:number;
  attached:boolean;
  loadStartedAt:number;
  instance?:StaticRegionInstance;
  bytes?:Uint8Array;
  controller?:AbortController;
  failure?:StaticRegionFailure;
}

function messageOf(error:unknown):string{
  const text=error instanceof Error?error.message:String(error);
  return text.length>300?`${text.slice(0,300)}…`:text;
}

export function createStaticRegionHost(options:StaticRegionHostOptions):StaticRegionHost{
  const policy=options.policy??initialStaticRegionPolicy;
  const maxResident=options.maxResident??1;
  const maxAttempts=options.maxAttempts??1;
  const keepSourceBytes=options.keepSourceBytes??true;
  const attach=options.attach??true;
  const instantiate=options.instantiate??instantiateStaticPackRegion;
  if(!Number.isInteger(maxResident)||maxResident<1)throw new RangeError('maxResident must be a positive integer');
  if(!Number.isInteger(maxAttempts)||maxAttempts<1)throw new RangeError('maxAttempts must be a positive integer');
  const ids=new Set<string>();
  for(const source of options.regions){
    if(ids.has(source.regionId))throw new Error(`duplicate static region ${source.regionId}`);
    ids.add(source.regionId);
  }
  const entries:RegionEntry[]=options.regions.map(source=>({
    source,
    tier:'unloaded',
    state:'idle',
    resident:false,
    desiredVisible:false,
    attempts:0,
    attached:false,
    loadStartedAt:0,
  }));
  let disposed=false;
  let fetches=0;
  let decodes=0;
  let cancelled=0;
  let unloads=0;
  let fallbacks=0;
  let lastFailure:StaticRegionFailure|null=null;
  let lastLoadMs=0;
  let lastAttachMs=0;

  function release(entry:RegionEntry):void{
    if(entry.controller){
      entry.controller.abort();
      entry.controller=undefined;
      if(entry.state==='loading'){
        entry.state='idle';
        cancelled+=1;
      }
    }
    const instance=entry.instance;
    if(instance){
      entry.instance=undefined;
      if(entry.attached){
        entry.attached=false;
        options.scene.remove(instance.object);
        options.onDetach?.(instance,entry.source);
      }
      instance.dispose();
      unloads+=1;
    }
    entry.state=entry.state==='failed'?'failed':'idle';
    entry.tier='unloaded';
    entry.resident=false;
    entry.desiredVisible=false;
    entry.attempts=0;
    if(!keepSourceBytes)entry.bytes=undefined;
  }

  function fail(entry:RegionEntry,reason:StaticRegionFailure['reason'],error:unknown):void{
    if(disposed)return;
    entry.controller=undefined;
    entry.state='failed';
    // Never keep bytes that failed validation/decoding: a stale artifact must
    // not shadow a newer revision or retry inside the same visit.
    entry.bytes=undefined;
    const failure:StaticRegionFailure={
      regionId:entry.source.regionId,
      revision:entry.source.revision,
      reason,
      message:messageOf(error),
    };
    entry.failure=failure;
    lastFailure=failure;
    fallbacks+=1;
    options.onFallback?.(failure);
  }

  function install(entry:RegionEntry,instance:StaticRegionInstance,bytes:Uint8Array):void{
    entry.controller=undefined;
    entry.state='ready';
    entry.instance=instance;
    entry.failure=undefined;
    lastLoadMs=performance.now()-entry.loadStartedAt;
    // The source lease is held while the region is resident; release() drops it
    // on unload unless keepSourceBytes asked to retain it for revisits.
    entry.bytes=bytes;
    // No resize/culling hook: a ready region is either attached-visible or
    // attached-hidden, so walking back in needs no rebuild.
    instance.object.visible=entry.desiredVisible;
    if(attach){
      const attachStarted=performance.now();
      options.scene.add(instance.object);
      entry.attached=true;
      options.onAttach?.(instance,entry.source);
      lastAttachMs=performance.now()-attachStarted;
    }
  }

  function start(entry:RegionEntry):void{
    entry.attempts+=1;
    entry.loadStartedAt=performance.now();
    const cached=entry.bytes;
    if(cached){
      // Bytes that installed once already passed revision+decode, so a revisit
      // installs synchronously without fetching or re-reading the source.
      decodes+=1;
      let instance:StaticRegionInstance;
      try{
        instance=instantiate(entry.source,cached);
      }catch(error){
        fail(entry,error instanceof StaticRegionLoadError?error.reason:'instantiate',error);
        return;
      }
      if(disposed){
        instance.dispose();
        return;
      }
      install(entry,instance,cached);
      return;
    }
    const controller=new AbortController();
    entry.controller=controller;
    entry.state='loading';
    fetches+=1;
    let pending:Promise<Uint8Array>;
    try{
      pending=entry.source.fetch(controller.signal);
    }catch(error){
      fail(entry,'fetch',error);
      return;
    }
    pending.then((bytes)=>{
      if(disposed||controller.signal.aborted)return;
      if(!(bytes instanceof Uint8Array)||bytes.byteLength===0){
        fail(entry,'decode',new Error('empty static pack bytes'));
        return;
      }
      decodes+=1;
      let instance:StaticRegionInstance;
      try{
        instance=instantiate(entry.source,bytes);
      }catch(error){
        fail(entry,error instanceof StaticRegionLoadError?error.reason:'instantiate',error);
        return;
      }
      if(disposed||controller.signal.aborted){
        instance.dispose();
        return;
      }
      install(entry,instance,bytes);
    },(error)=>{
      if(disposed||controller.signal.aborted)return;
      fail(entry,'fetch',error);
    });
  }

  function planFor(entry:RegionEntry,foot:PerfFoot,previous:StaticRegionTier){
    return planStaticRegionResidency({
      regionId:entry.source.regionId,
      revision:entry.source.revision,
      bounds:entry.source.bounds,
    },foot,previous,policy);
  }

  function update(foot:PerfFoot):void{
    if(disposed)return;
    const planned=entries.map((entry)=>({entry,plan:planFor(entry,foot,entry.tier)}));
    for(const {entry,plan} of planned)entry.tier=plan.tier;
    const resident=planned
      .filter(({plan})=>plan.resident)
      .sort((a,b)=>{
        if(a.plan.visible!==b.plan.visible)return a.plan.visible?-1:1;
        return a.plan.distance-b.plan.distance;
      })
      .slice(0,maxResident);
    const keep=new Set(resident.map(({entry})=>entry.source.regionId));
    for(const {entry,plan} of planned){
      if(!keep.has(entry.source.regionId)){
        release(entry);
        continue;
      }
      entry.resident=true;
      entry.desiredVisible=plan.visible;
      if(entry.state==='idle'||(entry.state==='failed'&&entry.attempts<maxAttempts))start(entry);
      else if(entry.state==='ready'&&entry.instance)entry.instance.object.visible=entry.desiredVisible;
    }
  }

  function teleport(foot:PerfFoot):void{
    if(disposed)return;
    // Ignore the demotion buffer: a jump is not a walk, so away regions go now.
    for(const entry of entries){
      const plan=planFor(entry,foot,'unloaded');
      entry.tier=plan.tier;
      if(!plan.resident)release(entry);
    }
    update(foot);
  }

  function stats():StaticRegionHostStats{
    let resident=0;
    let visible=0;
    let ready=0;
    let loading=0;
    let failed=0;
    let sourceBytes=0;
    let sourceLeases=0;
    let draws=0;
    let triangles=0;
    let vertices=0;
    for(const entry of entries){
      if(entry.resident)resident+=1;
      if(entry.attached&&entry.desiredVisible)visible+=1;
      if(entry.bytes){
        sourceBytes+=entry.bytes.byteLength;
        sourceLeases+=1;
      }
      if(entry.controller)loading+=1;
      if(entry.state==='failed')failed+=1;
      if(entry.instance){
        ready+=1;
        if(entry.desiredVisible){
          draws+=entry.instance.stats.draws;
          triangles+=entry.instance.stats.triangles;
          vertices+=entry.instance.stats.vertices;
        }
      }
    }
    return {
      mode:ready>0?'pack':'runtime',
      regions:entries.length,
      resident,
      visible,
      ready,
      loading,
      failed,
      sourceBytes,
      sourceLeases,
      derivedLeases:ready,
      draws,
      triangles,
      vertices,
      fetches,
      decodes,
      cancelled,
      unloads,
      fallbacks,
      lastFailure,
      lastLoadMs,
      lastAttachMs,
    };
  }

  function dispose():void{
    if(disposed)return;
    for(const entry of entries){
      release(entry);
      entry.bytes=undefined;
    }
    disposed=true;
  }

  return {update,teleport,stats,dispose};
}
