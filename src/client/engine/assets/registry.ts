/**
 * A-R03 assets port: PlayCanvas container loading with REAL concurrency control.
 *
 * Official load-assets workflow: load `.glb` as `container`, then
 * `instantiateRenderEntity()` (never instantiateModelEntity). Decoders are
 * configured once by the owner; Meshopt is supported from Engine 2.24.
 *
 * A-R03 fixes from the first-pass port:
 *  - immutable content+URL+runtime generation deduplicates physical resources;
 *    absent a verified content hash, identity falls back to assetId/revision/LOD/URI;
 *  - in-flight loads are coalesced through a pending Promise map, so 20
 *    concurrent requests for one GLB produce ONE asset load;
 *  - a generation token lets domain exit cancel stale loads: a late resolve
 *    after exit is rejected and disposed, never mounted;
 *  - leases are real refcounts; unload while a visual instance is alive is
 *    refused, so the ground cannot vanish under the player;
 *  - failure removes the pending entry so retry is possible.
 *
 * State authority is never read from GLB extras — the game server / presence
 * owns it. Dynamic assets get a stable semanticRoot that visual bindings attach
 * to, so gameplay state can drive visuals without regenerating static geometry.
 */
import {
  Asset,
  Entity,
  WasmModule,
  basisInitialize,
  meshoptInitialize,
  type Application,
  type AssetRegistry,
} from 'playcanvas';
import {decodedContainerMountWeight,estimateDecodedAdmission,inspectDecodedContainer,summarizeDecodedContainers,type DecodedContainerFootprint,type DecodedContainerLimits} from './decoded-residency';
import {d07ServiceAOPins,exactD07ServiceAOClosure,isD09NativeAsset} from './d07-service-ao';
import {VerifiedTexturePool,type VerifiedVisualPin,type PreparedImages} from './verified-texture-pool';
import {createLegacyInstanceColorPort} from './legacy-instance-color';
import {createSkyTerrainMaterialPort} from './sky-terrain-material';
import {createLegacyCraterStridePort,isLegacyPackedCrater} from './legacy-crater-attribute-stride';
import {createOriginalRearTerrainColorPort,isOriginalRearTopTile} from './original-rear-terrain-color';
import {originalAuthoredPointLightPort} from './original-authored-point-lights';
import {minifyVerifiedFrontRidgeGrain} from './original-front-ridge-grain';

export interface DecoderConfig {
  draco?: { glueUrl: string; wasmUrl: string; fallbackUrl: string };
  basis?: { glueUrl: string; wasmUrl: string; fallbackUrl: string };
  meshopt?: { url: string } | { bundled: true };
}

export interface AssetLoadScheduler {
  (task: { id: string; priority: number; bytes: number; estimatedMs: number;
    signal: AbortSignal; run: () => void }): Promise<unknown>;
}

/** One-time decoder setup. Safe to call before any asset is loaded. */
export async function configureDecoders(config: DecoderConfig): Promise<void> {
  if (config.draco) {
    WasmModule.setConfig('DracoDecoderModule', config.draco);
    await new Promise<void>((resolve) => WasmModule.getInstance('DracoDecoderModule', () => resolve()));
  }
  if (config.basis) basisInitialize(config.basis);
  if (config.meshopt) {
    if ('bundled' in config.meshopt) {
      // Explicit opt-in only; the installed lock already contains MIT
      // meshoptimizer 0.22.0. No second decoder or network dependency.
      const {MeshoptDecoder}=await import('meshoptimizer');
      if(!MeshoptDecoder.supported)throw Error('Meshopt decoder unsupported');
      await MeshoptDecoder.ready;
      meshoptInitialize({decoder:MeshoptDecoder});
    } else meshoptInitialize(config.meshopt);
  }
}

export interface LoadKey {
  assetId: string;
  revision?: string;
  level?: number;
  uri: string;
  /** Encoded resource bytes from the compiled manifest; excludes it from identity. */
  byteLength?: number;
  /** Exact SHA-256 of the encoded resource. Enables physical-resource sharing. */
  contentHash?: string;
  /** Optional load-local reviewed closure (e.g. an exact HLOD alternative).
   * Included in the physical cache key; not a global pin registry mutation. */
  verifiedPins?: readonly VerifiedVisualPin[];
  /** Resource identity scopes: decoder config, graphics backend, and device recovery epoch. */
  decoderGeneration?: string;
  backendGeneration?: string;
  deviceGeneration?: number;
}

export function loadKeyOf(key: LoadKey): string {
  const scope: unknown[] = [key.decoderGeneration ?? 'default', key.backendGeneration ?? 'default', key.deviceGeneration ?? 0];
  if(key.verifiedPins)scope.push(key.verifiedPins.map(p=>JSON.stringify([p.uri,p.sha256,p.bytes,p.kind??'V'])).sort());
  if (key.contentHash && /^[a-f\d]{64}$/i.test(key.contentHash)) {
    // Physical GPU/container resources can be shared between logical assets
    // only for the same immutable URL+content and the same runtime generation.
    return JSON.stringify(['physical', key.contentHash.toLowerCase(), key.uri, ...scope]);
  }
  return JSON.stringify(['logical', key.assetId, key.revision ?? '', key.level ?? 0, key.uri, ...scope]);
}

// PC 2.24.3 ResourceLoader deduplicates by URL+type, not our resource key.
// Each actual container attempt must own its decoded resources, including
// external glTF images; otherwise retiring the old container destroys the
// new container's shared textures/meshes. URL fragments isolate PC's cache
// key without changing the underlying HTTP cache identity.
let pcContainerAttempt=0;
function ownedDecodeUrl(uri:string,token:string):string {
  const hash=uri.indexOf('#'),base=hash<0?uri:uri.slice(0,hash);
  const suffix=hash<0?'':uri.slice(hash+1)+'&';
  return base+(base.includes('?')?'':'?uwpc=1')+'#'+suffix+'uwpc='+token;
}

export interface LoadedContainer {
  assetId: string;
  revision: string;
  level: number;
  uri: string;
  byteLength?: number;
  /** Known decoded-resource estimate used to weight the indivisible scene mount. */
  mountWeightBytes:number;
  key: string;
  /** Original full key is needed to release physical aliases with the same identity. */
  resourceKey?: LoadKey;
  decodedFootprint?:DecodedContainerFootprint;
  asset: Asset;
  /** Instantiate a fresh render entity from this container. */
  instantiate(name: string): Entity;
}

export interface ContainerResidencyDiagnostics {
  loadedContainers: number;
  pendingLoads: number;
  leasedContainers: number;
  leaseReferences: number;
  liveInstances: number;
  encodedResourceBytes: number;
  unknownSizeContainers: number;
}

export type ContainerResidencyEventKind = 'loaded' | 'lease-acquired' | 'lease-released' | 'instance-disposed' | 'unloaded';
export interface ContainerResidencyEvent {
  kind: ContainerResidencyEventKind;
  atMs: number;
  loadedContainers: number;
  leaseReferences: number;
  liveInstances: number;
  encodedResourceBytes: number;
}

export interface AssetLoadDiagnostics {
  samples: number;
  succeeded: number;
  failed: number;
  cancelled: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

/** Local, bounded CPU/wall observations; native decode and GPU work are not inferred. */
export interface AssetStageSample {
  assetId: string;
  /**
   * `post-response-container` is responseEnd -> decoded-container admission.
   * It includes parser/decode/validation work and must not be presented as a
   * pure decoder timer. Browser timing is the authority for request/transfer.
   */
  stage: 'verified-input' | 'native-dispatch' | 'post-response-container' | 'instantiate';
  ms: number;
  bytes: number | null;
}

export interface AssetNetworkSample {
  durationMs: number;
  /** null means opaque/unreported by the browser, not zero bytes. */
  transferBytes: number | null;
  encodedBodyBytes: number | null;
  decodedBodyBytes: number | null;
}
export interface AssetNetworkDiagnostics {
  samples: number;
  sizeOpaque: number;
  p50Ms: number;
  p95Ms: number;
  transferBytes: number | null;
  encodedBodyBytes: number | null;
  decodedBodyBytes: number | null;
}

/** Match only the requested GLB's own Resource Timing entry; dependencies and decode/upload are not inferred. */
export function matchAssetResourceTiming(uri: string, startedAt: number, endedAt: number,
  entries: readonly PerformanceResourceTiming[], baseUri = 'http://localhost/'): AssetNetworkSample | undefined {
  let requested: string;
  try { const url=new URL(uri,baseUri);url.hash='';requested=url.href; } catch { return undefined; }
  const entry = [...entries].reverse().find((candidate) => candidate.name.split('#')[0] === requested
    && candidate.startTime >= startedAt - 1 && candidate.startTime <= endedAt + 1);
  if (!entry) return undefined;
  const bytes = (value: number) => Number.isFinite(value) && value > 0 ? value : null;
  return { durationMs: Math.max(0, entry.duration), transferBytes: bytes(entry.transferSize),
    encodedBodyBytes: bytes(entry.encodedBodySize), decodedBodyBytes: bytes(entry.decodedBodySize) };
}

interface PendingLoad {
  promise: Promise<LoadedContainer>;
  generation: number;
  controller: AbortController;
  consumers: number;
  settled: boolean;
}

interface PendingAssetDispatch {
  id: string;
  priority: number;
  signal: AbortSignal;
  run: () => void;
  onScheduleError: (error: unknown) => void;
  cancelled: boolean;
  ownsSlot: boolean;
}

/** Error thrown when a load is cancelled by generation or AbortSignal. */
export class LoadCancelledError extends Error {
  constructor(message: string) { super(message); this.name = 'LoadCancelledError'; }
}

/**
 * Owns loaded containers and their lifetimes. The Application owns the asset
 * registry; this class owns load/unload requests and removes only what it added.
 */
export class ContainerRegistry {
  private readonly loaded = new Map<string, LoadedContainer>();
  private readonly pending = new Map<string, PendingLoad>();
  private readonly leases = new Map<string, number>();
  private readonly instances = new Map<string, Set<Entity>>();
  private readonly lastUsed = new Map<string, number>();
  private encodedBytes=0;
  private unleasedBytes=0;
  private unknownSizes=0;
  private leasedCount=0;
  private leaseRefs=0;
  private instanceCount=0;
  private readonly assetLoadSamples: Array<{ outcome: 'succeeded' | 'failed' | 'cancelled'; elapsedMs: number }> = [];
  private readonly assetNetworkSamples: AssetNetworkSample[] = [];
  private readonly assetStageSamples: AssetStageSample[] = [];
  private recordStage(assetId: string, stage: AssetStageSample['stage'], startedAt: number, bytes: number | null = null) {
    this.assetStageSamples.push({assetId, stage, ms: Math.max(0, performance.now() - startedAt), bytes});
    if (this.assetStageSamples.length > 512) this.assetStageSamples.shift();
  }
  get assetStageHistory(): readonly AssetStageSample[] { return this.assetStageSamples.map(sample => ({...sample})); }
  private readonly residencyEvents: ContainerResidencyEvent[] = [];
  private readonly assetDispatchQueue: PendingAssetDispatch[] = [];
  private activeAssetLoads = 0;
  private resettingGeneration = false;
  private useStamp = 0;
  private generation = 0;
  private decodedDenied=0;
  private observedPostDecodePeakBytes=0;
  private readonly decodedLimits?:Readonly<DecodedContainerLimits>;
  /** Idle-cache thresholds; adjustable after construction so a device tier can set them. */
  private maxIdleContainers: number;
  private maxIdleBytes: number;
  private texturePool?:VerifiedTexturePool;
  private d07ServiceAOTexturePool?:VerifiedTexturePool;
  private nativeD09MobileVisual=false;
  /** Set once before the first exact scoped AO decode. Existing textures,
   * references or other domains are never changed in place. */
  enableNativeD09MobileVisual():void{
    if(this.d07ServiceAOTexturePool&&!this.nativeD09MobileVisual)throw Error('D09 mobile AO must be selected before TLS decode');
    this.nativeD09MobileVisual=true;
  }
  get nativeD09MobileVisualEnabled(){return this.nativeD09MobileVisual;}
  get d07ServiceAOTextureDiagnostics(){return this.d07ServiceAOTexturePool?.diagnostics??null;}
  /** Set a reviewed immutable closure before the first asset load. Legacy
   * callers keep the isolated decode policy, no URI-only texture sharing. */
  enableVerifiedTextureSharing(pins:readonly VerifiedVisualPin[]):void{
    if(this.loaded.size||this.pending.size||this.texturePool)throw Error('texture sharing must be configured before loading');
    this.texturePool=new VerifiedTexturePool(pins);
  }
  get textureSharingDiagnostics(){return this.texturePool?.diagnostics??null}

  private recordResidencyEvent(kind: ContainerResidencyEventKind): void {
    const current = this.residencyDiagnostics;
    this.residencyEvents.push({ kind,
      atMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      loadedContainers: current.loadedContainers, leaseReferences: current.leaseReferences,
      liveInstances: current.liveInstances, encodedResourceBytes: current.encodedResourceBytes });
    if (this.residencyEvents.length > 120) this.residencyEvents.shift();
  }

  /** Bounded logical residency transitions; byte counts are encoded-source estimates, not CPU/GPU allocations. */
  get residencyHistory(): readonly ContainerResidencyEvent[] { return this.residencyEvents.map((event) => ({ ...event })); }

  /** Clear observation windows only; live assets, leases and in-flight loads remain untouched. */
  resetDiagnostics(): void {
    this.assetLoadSamples.length = 0;
    this.assetNetworkSamples.length = 0;
    this.assetStageSamples.length = 0;
    this.residencyEvents.length = 0;
    this.decodedDenied=0;
    this.observedPostDecodePeakBytes=this.decodedResidencyDiagnostics.gpuEstimatedBytes;
  }

  constructor(private readonly app: Application, maxIdleContainers = 12,
    maxIdleBytes = 64 * 1024 * 1024,
    private readonly scheduleAssetLoad?: AssetLoadScheduler,
    private readonly maxConcurrentAssetLoads = 4,decodedLimits?:DecodedContainerLimits) {
    if (!Number.isSafeInteger(maxIdleContainers) || maxIdleContainers < 0) throw new RangeError('maxIdleContainers');
    if (!Number.isSafeInteger(maxIdleBytes) || maxIdleBytes < 0) throw new RangeError('maxIdleBytes');
    if (!Number.isSafeInteger(maxConcurrentAssetLoads) || maxConcurrentAssetLoads < 1) throw new RangeError('maxConcurrentAssetLoads');
    if(decodedLimits&&Object.values(decodedLimits).some(n=>!Number.isSafeInteger(n)||n<0))throw RangeError('invalid decoded resource limits');
    this.decodedLimits=decodedLimits?Object.freeze({...decodedLimits}):undefined;
    this.maxIdleContainers=maxIdleContainers;
    this.maxIdleBytes=maxIdleBytes;
  }

  /**
   * Apply a device-tier cache budget after construction.
   *
   * The tier is only known once the host has probed the device, which happens after this registry
   * exists, so a construction-time limit can never reflect it. Only the eviction thresholds change:
   * lowering them evicts on the next idle pass, raising them lets the cache grow. Nothing already
   * leased is touched, so an in-flight load cannot be pulled out from under its caller.
   */
  setCacheLimits(limits: {maxIdleContainers?: number; maxIdleBytes?: number}): void {
    if (limits.maxIdleContainers !== undefined) {
      if (!Number.isSafeInteger(limits.maxIdleContainers) || limits.maxIdleContainers < 0) throw new RangeError('maxIdleContainers');
      this.maxIdleContainers = limits.maxIdleContainers;
    }
    if (limits.maxIdleBytes !== undefined) {
      if (!Number.isSafeInteger(limits.maxIdleBytes) || limits.maxIdleBytes < 0) throw new RangeError('maxIdleBytes');
      this.maxIdleBytes = limits.maxIdleBytes;
    }
  }

  /** Current idle cache thresholds, so a wiring report can read back what took effect. */
  cacheLimits(): Readonly<{maxIdleContainers: number; maxIdleBytes: number}> {
    return {maxIdleContainers: this.maxIdleContainers, maxIdleBytes: this.maxIdleBytes};
  }

  private releaseAssetLoadSlot(dispatch: PendingAssetDispatch): void {
    if (!dispatch.ownsSlot) return;
    dispatch.ownsSlot = false;
    this.activeAssetLoads = Math.max(0, this.activeAssetLoads - 1);
    this.pumpAssetDispatchQueue();
  }

  private cancelAssetDispatch(dispatch: PendingAssetDispatch | undefined): void {
    if (!dispatch) return;
    dispatch.cancelled = true;
    const queued = this.assetDispatchQueue.indexOf(dispatch);
    if (queued >= 0) this.assetDispatchQueue.splice(queued, 1);
    this.releaseAssetLoadSlot(dispatch);
  }

  private enqueueAssetDispatch(dispatch: PendingAssetDispatch): void {
    if (dispatch.cancelled || dispatch.signal.aborted) return;
    if (this.activeAssetLoads >= this.maxConcurrentAssetLoads) {
      this.assetDispatchQueue.push(dispatch);
      return;
    }
    dispatch.ownsSlot = true;
    this.activeAssetLoads += 1;
    const run = () => {
      if (dispatch.cancelled || dispatch.signal.aborted) {
        this.cancelAssetDispatch(dispatch);
        return;
      }
      try { dispatch.run(); } catch (error) { dispatch.onScheduleError(error); }
    };
    if (this.scheduleAssetLoad) {
      void this.scheduleAssetLoad({ id: dispatch.id, priority: dispatch.priority, bytes: 0,
        estimatedMs: 0.2, signal: dispatch.signal, run })
        .catch((error) => dispatch.onScheduleError(error));
    } else run();
  }

  private pumpAssetDispatchQueue(): void {
    if (this.resettingGeneration) return;
    while (this.activeAssetLoads < this.maxConcurrentAssetLoads && this.assetDispatchQueue.length > 0) {
      const next = this.assetDispatchQueue.shift()!;
      if (next.cancelled || next.signal.aborted) continue;
      this.enqueueAssetDispatch(next);
    }
  }

  /** Advance the generation and cancel all shared loads owned by the old one. */
  nextGeneration(): number {
    this.generation++;
    this.resettingGeneration = true;
    try {
      for (const [id, pending] of this.pending) {
        this.pending.delete(id);
        pending.controller.abort();
      }
    } finally {
      this.resettingGeneration = false;
    }
    this.pumpAssetDispatchQueue();
    return this.generation;
  }
  get currentGeneration(): number { return this.generation; }
  private frontRidgeMips=false;
  /** Separate A/B run, wired only before the immutable town assets are loaded. */
  enableOriginalFrontRidgeMipmaps():void{this.frontRidgeMips=true;}

  /**
   * Load a GLB container. Concurrent identical requests share one Promise.
   * `generation` is captured at call time; if it changes before resolve, the
   * asset is disposed and the promise rejects with LoadCancelledError.
   */
  load(key: LoadKey, options: { generation?: number; signal?: AbortSignal } = {}): Promise<LoadedContainer> {
    key={...key, ...(key.verifiedPins?{verifiedPins:key.verifiedPins.map(p=>({...p}))}:{})};
    if(key.byteLength!==undefined&&(!Number.isSafeInteger(key.byteLength)||key.byteLength<0))return Promise.reject(new RangeError('invalid encoded resource bytes'));
    const id = loadKeyOf(key);
    const captured = options.generation ?? this.generation;
    const signal = options.signal;
    if (signal?.aborted) return Promise.reject(new LoadCancelledError(`load ${key.assetId} already aborted`));
    if (captured !== this.generation) return Promise.reject(new LoadCancelledError(`load ${key.assetId} from stale generation ${captured}`));

    const existing = this.loaded.get(id);
    if (existing) return Promise.resolve(existing);

    let pending = this.pending.get(id);
    if (pending && pending.generation !== captured) {
      this.pending.delete(id);
      pending.controller.abort();
      return Promise.reject(new LoadCancelledError(`load ${key.assetId} superseded by generation ${captured}`));
    }

    if (!pending) {
      const controller = new AbortController();
      const record: PendingLoad = {
        promise: Promise.resolve(undefined as unknown as LoadedContainer),
        generation: captured,
        controller,
        consumers: 0,
        settled: false,
      };
      const promise = new Promise<LoadedContainer>((resolve, reject) => {
      const attempt=String(++pcContainerAttempt),decodeUrl=ownedDecodeUrl(key.uri,attempt);
      const scopedAO=(key.assetId.startsWith('d07-service:')||isD09NativeAsset(key.assetId))&&exactD07ServiceAOClosure(key.verifiedPins)?
        (this.d07ServiceAOTexturePool??=new VerifiedTexturePool(d07ServiceAOPins,this.nativeD09MobileVisual)):undefined;
      const verificationPool=scopedAO??(key.verifiedPins&&!this.texturePool?.matchesPins(key.verifiedPins)?new VerifiedTexturePool(key.verifiedPins):this.texturePool);
      let imageIndex=0,verifiedInputs:PreparedImages|undefined,decodeStarted=false;
      const ownedSubassets=new Set<Asset>();let abandoned=false;
      // The pinned GLB parser consumes image.preprocess; Asset's public
      // declaration narrows its options to crossOrigin despite this hook.
      const instanceColors=createLegacyInstanceColorPort(this.app.graphicsDevice),skyTerrain=createSkyTerrainMaterialPort(key);
      const craterStride=isLegacyPackedCrater(key.uri)?createLegacyCraterStridePort(key.uri):undefined;
      const rearColor=isOriginalRearTopTile(key.uri)?createOriginalRearTerrainColorPort():undefined;
      const authoredLights=originalAuthoredPointLightPort(key);
      const parserOptions = { ...(authoredLights?{light:authoredLights.hook}:{}),global:{...instanceColors.hooks.global,...craterStride?.global,...rearColor?.global},
        bufferView:{...instanceColors.hooks.bufferView,...craterStride?.bufferView,...rearColor?.bufferView}, image: {preprocess:(image:{uri?:string})=>{
        if(verifiedInputs){if(image.uri&&!image.uri.startsWith('data:'))image.uri=verifiedInputs.imageUrl(image.uri)}
        else if(image.uri&&!/^(data:|blob:)/i.test(image.uri))image.uri=ownedDecodeUrl(image.uri,attempt+'-'+(++imageIndex));
      }}};
      const asset = new Asset(id, 'container', { url: decodeUrl }, undefined, parserOptions as unknown as ConstructorParameters<typeof Asset>[4]);
      let settled = false;
      let loadStartedAt: number | undefined;
      let dispatch: PendingAssetDispatch | undefined;
      const recordOutcome = (outcome: 'succeeded' | 'failed' | 'cancelled') => {
        if (loadStartedAt === undefined) return;
        const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const elapsedMs = Math.max(0, endedAt - loadStartedAt);
        this.assetLoadSamples.push({ outcome, elapsedMs });
        if (this.assetLoadSamples.length > 120) this.assetLoadSamples.shift();
        if (typeof performance !== 'undefined') {
          const baseUri = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
          const sample = matchAssetResourceTiming(decodeUrl, loadStartedAt, endedAt,
            performance.getEntriesByType('resource') as PerformanceResourceTiming[], baseUri);
          if (sample) {
            this.assetNetworkSamples.push(sample);
            if (this.assetNetworkSamples.length > 120) this.assetNetworkSamples.shift();
            const requested = new URL(decodeUrl, baseUri); requested.hash = '';
            const timing = [...performance.getEntriesByType('resource') as PerformanceResourceTiming[]]
              .reverse().find(entry => entry.name.split('#')[0] === requested.href
                && entry.startTime >= loadStartedAt! - 1 && entry.startTime <= endedAt + 1);
            if (timing && timing.responseEnd > 0) {
              const postResponseStart = Math.max(loadStartedAt, timing.responseEnd);
              this.assetStageSamples.push({ assetId: key.assetId, stage: 'post-response-container',
                ms: Math.max(0, endedAt - postResponseStart), bytes: sample.decodedBodyBytes });
              if (this.assetStageSamples.length > 512) this.assetStageSamples.shift();
            }
          }
        }
        loadStartedAt = undefined;
      };
      const disposeAsset = () => { instanceColors.destroy();skyTerrain.destroy();this.app.assets.remove(asset); asset.unload(); };
      asset.on('unload',()=>{instanceColors.destroy();skyTerrain.destroy();});
      const trackSubasset=(sub:Asset)=>{
        if(sub.type!=='texture'||!verifiedInputs?.hashes.has((sub.file as {url?:string}|null)?.url??''))return;
        ownedSubassets.add(sub);
        sub.once('load',()=>{if(abandoned){this.app.assets.remove(sub);sub.unload()}});
      };
      const finishVerified=(success:boolean)=>{
        if(!verifiedInputs)return;
        this.app.assets.off('add',trackSubasset);
        if(!success){
          abandoned=true;
          for(const sub of ownedSubassets)if(this.app.assets.get(sub.id)===sub){this.app.assets.remove(sub);sub.unload()}
        }
        ownedSubassets.clear();verifiedInputs.dispose();verifiedInputs=undefined;
        const file=asset.file as {contents?:ArrayBuffer|null}|null;if(file)file.contents=null;
      };
      const cancel = (reason: string) => {
        if (settled) return;
        settled = true;
        recordOutcome('cancelled');
        record.settled = true;
        this.cancelAssetDispatch(dispatch);
        controller.signal.removeEventListener('abort', onAbort);
        disposeAsset();
        if(!decodeStarted)finishVerified(false);
        reject(new LoadCancelledError(reason));
      };
      const onAbort = () => cancel(`load ${key.assetId} aborted`);
      controller.signal.addEventListener('abort', onAbort, { once: true });

      asset.once('load', () => {
        // PlayCanvas cannot preempt an already-dispatched decode. It may
        // populate the removed Asset after cancel; destroy that owned result.
        if (settled) { disposeAsset(); finishVerified(false); return; }
        const resource = asset.resource as { instantiateRenderEntity(options: object): Entity } | undefined;
        if (captured !== this.generation) { cancel(`load ${key.assetId} superseded by generation ${this.generation}`); finishVerified(false); return; }
        if (!resource) { settled = true; record.settled = true; recordOutcome('failed'); this.releaseAssetLoadSlot(dispatch!); controller.signal.removeEventListener('abort', onAbort); disposeAsset(); finishVerified(false); reject(new Error(`asset ${key.assetId} loaded without a container resource`)); return; }
        let footprint:DecodedContainerFootprint;
        try{
          if(this.frontRidgeMips&&verifiedInputs)minifyVerifiedFrontRidgeGrain(resource,key,verifiedInputs.hashes);
          if(verifiedInputs?.shareable&&verificationPool&&(verificationPool===this.texturePool||verificationPool===scopedAO))verificationPool.adopt(resource,verifiedInputs.hashes,key);
          footprint=inspectDecodedContainer(resource);
          if(!this.admitDecoded(footprint,key.byteLength))throw Error('decoded static resource budget denied');
        }catch(e){
          settled=true;record.settled=true;recordOutcome('failed');this.releaseAssetLoadSlot(dispatch!);
          controller.signal.removeEventListener('abort',onAbort);disposeAsset();finishVerified(false);reject(e);return;
        }
        finishVerified(true);
        const entry: LoadedContainer = {
          assetId: key.assetId,
          revision: key.revision ?? '',
          level: key.level ?? 0,
          uri: key.uri,
          byteLength: key.byteLength,
          key: id,
          resourceKey: { ...key },
          decodedFootprint:footprint,
          mountWeightBytes:decodedContainerMountWeight(footprint,key.byteLength),
          asset,
          instantiate: (name: string) => {
            if(this.loaded.get(id)!==entry)throw new LoadCancelledError('container retired before instantiate');
            const startedAt = performance.now();
            let entity: Entity;
            try { entity = resource.instantiateRenderEntity({ name });try{instanceColors.apply(entity);skyTerrain.apply(entity);authoredLights?.apply(entity);}catch(e){entity.destroy();throw e;} }
            finally { this.recordStage(key.assetId, 'instantiate', startedAt,entry.mountWeightBytes); }
            let set = this.instances.get(id);
            if (!set) { set = new Set(); this.instances.set(id, set); }
            if(!set.has(entity)){set.add(entity);this.instanceCount++;}
            return entity;
          },
        };
        this.loaded.set(id, entry);
        this.encodedBytes+=entry.byteLength??0;
        this.unleasedBytes+=entry.byteLength??0;
        if(entry.byteLength===undefined)this.unknownSizes++;
        this.leases.set(id, 0);
        this.lastUsed.set(id, ++this.useStamp);
        this.recordResidencyEvent('loaded');
        settled = true;
        record.settled = true;
        recordOutcome('succeeded');
        this.releaseAssetLoadSlot(dispatch!);
        controller.signal.removeEventListener('abort', onAbort);
        resolve(entry);
      });
      asset.once('error', (err: unknown) => {
        if (settled) { disposeAsset(); finishVerified(false); return; }
        settled = true;
        record.settled = true;
        recordOutcome('failed');
        this.releaseAssetLoadSlot(dispatch!);
        controller.signal.removeEventListener('abort', onAbort);
        disposeAsset();finishVerified(false);
        reject(new Error(`asset ${key.assetId} failed: ${String(err)}`));
      });
      // PlayCanvas requires the asset to be registered BEFORE load(), otherwise
      // its internal `registry` is null and the loader lookup throws. (A-R05 fix)
      this.app.assets.add(asset);
      const startLoad = () => {
        if (settled || controller.signal.aborted) return;
        loadStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const decode=()=>{
          if(settled||controller.signal.aborted){finishVerified(false);return}
          const startedAt=performance.now();
          try{decodeStarted=true;this.app.assets.load(asset)}catch(error){decodeStarted=false;cancel(`asset ${key.assetId} load dispatch failed: ${String(error)}`)}
          finally{this.recordStage(key.assetId,'native-dispatch',startedAt)}
        };
        if(!verificationPool){decode();return}
        const verifyStartedAt=performance.now();
        void verificationPool.prepare(key,controller.signal).then(inputs=>{
          if(settled||controller.signal.aborted){inputs?.dispose();return}
          if(key.verifiedPins&&!inputs)throw Error('load-local verified GLB pin missing');
          verifiedInputs=inputs;
          if(inputs){
            this.recordStage(key.assetId,'verified-input',verifyStartedAt,inputs.glb.byteLength);
            asset.file={url:decodeUrl,contents:inputs.glb};this.app.assets.on('add',trackSubasset);
            // Verified bytes can complete together between ticks. Re-enter the
            // SAME host frame queue before the native synchronous dispatch;
            // otherwise async verification bypasses the scheduler entirely.
            // Native engine callbacks remain indivisible, so do not claim this
            // bounds all decode/upload work or charge encoded bytes as GPU bytes.
            if(this.scheduleAssetLoad){
              return this.scheduleAssetLoad({id:dispatch!.id+':verified-decode',priority:dispatch!.priority,
                bytes:0,estimatedMs:0.2,signal:controller.signal,run:decode});
            }
          }
          decode();
        }).catch(error=>cancel(`verified texture input failed: ${String(error)}`));
      };
      dispatch = { id: `asset-load:${captured}:${id}`, priority: (key.level ?? 0) === 0 ? 100 : 10,
        signal: controller.signal, run: startLoad,
        onScheduleError: (error) => cancel(`asset ${key.assetId} load dispatch failed: ${String(error)}`),
        cancelled: false, ownsSlot: false };
      this.enqueueAssetDispatch(dispatch);
      });

      record.promise = promise;
      pending = record;
      this.pending.set(id, pending);
      // Failure/cancel must clear the pending entry so a retry is possible.
      void promise.then(
        () => { if (this.pending.get(id) === record) this.pending.delete(id); },
        () => { if (this.pending.get(id) === record) this.pending.delete(id); },
      );
    }

    return this.subscribe(pending, key.assetId, signal);
  }

  /** Each caller owns an independent cancellation subscription to shared work. */
  private subscribe(pending: PendingLoad, assetId: string, signal?: AbortSignal): Promise<LoadedContainer> {
    if (signal?.aborted) return Promise.reject(new LoadCancelledError(`load ${assetId} already aborted`));
    pending.consumers++;
    return new Promise<LoadedContainer>((resolve, reject) => {
      let released = false;
      const release = (aborted: boolean) => {
        if (released) return;
        released = true;
        signal?.removeEventListener('abort', onAbort);
        pending.consumers = Math.max(0, pending.consumers - 1);
        if (aborted && pending.consumers === 0 && !pending.settled) pending.controller.abort();
      };
      const onAbort = () => {
        release(true);
        reject(new LoadCancelledError(`load ${assetId} consumer aborted`));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      pending.promise.then(
        (entry) => { if (!released) { release(false); resolve(entry); } },
        (error) => { if (!released) { release(false); reject(error); } },
      );
    });
  }

  /** Legacy single-LOD helper used by diagnostics and early probes. */
  loadSimple(assetId: string, url: string): Promise<LoadedContainer> {
    return this.load({ assetId, uri: url });
  }

  get(key: LoadKey): LoadedContainer | undefined { return this.loaded.get(loadKeyOf(key)); }
  hasPending(key: LoadKey): boolean { return this.pending.has(loadKeyOf(key)); }
  get pendingCount(): number { return this.pending.size; }
  get loadedCount(): number { return this.loaded.size; }
  /** Encoded source-byte residency estimate; it is not decoded/GPU memory. */
  get loadedResourceBytes(): number { return this.encodedBytes; }
  get unknownResourceSizeCount(): number { return this.unknownSizes; }

  /** Local logical residency counters. Bytes are encoded source estimates, not decoded/GPU memory. */
  get residencyDiagnostics(): ContainerResidencyDiagnostics {
    return {
      loadedContainers: this.loaded.size,
      pendingLoads: this.pending.size,
      leasedContainers:this.leasedCount,
      leaseReferences:this.leaseRefs,
      liveInstances:this.instanceCount,
      encodedResourceBytes: this.loadedResourceBytes,
      unknownSizeContainers: this.unknownResourceSizeCount,
    };
  }

  /** Bounded dispatch-to-terminal PlayCanvas Asset load duration; aggregate only, not a network/decode/GPU split. */
  get assetLoadDiagnostics(): AssetLoadDiagnostics {
    const samples = this.assetLoadSamples;
    const times = samples.map(sample => sample.elapsedMs).sort((a, b) => a - b);
    const percentile = (p: number) => times.length ? times[Math.max(0, Math.ceil(times.length * p) - 1)]! : 0;
    return { samples: samples.length,
      succeeded: samples.filter(sample => sample.outcome === 'succeeded').length,
      failed: samples.filter(sample => sample.outcome === 'failed').length,
      cancelled: samples.filter(sample => sample.outcome === 'cancelled').length,
      p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: times.at(-1) ?? 0 };
  }

  /** Browser timing for the primary GLB request only; it does not attribute decode, dependencies or GPU upload. */
  get assetNetworkDiagnostics(): AssetNetworkDiagnostics {
    const samples = this.assetNetworkSamples;
    const times = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
    const percentile = (p: number) => times.length ? times[Math.max(0, Math.ceil(times.length * p) - 1)]! : 0;
    const sum = (field: 'transferBytes' | 'encodedBodyBytes' | 'decodedBodyBytes') => {
      const reported = samples.map((sample) => sample[field]).filter((value): value is number => value !== null);
      return reported.length ? reported.reduce((a, b) => a + b, 0) : null;
    };
    return { samples: samples.length, sizeOpaque: samples.filter((sample) => sample.transferBytes === null).length,
      p50Ms: percentile(0.5), p95Ms: percentile(0.95), transferBytes: sum('transferBytes'),
      encodedBodyBytes: sum('encodedBodyBytes'), decodedBodyBytes: sum('decodedBodyBytes') };
  }

  /** One accounting path for ordinary lease changes and final owner teardown. */
  private setLeaseCount(id:string,count:number):void{
    const previous=this.leases.get(id)??0;
    const change=Number(count>0)-Number(previous>0);
    this.leasedCount+=change;
    this.unleasedBytes-=change*(this.loaded.get(id)?.byteLength??0);
    this.leaseRefs+=count-previous;
    this.leases.set(id,count);
  }

  /** Pin a loaded container; pinned assets cannot be unloaded while in use. */
  acquire(key: LoadKey): boolean {
    const id = loadKeyOf(key);
    if (!this.loaded.has(id)) return false;
    this.setLeaseCount(id, (this.leases.get(id) ?? 0) + 1);
    this.lastUsed.set(id, ++this.useStamp);
    this.recordResidencyEvent('lease-acquired');
    return true;
  }

  /** Release a pin. Returns true when the pin actually decremented. */
  release(key: LoadKey): boolean {
    const id = loadKeyOf(key);
    const n = this.leases.get(id) ?? 0;
    if (n <= 0) return false;
    this.setLeaseCount(id, n - 1);
    this.lastUsed.set(id, ++this.useStamp);
    this.recordResidencyEvent('lease-released');
    this.trimIdle();
    return true;
  }

  /** Container-owned geometry and texture allocation estimate after actual
   * PlayCanvas decode. Opaque CPU image storage / renderer and instance
   * allocations are not covered. Admission cannot preempt engine decode. */
  get decodedResidencyDiagnostics(){
    const residency=summarizeDecodedContainers([...this.loaded.values()].map(e=>e.decodedFootprint));
    const admission=estimateDecodedAdmission(residency,[...this.loaded.values()].filter(e=>!e.decodedFootprint?.complete).map(e=>e.byteLength??0));
    return {...residency,...admission,
      denied:this.decodedDenied,observedPostDecodePeakBytes:this.observedPostDecodePeakBytes,limits:this.decodedLimits??null};
  }
  private admitDecoded(candidate:DecodedContainerFootprint,candidateEncodedBytes?:number):boolean{
    const entries=[...this.loaded.values()];
    const measure=()=>summarizeDecodedContainers(entries.map(e=>e.decodedFootprint).concat(candidate));
    let measured=measure();
    this.observedPostDecodePeakBytes=Math.max(this.observedPostDecodePeakBytes,measured.gpuEstimatedBytes);
    if(!this.decodedLimits)return true;
    const unknownEncodedBytes=Math.max(this.decodedLimits.gpuEstimatedBytes,this.decodedLimits.retainedBufferBytes);
    const estimate=()=>estimateDecodedAdmission(measured,entries.filter(e=>!e.decodedFootprint?.complete).map(e=>e.byteLength??0)
      .concat(candidate.complete?[]:[candidateEncodedBytes??unknownEncodedBytes]));
    let admission=estimate();
    const fits=()=>admission.gpuEstimatedBytes<=this.decodedLimits!.gpuEstimatedBytes&&admission.retainedBufferBytes<=this.decodedLimits!.retainedBufferBytes;
    if(fits())return true;
    // Do not evict idle assets when the new resource alone cannot fit.
    const alone=summarizeDecodedContainers([candidate]);
    const aloneAdmission=estimateDecodedAdmission(alone,candidate.complete?[]:[candidateEncodedBytes??unknownEncodedBytes]);
    if(aloneAdmission.gpuEstimatedBytes>this.decodedLimits.gpuEstimatedBytes||aloneAdmission.retainedBufferBytes>this.decodedLimits.retainedBufferBytes){this.decodedDenied++;return false}
    const idle=[...this.loaded.keys()].filter(id=>!this.pending.has(id)&&(this.leases.get(id)??0)===0&&(this.instances.get(id)?.size??0)===0)
      .sort((a,b)=>(this.lastUsed.get(a)??0)-(this.lastUsed.get(b)??0));
    for(const id of idle){
      const e=this.loaded.get(id)!;this.unload(e.resourceKey??{assetId:e.assetId,revision:e.revision,level:e.level,uri:e.uri});
      measured=measure();admission=estimate();if(fits())return true;
    }
    this.decodedDenied++;return false;
  }

  /** Keep a small byte-bounded hot set; never evict leased or instanced containers. */
  private trimIdle(): void {
    // Unleased resources include pending and instanced assets, so this is
    // a conservative upper bound on eligible idle resources. The old LRU
    // and exact eligibility test remain unchanged when either cap may fail.
    if(this.loaded.size-this.leasedCount<=this.maxIdleContainers&&this.unleasedBytes<=this.maxIdleBytes)return;
    const idle = [...this.loaded.keys()].filter((id) => !this.pending.has(id)&&(this.leases.get(id) ?? 0) === 0
      && (this.instances.get(id)?.size ?? 0) === 0)
      .sort((a, b) => (this.lastUsed.get(a) ?? 0) - (this.lastUsed.get(b) ?? 0));
    let idleBytes = idle.reduce((n, id) => n + (this.loaded.get(id)?.byteLength ?? 0), 0);
    while (idle.length > this.maxIdleContainers || idleBytes > this.maxIdleBytes) {
      const id = idle.shift()!;
      const entry = this.loaded.get(id);
      if (entry) {
        this.unload(entry.resourceKey ?? { assetId: entry.assetId, revision: entry.revision, level: entry.level, uri: entry.uri });
        idleBytes -= entry.byteLength ?? 0;
      }
    }
  }

  /** Destroy one instantiated visual entity and forget it. */
  disposeInstance(entry: LoadedContainer, entity: Entity): void {
    const set = this.instances.get(entry.key);
    if (set?.delete(entity)) { this.instanceCount--; entity.destroy(); this.recordResidencyEvent('instance-disposed'); }
  }

  /** Remove an asset and free its GPU resource. Refused while leased/instanced. */
  unload(key: LoadKey): boolean {
    const id = loadKeyOf(key);
    const entry = this.loaded.get(id);
    if (!entry) return false;
    if ((this.leases.get(id) ?? 0) > 0) return false;
    const live = this.instances.get(id);
    if (live && live.size > 0) return false;
    this.instances.delete(id);
    this.app.assets.remove(entry.asset);
    entry.asset.unload();
    this.loaded.delete(id);
    this.encodedBytes-=entry.byteLength??0;
    this.unleasedBytes-=entry.byteLength??0;
    if(entry.byteLength===undefined)this.unknownSizes--;
    this.leases.delete(id);
    this.lastUsed.delete(id);
    this.pending.delete(id);
    this.recordResidencyEvent('unloaded');
    return true;
  }

  get registry(): AssetRegistry { return this.app.assets; }

  /** Cancel all in-flight loads and release everything owned by this registry. */
  clear(): void {
    this.nextGeneration();
    for (const id of [...this.loaded.keys()]) {
      const entry = this.loaded.get(id)!;
      // clear() is the registry owner's final teardown, unlike unload():
      // active domain leases are being torn down with this owner. Drop pins
      // first so unload actually removes the Asset and its live instances.
      this.setLeaseCount(id, 0);
      for(const entity of this.instances.get(id)??[])this.disposeInstance(entry,entity);
      this.unload(entry.resourceKey ?? { assetId: entry.assetId, revision: entry.revision, level: entry.level, uri: entry.uri });
    }
    this.loaded.clear();
    this.pending.clear();
    this.leases.clear();
    this.instances.clear();
    this.lastUsed.clear();
    this.encodedBytes=0;this.unleasedBytes=0;this.unknownSizes=0;this.leasedCount=0;this.leaseRefs=0;this.instanceCount=0;
  }
}

/**
 * Semantic root layout required by the asset contract:
 *   semanticRoot (stable id) ─┬─ visual  (container instance, replaceable)
 *                             ├─ collider (from sidecar, never guessed from mesh)
 *                             └─ effect   (continuous visuals, optional)
 * Only `visual` is rebuilt on LOD change; semanticRoot id never changes.
 */
export function createSemanticRoot(name: string): { root: Entity; visual: Entity; collider: Entity; effect: Entity } {
  const root = new Entity(name);
  const visual = new Entity(`${name}:visual`);
  const collider = new Entity(`${name}:collider`);
  const effect = new Entity(`${name}:effect`);
  root.addChild(visual);
  root.addChild(collider);
  root.addChild(effect);
  return { root, visual, collider, effect };
}
