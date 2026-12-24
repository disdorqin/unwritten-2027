import {D19_LANDING_DECK_PIN,D19_LANDING_GEAR_PIN,D19_LANDING_RAMP_PIN,d19LandingProviders,d19FoldTransform,d19ClosedHatchProvider,type D19LandingSource} from '../../../shared/world-v4/space/d19-landing-source';
import {d19MovingProvider,d19MovingTransforms,type D19MotionPose} from '../../../shared/world-v4/space/d09-dynamic-berth-source';
import type {D09Verified} from '../../../shared/world-v4/space/d09-hatch-geometry';
import type {D09ExpeditionVerified} from '../../../shared/world-v4/space/d09-expedition-support';
import type {X01PrelaunchFrame} from '../../../shared/world-v4/space/x01-prelaunch-wire';
import {D19_THRESHOLD_ASSET,D19_THRESHOLD_INSTANCE,D19_THRESHOLD_SUPPORT,D19_THRESHOLD_VISUAL} from '../../../shared/world-v4/space/d19-threshold-source';
import {SidecarReadAhead,observedSlowSidecar} from '../assets/sidecar-read-ahead';
import {d09MobileAtomicMountLimit,isD09NativeAsset} from '../assets/d07-service-ao';
import {decodedContainerMountWeight} from '../assets/decoded-residency';
/**
 * A-R01/R02: the ONLY seam B/C/D content uses to enter the 4.0 runtime.
 *
 * This is a REAL asynchronous mount state machine — not a CLI counter. A chunk
 * reaches `mounted` only after: container resolved -> semantic root instantiated
 * -> ENH transform applied -> required collision sidecar resolved + registered.
 * Anything unresolved/broken is `blocked` and grants NO walkable support.
 *
 * Atomicity: build the new tier entirely off-scene; only when every gate passes
 * do we swap the scene children + support colliders in one synchronous step.
 * On failure/cancel the old tier stays mounted and the staged tier is destroyed.
 *
 * Coordinates (A-R01): chunk/asset/instance arrays are authoritative E/N/H
 * [east,north,height] (indices 0/1/2). Render is X=E,Y=H,Z=-N. Collision
 * sidecars are raw THREE [x,y,z] and are converted once in collision-sidecar.ts.
 */
import { Entity, type Application } from 'playcanvas';
import { chunkBoundsToFootprint, enToRender, quatToRender } from '../../../shared/world-v4/coordinates';
import type { Bounds, DomainPortalSpec, Quat, Transform, Vec3 } from '../../../shared/world-v4/schema';
import { ChunkStreamPlanner, type ResidencyPlan } from './streaming';
import {westLipGroundStep} from './west-lip-fence';
import { SupportIndex, type SupportCollider, type SupportSurfaceProvider } from '../physics/support';
import { isUnresolvedUri, parseCollisionSidecar, toSupportCollidersCooperative, type CollisionSidecar, type ResolvedSupport } from '../physics/collision-sidecar';
import { ContainerRegistry, createSemanticRoot, LoadCancelledError, loadKeyOf,
  type LoadedContainer, type LoadKey } from '../assets/registry';
import type { DomainPortalBinding } from './domain-portal-transfer';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {decodeBase64Bytes} from '../assets/decode-base64-bytes';
import {stageStaticInstancing,type InstancingLease,type InstancingStats} from '../rendering/static-instancing';
import {bindPinnedQ2Clusters,retirePinnedTavernDetachedDraws,withPinnedQ2Verification,type PinnedQ2Lease} from '../rendering/q2-pinned-clusters';
import {WorldPartitionIndex,type PartitionManifest} from './world-partition';
import {WorksetBudget,type WorksetBudgetLimits,type WorksetReservation,type WorksetResource} from './workset-budget';
import {createHlodLease,validHlodHash,validHlodUri,type HlodGroup,type HlodLease,type OwnedHlodLease} from '../rendering/static-hlod';
import {bindStaticLightmap,validateLightmapSpec,type LightmapGroup,type LightmapLease,type BoundLightmap} from '../rendering/static-lightmap';
import {validateDynamicBlocker,type DynamicBlockerSpec,type DynamicBlockerState,type DynamicBlockerBinding} from './dynamic-blocker';

export interface CompiledAsset {
  assetId: string;
  kind: string;
  revision: string;
  visual: { lods: Array<{ level: number; uri: string; byteLength?: number; sha256?: string }>; materialFamily: string; bounds?: Bounds; basis?: 'ENH' };
  collision: { uri: string; supportRequired: boolean; sha256?: string; byteLength?: number };
  anchors?: Array<{ id: string; position: Vec3 }>;
  stateBinding?: string;
}
export interface CompiledInstance {
  instanceId: string;
  assetId: string;
  domainId: string;
  chunkId: string;
  transform: Transform;
  roomId?: string;
  layerId?: string;
  stateBinding?: string;
}
export interface CompiledChunk {
  chunkId: string;
  domainId: string;
  /** Registry-local collision resource root, retained per indexed chunk. */
  sidecarBaseUrl?: string | null;
  bounds: Bounds;
  frameId?: string;
  roomId?: string;
  layerId?: string;
  portals?: DomainPortalSpec[];
  assets?: CompiledAsset[];
  assetIds?: string[];
  instances: CompiledInstance[];
}
export interface CompiledRegistry {
  schemaVersion: number;
  domainId: string;
  chunks: CompiledChunk[];
  sharedAssets?: Record<string, CompiledAsset>;
  sharedAssetDigests?: Record<string, string>;
  sidecarBaseUrl?: string | null;
}

export interface DomainSpatialScope { frameId?: string; roomId?: string; layerId?: string }

export type ChunkState = 'indexed' | 'loading' | 'mounted' | 'blocked' | 'failed' | 'unloaded';

export interface ChunkRuntime {
  chunkId: string;
  domainId: string;
  state: ChunkState;
  /** Structural counts come from the manifest; runtime counts are real scene facts. */
  structural: { assets: number; instances: number };
  runtime: { sceneEntities: number; colliders: number; blockers: number; lod: number };
  blocked: string[];
  error?: string;
}

export interface DomainLoadReport {
  domainId: string;
  structural: { chunks: number; assets: number; instances: number };
  runtime: { chunks: number; sceneEntities: number; colliders: number };
  blocked: string[];
  chunks: ChunkRuntime[];
}

export interface DomainLoaderDeps {
  /** A/B only; defaults to original serial I/O. */
  enableWestSidecarReadAhead?:boolean;
  app: Application;
  planner: ChunkStreamPlanner;
  support: SupportIndex;
  containers: ContainerRegistry;
  assetBaseUrl: string;
  /** Startup-critical chunks must commit all V/S or roll back and retry. */
  requireCompleteChunks?: ReadonlySet<string>;
  /** Maximum wall time of a complete critical V/S attempt. */
  criticalMountTimeoutMs?:number;
  /** Concurrent independent chunk transactions; each keeps its own V/S atomic commit. */
  maxConcurrentChunkMounts?: number;
  /** Opt-in detached transactions for non-current streaming work. */
  backgroundNonProtectedMounts?: boolean;
  /** Pinned decoded front grid. Lease and retire its S atomically with its original V. */
  sourceGridSurfaces?:ReadonlyMap<string,SupportSurfaceProvider>;
  /** Optional independent relative URI base for collision/S resources. */
  sidecarBaseUrl?: string;
  /** Fetch a sidecar by manifest URI; injected for tests / custom transports. */
  fetchSidecar?: (uri: string, baseUrl?: string, signal?: AbortSignal) => Promise<unknown>;
  /** Integrity-pinned packages must supply raw bytes, not reserialized JSON. */
  fetchSidecarBytes?: (uri: string, baseUrl?: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
  /** Highest visual LOD level we are willing to build (default 2). */
  maxLod?: number;
  /** Explicit candidate opt-in until hardware/pixel parity admission. */
  enableStaticInstancing?: boolean;
  /** Only exact reviewed source GLBs; disabled until host selects this quality-preserving adapter. */
  enablePinnedQ2Clusters?: boolean;
  /** Explicit preselected static replacement member IDs excluded from instance clusters. */
  preferStaticReplacementMembers?:readonly string[];
  /** Optional encoded V/S + speculative admission limits for pinned content. */
  worksetBudget?: WorksetBudgetLimits;
  /** Exact independently reviewed GLB closures; legacy unmatched assets retain their existing policy. */
  visualDependencies?:ReadonlyMap<string,readonly VerifiedVisualPin[]>;
  /** Explicit cap on added native RGBA16F offline lightmap allocations. */
  maxLightmapTextureBytes?:number;
  /** Yield when staging a large chunk so scene commits are bounded per frame. */
  maxInstancesPerFrame?: number;
  yieldFrame?: () => Promise<void>;
  /** Optional frame-budgeted PlayCanvas entity instantiation stage. */
  scheduleVisualInstance?: (task: { id: string; priority: number; bytes: number; estimatedMs: number;
    maxAtomicBytes?:number;signal: AbortSignal; run: () => Entity }) => Promise<Entity>;
  /** Actual runtime identity context; bumped on decoder/backend/device generation changes. */
  resourceIdentity?: () => Pick<LoadKey, 'decoderGeneration' | 'backendGeneration' | 'deviceGeneration'>;
}

export interface PreparedWorkset {
  readonly chunkIds: readonly string[];
  /** Read actual currently registered V/S, not a predicted or authorized landing. */
  ready(): boolean;
  query(foot: {domainId: string; east: number; north: number; height: number}): boolean;
  /** Commit only the resource reservation; never grant player authority. */
  commit(foot: {domainId: string; east: number; north: number; height: number}): boolean;
  /** Before commit, roll back newly mounted resources. After commit, unpin for normal streaming. */
  release(): void;
}

export interface DomainStreamRequest {
  activeDomains?: ReadonlySet<string>;
  /** Current/predicted E/N/H feet plus optional canonical frame/room/layer scope. */
  domainFeet?: ReadonlyMap<string, { east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }>;
  predictedFeet?: ReadonlyArray<{ domainId: string; east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }>;
  protectedChunkIds?: ReadonlySet<string>;
  /** Local, failed unmounted optional scenery may be held back until its host re-arms it. */
  suspendedUnreadyChunkIds?: ReadonlySet<string>;
  /** Explicit adjoining scenery only; lower priority, never an active gameplay domain. */
  scenicNeighbors?: ReadonlyArray<{chunkId:string;domainId:string;foot:{east:number;north:number;height?:number}}>;
  /** Prefer one already-desired scenic chunk, below all required foot coverage. */
  firstBackgroundChunkId?: string;
}

interface StagedTier {
  chunkId: string;
  lod: number;
  roots: Entity[];
  entities: Entity[];
  colliders: SupportCollider[];
  /** Computed once at staging; dynamic blockers keep the same non-walkable topology. */
  walkableColliderCount: number;
  supportSurfaces: SupportSurfaceProvider[];
  walkableSurfaceCount: number;
  surfaceLeases: Array<() => void>;
  instancing?: InstancingLease;
  pinnedQ2?: PinnedQ2Lease[];
  reservation?: WorksetReservation;
  hlod?: Map<string,OwnedHlodLease>;
  hlodPending?: Map<string,AbortController>;
  loads: Array<{ key: Parameters<ContainerRegistry['load']>[0]; entry: LoadedContainer; visual: Entity }>;
}

interface SidecarCacheEntry {
  promise: Promise<CollisionSidecar>;
  /** A pending fetch is owned by its current consumers, not by the cache. */
  settled: boolean;
  controller: AbortController;
  consumers: number;
}

const MAX_RESOLVED_SIDECAR_CACHE_ENTRIES = 64;

interface DynamicBlockerRecord {
 spec:DynamicBlockerSpec;
 state:DynamicBlockerState;
 revision:number;
 colliders:SupportCollider[];
 poses:Record<'open'|'closed',SupportCollider[]>;
}
type VisualVariants = {near:CompiledInstance[];far:CompiledInstance[]};
interface ChunkSlot {
  visualVariants?: VisualVariants;
  chunk: CompiledChunk & { assets: CompiledAsset[] };
  state: ChunkState;
  mounted?: StagedTier;
  inFlight?: AbortController;
  generation: number;
  blocked: string[];
  error?: string;
  lastLod: number;
  retryAfterMs: number;
  dynamicBlockers?:Map<string,DynamicBlockerRecord>;
}

function joinUrl(base: string, uri: string): string {
  // C/D canonical assets may be served from the project-root public namespace
  // (e.g. `/models/world-v4/...`). Do not silently relocate those into the
  // legacy asset base; ordinary legacy relative URIs remain base-relative.
  if (uri.startsWith('/')) return uri;
  return `${base.replace(/\/$/, '')}/${uri.replace(/^\//, '')}`;
}

function versionedResourceUrl(uri: string, contentHash?: string): string {
  if (!contentHash || !/^[a-f\d]{64}$/i.test(contentHash)) return uri;
  const hashAt = uri.indexOf('#');
  const resource = hashAt < 0 ? uri : uri.slice(0, hashAt);
  const fragment = hashAt < 0 ? '' : uri.slice(hashAt);
  const queryAt = resource.indexOf('?');
  const path = queryAt < 0 ? resource : resource.slice(0, queryAt);
  const query = new URLSearchParams(queryAt < 0 ? '' : resource.slice(queryAt + 1));
  query.set('v', contentHash.toLowerCase());
  return `${path}?${query.toString()}${fragment}`;
}

function stableRecord(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableRecord).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableRecord(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Tier -> desired visual LOD. Near is always full detail. */
function tierToLod(tier: ResidencyPlan['tier'], maxLod: number): number {
  if (tier === 'near') return 0;
  if (tier === 'middle') return Math.min(1, maxLod);
  return Math.min(2, maxLod);
}

/**
 * DomainLoader indexes registries (cheap) and mounts tiers on demand (expensive).
 * All mutating operations are serialized per chunk by `generation` + `inFlight`.
 */
export class DomainLoader {
  private readonly slots = new Map<string, ChunkSlot>();
  private readonly mountStageSamples: Array<{ chunkId: string; stage: 'mount-start' | 'support-ready' | 'tier-build-ready' | 'scene-commit'; atMs: number; elapsedMs: number }> = [];
  /** Bounded wall-clock markers; support-ready includes fetch/parse/transform, scene-commit is synchronous publication. */
  get mountStageHistory() { return this.mountStageSamples.map(sample => ({ ...sample })); }
  private recordMountStage(chunkId: string, stage: 'mount-start' | 'support-ready' | 'tier-build-ready' | 'scene-commit', startedAt: number) {
    const atMs = performance.now();
    this.mountStageSamples.push({ chunkId, stage, atMs, elapsedMs: Math.max(0, atMs - startedAt) });
    if (this.mountStageSamples.length > 512) this.mountStageSamples.splice(0, this.mountStageSamples.length - 512);
  }
  private readonly portalMetadataRevisions = new Map<string,number>();
  /** Changes only when authored portals are actually indexed, not per frame. */
  portalMetadataRevision(domainId:string):number{return this.portalMetadataRevisions.get(domainId)??0;}
  private readonly admittedVisualPins = new Map<string,readonly VerifiedVisualPin[]>();
  private readonly admittedSourceGrids = new Map<string,SupportSurfaceProvider>();
  private readonly partition = new WorldPartitionIndex();
  private readonly worksetBudget?:WorksetBudget;
  // Ordinary legacy intake has no global encoded workset budget. Bound its
  // small visual-only companions independently, without altering world LOD.
  private readonly scopedVisualBudget=new WorksetBudget({visualBytes:256*1024,supportBytes:0,predictedBytes:0,predictedChunks:0});
  private lightmapTextureBytes=0;
  private readonly preferredReplacementMembers:ReadonlySet<string>;
  get lightmapDecodedTextureBytes(){return this.lightmapTextureBytes}
  private readonly indexedAssetDigests = new Map<string, string>();
  private readonly maxLod: number;
  private visualScale=1;
  private readonly mobileCoarseable=new WeakSet<ChunkSlot>();
  get visualLodDistanceScale(){return this.visualScale}
  set visualLodDistanceScale(scale:number){
    if(!Number.isFinite(scale)||scale<=0||scale>1)throw RangeError('invalid visual LOD distance scale');
    this.visualScale=scale;
  }
  private readonly maxInstancesPerFrame: number;
  private readonly maxConcurrentChunkMounts: number;
  private readonly backgroundNonProtectedMounts: boolean;
  private readonly fetchSidecar: (uri: string, baseUrl?: string, signal?: AbortSignal) => Promise<unknown>;
  private readonly sidecarCache = new Map<string, SidecarCacheEntry>();
  private readonly defaultSidecarBaseUrl: string;
  private readonly sceneRoot: Entity;
  /** Only gates owned by this loader may be replaced/removed by a stream tick. */
  private readonly traversalGateIds = new Set<string>();
  private domainGeneration = 0;
  private readonly preparingChunks = new Map<string, symbol>();
  private readonly worksetReleases = new Map<symbol, () => void>();
  private readonly worksetCompanions=new WeakMap<PreparedWorkset,Set<()=>void>>();
  private readonly scopedCompanions=new Map<string,Set<()=>void>>();
  private updateInFlight?: Promise<DomainLoadReport>;
  private readonly pendingMounts = new Set<ChunkSlot>();
  private visualRecovery?: {controller:AbortController;promise:Promise<ChunkRuntime[]>};

  constructor(private readonly deps: DomainLoaderDeps) {
    this.maxLod = deps.maxLod ?? 2;
    this.preferredReplacementMembers=new Set(deps.preferStaticReplacementMembers??[]);
    this.worksetBudget=deps.worksetBudget?new WorksetBudget(deps.worksetBudget):undefined;
    if(deps.maxLightmapTextureBytes!==undefined&&(!Number.isSafeInteger(deps.maxLightmapTextureBytes)||deps.maxLightmapTextureBytes<0))throw Error('invalid lightmap texture budget');
    this.maxInstancesPerFrame = Math.max(1, Math.floor(deps.maxInstancesPerFrame ?? 4));
    this.maxConcurrentChunkMounts = deps.maxConcurrentChunkMounts ?? 1;
    if (!Number.isSafeInteger(this.maxConcurrentChunkMounts) || this.maxConcurrentChunkMounts < 1 || this.maxConcurrentChunkMounts > 4)
      throw new RangeError('maxConcurrentChunkMounts must be 1..4');
    this.backgroundNonProtectedMounts = deps.backgroundNonProtectedMounts ?? false;
    this.sceneRoot = deps.app.root;
    this.defaultSidecarBaseUrl = deps.sidecarBaseUrl ?? deps.assetBaseUrl;
    this.fetchSidecar = deps.fetchSidecar ?? (async (uri, baseUrl, signal) => {
      const res = await fetch(joinUrl(baseUrl ?? this.defaultSidecarBaseUrl, uri), { signal });
      if (!res.ok) throw new Error(`sidecar fetch ${uri} -> HTTP ${res.status}`);
      return res.json();
    });
  }

  /** Admit caller-verified resource metadata with the registry in one synchronous
   * operation. The actual V/S loaders still verify bytes; indexing grants no
   * mount, traversal or server authority. Keep existing legacy callers intact. */
  indexVerifiedSelection(selection:{registry:CompiledRegistry;visualDependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>;sourceGridSurfaces?:ReadonlyMap<string,SupportSurfaceProvider>}):void {
    this.indexVerifiedInternal(selection);
  }
  /** Verified decorative alternatives own V only. Their empty S is checked before
   * admission; they must never create a traversal gate or certify a player foot. */
  async indexVerifiedVisualAlternatives(selection:{registry:CompiledRegistry;visualDependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>;variants:ReadonlyMap<string,VisualVariants>},signal:AbortSignal=new AbortController().signal):Promise<void>{
    const registry=structuredClone(selection.registry),variants=new Map([...selection.variants].map(([id,v])=>[id,structuredClone(v)]));
    const assets=Object.values(registry.sharedAssets??{});
    if(!assets.length||variants.size!==registry.chunks.length)throw Error('invalid decorative selection');
    for(const c of registry.chunks){
      const v=variants.get(c.chunkId),union=new Map(c.instances.map(i=>[i.instanceId,i]));
      if(!v||c.assets||c.portals?.length||c.instances.some(i=>i.stateBinding)||union.size!==c.instances.length)throw Error('invalid decorative chunk '+c.chunkId);
      const used=new Set<string>();
      for(const rows of [v.near,v.far]){
        const ids=new Set<string>();
        for(const i of rows){if(ids.has(i.instanceId)||stableRecord(union.get(i.instanceId))!==stableRecord(i))throw Error('invalid decorative variant '+i.instanceId);ids.add(i.instanceId);used.add(i.instanceId);}
      }
      if(used.size!==union.size)throw Error('incomplete decorative alternatives '+c.chunkId);
    }
    for(const a of assets){
      signal.throwIfAborted();
      if(!['fixed-static','repeated-static'].includes(a.kind)||a.stateBinding||a.anchors?.length||a.collision.supportRequired!==false||!/^\/models\/[a-zA-Z0-9_./-]+$/.test(a.collision.uri)||a.collision.uri.split('/').some(p=>p==='.'||p==='..'))throw Error('invalid decorative asset '+a.assetId);
      const s=parseCollisionSidecar(await this.fetchVerifiedSidecar(a.collision,this.defaultSidecarBaseUrl,signal),a.assetId);
      if(s.floors.length||s.colliders.length||s.surfaces?.length||s.obstacles?.length)throw Error('decorative S not empty '+a.assetId);
    }
    signal.throwIfAborted();
    this.indexVerifiedInternal({registry,visualDependencies:selection.visualDependencies},variants);
  }
  private tierChunk(slot:ChunkSlot,lod:number){return slot.visualVariants?{...slot.chunk,instances:lod>=2?slot.visualVariants.far:slot.visualVariants.near}:slot.chunk;}
  private indexVerifiedInternal(selection:{
    registry:CompiledRegistry;
    visualDependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>;
    sourceGridSurfaces?:ReadonlyMap<string,SupportSurfaceProvider>;
  },variants?:ReadonlyMap<string,VisualVariants>):void {
    const {registry,visualDependencies,sourceGridSurfaces}=selection;
    const safePin=(p:VerifiedVisualPin)=>/^\/models\/[a-zA-Z0-9_./-]+$/.test(p.uri)&&!p.uri.split('/').some(s=>s==='.'||s==='..')&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&p.bytes>0;
    const signature=(pins:readonly VerifiedVisualPin[])=>stableRecord(pins.map(p=>[p.uri,p.sha256,p.bytes]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    const visual=new Map<string,readonly VerifiedVisualPin[]>(),grids=new Map<string,SupportSurfaceProvider>();
    const assets=new Map(Object.entries(registry.sharedAssets??{}));
    for(const c of registry.chunks)for(const a of c.assets??[]){
      const prior=assets.get(a.assetId);
      if(prior&&prior!==a&&stableRecord(prior)!==stableRecord(a))throw Error('conflicting selection asset '+a.assetId);
      assets.set(a.assetId,a);
    }
    // A shared prototype can occur thousands of times. Validate and freeze each
    // distinct V closure once per transaction, but check every LOD primary pin.
    const primaryPins=new Map<string,VerifiedVisualPin>();
    const usedGrid=new Set<string>();
    for(const c of registry.chunks){
      const ids=new Set(c.assetIds??c.assets?.map(a=>a.assetId)??[]),instances=new Set<string>();
      for(const i of c.instances){
        if(!i.instanceId||instances.has(i.instanceId)||i.chunkId!==c.chunkId||i.domainId!==c.domainId||!ids.has(i.assetId))throw Error('invalid selection placement '+i.instanceId);
        instances.add(i.instanceId);
        const a=assets.get(i.assetId);
        if(!a)throw Error('missing selection asset '+i.assetId);
        for(const lod of a.visual.lods){
          let primary=primaryPins.get(lod.uri);
          if(!primary){
            const existing=this.visualPins(lod.uri),pins=visualDependencies.get(lod.uri)??existing;
            if(!pins?.length||new Set(pins.map(p=>p.uri)).size!==pins.length||pins.some(p=>!safePin(p)))throw Error('invalid selection V closure '+lod.uri);
            primary=pins.find(p=>p.uri===lod.uri);
            if(!primary||primary.sha256!==lod.sha256||primary.bytes!==lod.byteLength)throw Error('invalid selection V closure '+lod.uri);
            if(existing&&existing!==pins&&signature(existing)!==signature(pins))throw Error('conflicting selection V closure '+lod.uri);
            primaryPins.set(lod.uri,primary);
            visual.set(lod.uri,Object.freeze(pins.map(p=>Object.freeze({...p}))));
          }
          if(primary.sha256!==lod.sha256||primary.bytes!==lod.byteLength)throw Error('invalid selection V closure '+lod.uri);
        }
        if(a.collision.uri.startsWith('source-grid://')){
          const existing=this.sourceGrid(c.chunkId),s=sourceGridSurfaces?.get(c.chunkId)??existing;
          if(!s||a.collision.uri!=='source-grid://'+c.chunkId||s.chunkId!==c.chunkId||s.domainId!==c.domainId||s.instanceId!==i.instanceId||!this.validSourceResource(s)||a.collision.supportRequired&&s.obstacleOnly||existing&&existing!==s)throw Error('invalid selection source grid '+c.chunkId);
          usedGrid.add(c.chunkId);grids.set(c.chunkId,s);
        }else if(!isUnresolvedUri(a.collision.uri)&&(!a.collision.sha256||!/^[a-f0-9]{64}$/.test(a.collision.sha256)||!Number.isSafeInteger(a.collision.byteLength)||a.collision.byteLength!<=0)){
          throw Error('invalid selection S pin '+a.assetId);
        }
      }
    }
    for(const uri of visualDependencies.keys())if(!primaryPins.has(uri))throw Error('unreferenced selection V '+uri);
    for(const id of sourceGridSurfaces?.keys()??[])if(!usedGrid.has(id))throw Error('unreferenced selection source grid '+id);
    // index() preflights every identity and bounds before changing the planner.
    // Publish validated overlays only after it succeeds.
    this.indexInternal(registry,variants);
    for(const [uri,pins] of visual)this.admittedVisualPins.set(uri,pins);
    for(const [id,s] of grids)this.admittedSourceGrids.set(id,s);
    // Only verified, cheaper static geometry. Unpinned/mixed/dynamic chunks and
    // semantically distinct near/far instance sets retain their original policy.
    for(const c of registry.chunks){
      const slot=this.slots.get(c.chunkId)!;
      if(!slot.visualVariants&&slot.chunk.assets.length&&slot.chunk.assets.every(a=>{
        const mid=a.visual.lods.find(l=>l.level===1),far=a.visual.lods.find(l=>l.level===2);
        return a.kind==='static'&&mid&&far&&far.sha256!==mid.sha256&&far.byteLength!<mid.byteLength!;
      }))this.mobileCoarseable.add(slot);
    }
  }
  private visualPins(uri:string){return this.admittedVisualPins.get(uri)??this.deps.visualDependencies?.get(uri)}
  private sourceGrid(id:string){return this.admittedSourceGrids.get(id)??this.deps.sourceGridSurfaces?.get(id)}

  /** Index a compiled registry. NO network, NO scene mutation. */
  index(registry: CompiledRegistry): void {this.indexInternal(registry);}
  private indexInternal(registry:CompiledRegistry,variants?:ReadonlyMap<string,VisualVariants>):void {
    if (registry.schemaVersion !== 1) throw new Error(`unsupported registry schema ${registry.schemaVersion}`);
    const shared = new Map(Object.entries(registry.sharedAssets ?? {}));
    const footprint = (chunk: CompiledChunk) => chunkBoundsToFootprint(chunk.bounds);
    const indexedAssets = new Map<string, CompiledAsset>();
    const indexedPortalOwners = new Map<string, string>();
    for (const slot of this.slots.values()) {
      for (const asset of slot.chunk.assets) indexedAssets.set(asset.assetId, asset);
      for (const portal of slot.chunk.portals ?? []) indexedPortalOwners.set(portal.id, slot.chunk.chunkId);
    }
    const additions: Array<CompiledChunk & { assets: CompiledAsset[] }> = [];
    const seenChunkIds = new Set<string>();
    const incomingDigests = new Map(Object.entries(registry.sharedAssetDigests ?? {}));
    for (const [assetId, digest] of incomingDigests) {
      if (!/^[a-f\d]{64}$/i.test(digest)) throw new Error(`invalid shared asset digest ${assetId}`);
      const prior = this.indexedAssetDigests.get(assetId);
      if (prior && prior !== digest) throw new Error(`conflicting indexed dependency digest ${assetId}`);
    }
    for (const rawChunk of registry.chunks) {
      if (seenChunkIds.has(rawChunk.chunkId)) throw new Error(`duplicate chunk id in registry ${rawChunk.chunkId}`);
      seenChunkIds.add(rawChunk.chunkId);
      for (const asset of rawChunk.assets ?? []) {
        const prior = shared.get(asset.assetId);
        if (prior && prior !== asset && stableRecord(prior) !== stableRecord(asset)) throw new Error(`conflicting shared asset ${asset.assetId}`);
        shared.set(asset.assetId, asset);
      }
      const assets = rawChunk.assetIds
        ? rawChunk.assetIds.map((assetId) => {
          const asset = shared.get(assetId);
          if (!asset) throw new Error(`chunk ${rawChunk.chunkId} references missing shared asset ${assetId}`);
          return asset;
        })
        : rawChunk.assets ?? [];
      const chunk = { ...rawChunk, assets,
        sidecarBaseUrl: registry.sidecarBaseUrl ?? this.deps.sidecarBaseUrl ?? this.deps.assetBaseUrl };
      for (const portal of chunk.portals ?? []) {
        const ownerChunkId = indexedPortalOwners.get(portal.id);
        if (ownerChunkId && ownerChunkId !== chunk.chunkId) {
          throw new Error(`conflicting indexed portal id ${portal.id}`);
        }
        indexedPortalOwners.set(portal.id, chunk.chunkId);
      }
      for (const asset of assets) {
        // Non-standard donor geometry basis must be explicitly pinned; the
        // ordinary glTF convention remains Y-up. S and root transforms stay ENH.
        if(asset.visual.basis!==undefined&&(asset.visual.basis!=='ENH'||asset.visual.lods.some(l=>!l.sha256||!/^[a-f0-9]{64}$/.test(l.sha256)||!l.byteLength)))throw Error('invalid pinned visual basis '+asset.assetId);
        const prior = indexedAssets.get(asset.assetId);
        if (prior && prior !== asset && stableRecord(prior) !== stableRecord(asset)) {
          throw new Error(`conflicting indexed asset ${asset.assetId}`);
        }
        indexedAssets.set(asset.assetId, asset);
        const indexedDigest = this.indexedAssetDigests.get(asset.assetId);
        if (indexedDigest && !incomingDigests.has(asset.assetId)) {
          throw new Error(`missing indexed dependency digest ${asset.assetId}`);
        }
      }
      const existing = this.slots.get(chunk.chunkId);
      if (existing) {
        if (stableRecord(existing.chunk) !== stableRecord(chunk)||stableRecord(existing.visualVariants)!==stableRecord(variants?.get(chunk.chunkId))) {
          throw new Error(`conflicting indexed chunk id ${chunk.chunkId}`);
        }
        continue; // exact re-index is idempotent; changed contents are not.
      }
      additions.push(chunk);
    }

    const plannerIds = new Set(this.deps.planner.list().map((chunk) => JSON.stringify([chunk.owner, chunk.id])));
    for (const chunk of additions) {
      if (!chunk.domainId || !chunk.chunkId) throw new Error('compiled chunk requires domainId/chunkId');
      if (chunk.bounds.min.length!==3||chunk.bounds.max.length!==3||![...chunk.bounds.min,...chunk.bounds.max].every(Number.isFinite) || chunk.bounds.min.some((v,i)=>v>chunk.bounds.max[i]!)) throw new Error(`invalid chunk bounds ${chunk.chunkId}`);
      // DomainLoader owns planner entries for its chunks. Detect a collision
      // before registering any part of a batch; ChunkRegistry.register is
      // intentionally strict and would otherwise throw after earlier entries
      // had already mutated the shared planner.
      if (plannerIds.has(JSON.stringify([chunk.domainId, chunk.chunkId]))) {
        throw new Error(`conflicting planner chunk identity ${chunk.domainId}/${chunk.chunkId}`);
      }
    }

    // Do not mutate planner/slots until every duplicate ID and shared
    // definition in this registry has passed the identity preflight.
    for (const chunk of additions) {
      this.deps.planner.register({
        owner: chunk.domainId,
        id: chunk.chunkId,
        revision: 'compiled',
        ...footprint(chunk),
        bottomH: chunk.bounds.min[2], topH: chunk.bounds.max[2],
        frameId: chunk.frameId, roomId: chunk.roomId, layerId: chunk.layerId,
        staticGeometry: chunk.assets.every((a) => a.kind !== 'dynamic-interactive'),
        // Residency pinning belongs to the active streaming workset; a
        // resolved sidecar must not pin every inactive world chunk forever.
        coverageRequired: false,
      });
      const visualVariants=variants?.get(chunk.chunkId);
      if(!visualVariants)this.partition.registerChunk(chunk);
      this.slots.set(chunk.chunkId, {
        chunk,visualVariants, state: 'indexed', generation: 0, blocked: [], lastLod: -1, retryAfterMs: 0,
      });
    }
    for (const [assetId, digest] of incomingDigests) this.indexedAssetDigests.set(assetId, digest);
    for(const domain of new Set(additions.filter(c=>c.portals?.length).map(c=>c.domainId)))this.portalMetadataRevisions.set(domain,this.portalMetadataRevision(domain)+1);
  }

  getSlot(chunkId: string): ChunkSlot | undefined { return this.slots.get(chunkId); }
  /** Actual committed near scene V and independently registered S, never
   * inferred from a planned/verified manifest or an unmounted root. */
  readD19ThresholdMount(chunkId:string):Readonly<{mountedGeneration:number}>|undefined{
    if(chunkId!=='original-weiyang-d09-expedition')return;
    const slot=this.slots.get(chunkId),m=slot?.mounted;
    if(!slot||slot.state!=='mounted'||!m||slot.blocked.length||!Number.isSafeInteger(slot.generation)||slot.generation<1)return;
    const asset=slot.chunk.assets.find(a=>a.assetId===D19_THRESHOLD_ASSET.assetId);
    const root=m.roots.find(r=>r.name===D19_THRESHOLD_INSTANCE);
    const visual=m.loads.find(l=>l.key.assetId===D19_THRESHOLD_ASSET.assetId&&l.key.contentHash===D19_THRESHOLD_VISUAL.sha256&&l.key.byteLength===D19_THRESHOLD_VISUAL.bytes);
    if(!asset||asset.collision.sha256!==D19_THRESHOLD_SUPPORT.sha256||asset.collision.byteLength!==D19_THRESHOLD_SUPPORT.bytes||
       !root||root.parent!==this.sceneRoot||!root.enabled||!visual||this.deps.containers.get(visual.key)!==visual.entry)return;
    const surfaces=m.supportSurfaces.filter(s=>s.instanceId===D19_THRESHOLD_INSTANCE);
    if(surfaces.length!==2||!surfaces.every(s=>s.chunkId===chunkId&&this.deps.support.hasRegisteredSurface(s)))return;
    return {mountedGeneration:slot.generation};
  }

  /** Actual revised deck + stowed gear + folded ramp + original V/S closure.
   * All root/loaded asset and support registry identities must be live. */
  readD19LandingMount(chunkId:string){
    const threshold=this.readD19ThresholdMount(chunkId),slot=this.slots.get(chunkId),m=slot?.mounted;
    if(!threshold||!slot||!m||m.roots.length!==25||!m.supportSurfaces.every(p=>this.deps.support.hasRegisteredSurface(p)))return;
    for(const [id,pin] of [['port-dock-expedition',D19_LANDING_DECK_PIN],['d19-expedition-stowed-gear',D19_LANDING_GEAR_PIN],['d19-expedition-folding-ramp',D19_LANDING_RAMP_PIN]] as const){
      const root=m.roots.find(r=>r.name===id),inst=slot.chunk.instances.find(i=>i.instanceId===id);
      const v=m.loads.find(l=>l.key.assetId===inst?.assetId&&l.key.contentHash===pin.sha256&&l.key.byteLength===pin.bytes);
      if(!root||root.parent!==this.sceneRoot||!root.enabled||!v||this.deps.containers.get(v.key)!==v.entry||!root.findComponents('render').length)return;
      if(id!=='port-dock-expedition'&&(!inst||!this.d19RootPoseMatches(root,inst.transform)))return;
    }
    for(const i of slot.chunk.instances){const root=m.roots.find(r=>r.name===i.instanceId),asset=slot.chunk.assets.find(a=>a.assetId===i.assetId),pin=asset?.visual.lods[0];if(!root||root.parent!==this.sceneRoot||!root.enabled||!pin||!m.loads.some(v=>v.key.assetId===i.assetId&&v.key.contentHash===pin.sha256&&this.deps.containers.get(v.key)===v.entry))return;}
    if(!m.supportSurfaces.some(p=>p.id===chunkId+'.exact-route'&&p.sourceResource!=='inline'&&p.sourceResource?.sha256===D19_LANDING_DECK_PIN.sha256))return;
    return threshold;
  }
  private d19RootPoseMatches(root:Entity,t:Transform){
    const p=root.getLocalPosition(),r=root.getLocalRotation(),s=root.getLocalScale(),ep=enToRender([...t.position]),eq=quatToRender([...t.rotation]),near=(a:number,b:number)=>Math.abs(a-b)<1e-5;
    return [p.x,p.y,p.z].every((v,i)=>near(v,ep[i]!))&&[r.x,r.y,r.z,r.w].every((v,i)=>near(v,eq[i]!))&&[s.x,s.y,s.z].every((v,i)=>near(v,[t.scale[0],t.scale[2],t.scale[1]][i]!));
  }
  private d19Motion=new WeakMap<StagedTier,{mission:string;tick:number;transforms:ReadonlyMap<string,Transform>}>();
  /** Authoritative prelaunch frame moves actual scene roots and replaces the
   * stationary accepted source grid by exact per-source translated S.
   * Old ship support is never left behind, the revised deck is never moved. */
  applyD19Prelaunch(source:D09ExpeditionVerified,landing:D19LandingSource,hatch:D09Verified,frame:X01PrelaunchFrame):boolean{
    const slot=this.slots.get('original-weiyang-d09-expedition'),m=slot?.mounted,prior=m&&this.d19Motion.get(m);
    if(!slot||!m||slot.state!=='mounted'||slot.blocked.length||!source.threshold||!('berth' in source)||!source.berth||m.roots.length!==25||m.colliders.length!==0)return false;
    if(!prior&&!this.readD19LandingMount(slot.chunk.chunkId)||prior&&(prior.mission!==frame.missionId||frame.tick<prior.tick))return false;
    if(prior?.tick===frame.tick)return m.supportSurfaces.every(p=>this.deps.support.hasRegisteredSurface(p))&&[...prior.transforms].every(([id,t])=>{const root=m.roots.find(r=>r.name===id);return !!root&&root.enabled&&root.parent===this.sceneRoot&&this.d19RootPoseMatches(root,t);});
    if(!m.supportSurfaces.every(p=>this.deps.support.hasRegisteredSurface(p)))return false;
    const foldTransform=d19FoldTransform(landing,frame.foldFraction);
    const p:D19MotionPose={tick:frame.tick,stage:frame.tick<1740?'berth-lift':frame.tick<1800?'free-air-unfold':'handoff',heightDelta:frame.heightDelta,foldFraction:1-Math.max(0,frame.tick-1740)/60,foldTransform,body:null};
    // d19MovingTransforms requires exact integer-tick lift value; derive the
    // same original polynomial instead of using a rounded presentation value.
    const u=Math.min(frame.tick,1740)/1740,exact=434*u*u*(3-2*u);
    if(Math.abs(exact-frame.heightDelta)>1e-6)return false;
    const transforms=d19MovingTransforms(source,{...p,heightDelta:exact},landing.components),newLanding=d19LandingProviders(landing,exact,foldTransform);
    const original=[...source.surfaces,...source.obstacles].filter(s=>!s.id.startsWith('port-dock-expedition:')&&!s.id.startsWith('d19-expedition-stowed-gear:')&&!s.id.startsWith('d19-expedition-folding-ramp:'));
    const stationary=prior?m.supportSurfaces.filter(s=>s.id.startsWith("port-dock-expedition:")):newLanding.deck;
    if(stationary.length!==2)return false;
    const nextSurfaces=[...stationary,...original.map(s=>d19MovingProvider(s,exact)),...newLanding.ship,d19ClosedHatchProvider(hatch,exact)];
    const next=new Map<string,Transform>();
    for(const place of source.placements){
      if(place.instanceId==='port-dock-expedition')continue;
      const t=transforms.get(place.instanceId);if(!t)return false;
      next.set(place.instanceId,{position:[...t.position],rotation:[...t.rotation],scale:[...t.scale]});
    }
    for(const [id,t] of [['d19-expedition-stowed-gear',newLanding.gearTransform],['d19-expedition-folding-ramp',newLanding.rampTransform]] as const)
      next.set(id,{position:[...t.position],rotation:[...t.rotation],scale:[...t.scale]});
    const oldPoses=new Map<Entity,{position:ReturnType<Entity['getLocalPosition']>;rotation:ReturnType<Entity['getLocalRotation']>;scale:ReturnType<Entity['getLocalScale']>}>();
    const deck=m.roots.find(r=>r.name==='port-dock-expedition'),deckInst=slot.chunk.instances.find(i=>i.instanceId==='port-dock-expedition');
    if(!deck||!deckInst||!this.d19RootPoseMatches(deck,deckInst.transform)||next.size!==24)return false;
    for(const [id] of next){
      const root=m.roots.find(r=>r.name===id);if(!root||root.parent!==this.sceneRoot||!root.enabled)return false;
      oldPoses.set(root,{position:root.getLocalPosition().clone(),rotation:root.getLocalRotation().clone(),scale:root.getLocalScale().clone()});
    }
    const old=m.supportSurfaces,oldLeases=m.surfaceLeases.splice(0),inserted:(()=>void)[]=[],kept=new Map<SupportSurfaceProvider,()=>void>();
    for(const [i,s] of old.entries()){if(prior&&stationary.includes(s))kept.set(s,oldLeases[i]!);else oldLeases[i]!();}
    try{
      for(const s of nextSurfaces)if(!kept.has(s))inserted.push(this.deps.support.registerSurface(s));
      for(const [id,t] of next){const root=m.roots.find(r=>r.name===id)!;this.applyTransform(root,t);if(!this.d19RootPoseMatches(root,t))throw Error('D19 actual root failed transform '+id);}
      m.supportSurfaces=nextSurfaces;let nextIndex=0;m.surfaceLeases.push(...nextSurfaces.map(s=>kept.get(s)??inserted[nextIndex++]!));m.walkableSurfaceCount=nextSurfaces.filter(s=>!s.obstacleOnly).length;
      this.d19Motion.set(m,{mission:frame.missionId,tick:frame.tick,transforms:next});return true;
    }catch{
      for(const release of inserted)release();
      for(const root of oldPoses.keys()){const t=oldPoses.get(root)!;root.setLocalPosition(t.position);root.setLocalRotation(t.rotation);root.setLocalScale(t.scale);}
      for(const s of old)m.surfaceLeases.push(kept.get(s)??this.deps.support.registerSurface(s));return false;
    }
  }
  /** D22 handoff has its own authority and presentation. Retire only the
   * vessel root/support leases, never unload the still-public revised deck.
   * The ordinary near-chunk lifecycle may later safely retire that deck. */
  retireD19Moving(handoff:Readonly<{missionId:string;hostTick:number;missionTick:number}>):boolean{
    const slot=this.slots.get('original-weiyang-d09-expedition'),m=slot?.mounted,p=m&&this.d19Motion.get(m);
    if(!slot||!m||!p||p.mission!==handoff.missionId||!Number.isSafeInteger(handoff.hostTick)||!Number.isSafeInteger(handoff.missionTick)||handoff.missionTick<0||handoff.hostTick-handoff.missionTick!==1800)return false;
    const deck=m.roots.find(r=>r.name==='port-dock-expedition'),deckInst=slot.chunk.instances.find(i=>i.instanceId==='port-dock-expedition');
    if(!deck||!deckInst||!this.d19RootPoseMatches(deck,deckInst.transform))return false;
    const keep=m.supportSurfaces.map((s,i)=>({s,release:m.surfaceLeases[i]!})).filter(x=>x.s.id.startsWith('port-dock-expedition:'));
    if(keep.length!==2||!keep.every(x=>this.deps.support.hasRegisteredSurface(x.s)&&!!x.release))return false;
    if(m.roots.length===1)return true;
    const deckEntitySet=new Set<Entity>([deck]);
    const collect=(r:Entity)=>{for(const c of r.children)if(c instanceof Entity){deckEntitySet.add(c);collect(c);}};
    collect(deck);
    const keepLoads=m.loads.filter(l=>l.key.assetId===deckInst.assetId);
    if(keepLoads.length!==1||!deckEntitySet.has(keepLoads[0]!.visual))return false;
    for(const [i,s] of m.supportSurfaces.entries())if(!s.id.startsWith('port-dock-expedition:'))m.surfaceLeases[i]!();
    for(const l of m.loads)if(l!==keepLoads[0]){
      this.deps.containers.disposeInstance(l.entry,l.visual);this.deps.containers.release(l.key);
    }
    for(const root of m.roots)if(root!==deck){this.sceneRoot.removeChild(root);root.destroy();}
    m.roots=[deck];m.entities=m.entities.filter(x=>deckEntitySet.has(x));m.loads=keepLoads;
    m.supportSurfaces=keep.map(x=>x.s);m.surfaceLeases=keep.map(x=>x.release);m.walkableSurfaceCount=1;
    return true;
  }
  indexPartition(manifest: PartitionManifest): void { this.partition.attach(manifest); }
  get partitionDiagnostics() { return this.partition.counts; }
  getRoomsAt(domainId:string,east:number,north:number,height:number) { return this.partition.roomsAt(domainId,east,north,height); }
  getPartitionHints(domainId:string,foot:{east:number;north:number;height:number}) { return this.partition.hints(domainId,foot); }

  /** Runtime state of all chunks that can certify a point in one canonical scope. */
  getChunkStatesAt(domainId: string, east: number, north: number, height: number): ChunkRuntime[] {
    if (![east,north,height].every(Number.isFinite)) return [];
    const chunks=this.partition.chunksAt(domainId,east,north);
    const scope=this.resolveSpatialScope(chunks,height);
    if (!scope) return [];
    return chunks.filter(chunk => chunk.frameId === scope.frameId && chunk.roomId === scope.roomId && chunk.layerId === scope.layerId)
      .map(chunk => this.reportChunk(this.slots.get(chunk.chunkId)!));
  }

  /** Read-only normalized portals from authored registry metadata. Returning
   * copies prevents a UI/test caller from mutating the indexed contract. */
  getPortals(fromDomain: string): DomainPortalBinding[] {
    const portals: DomainPortalBinding[] = [];
    for (const slot of this.slots.values()) {
      if (slot.chunk.domainId !== fromDomain) continue;
      for (const portal of slot.chunk.portals ?? []) {
        portals.push({
          portalId: portal.id,
          fromDomain,
          toDomain: portal.toDomain,
          radius: portal.radius,
          sourceAnchor: { east: portal.source.position[0], north: portal.source.position[1], height: portal.source.position[2],
            frameId: portal.source.frameId, roomId: portal.source.roomId, layerId: portal.source.layerId },
          targetFoot: { east: portal.target.position[0], north: portal.target.position[1], height: portal.target.position[2],
            frameId: portal.target.frameId, roomId: portal.target.roomId, layerId: portal.target.layerId },
        });
      }
    }
    return portals.map(portal => ({ ...portal, sourceAnchor: { ...portal.sourceAnchor }, targetFoot: { ...portal.targetFoot } }));
  }

  /** Resolve a server landing to a unique indexed scope. Prefer chunks whose
   * authored vertical bounds contain the point; if exact independent S extends
   * beyond visual chunk height, use the XY candidates only when their scopes
   * agree. Conflicting overlap never selects by registry order. */
  getSpatialScopeAt(domainId: string, east: number, north: number, height: number): DomainSpatialScope | undefined {
    if (![east, north, height].every(Number.isFinite)) return undefined;
    return this.resolveSpatialScope(this.partition.chunksAt(domainId,east,north),height);
  }

  private resolveSpatialScope(horizontal:readonly CompiledChunk[],height:number):DomainSpatialScope|undefined {
    // Resolve the same vertical-priority rule with one spatial lookup and no
    // per-chunk JSON serialization. Never cache a result across index changes.
    const first=horizontal.find(c=>height>=c.bounds.min[2]&&height<=c.bounds.max[2]);
    const selected=first??horizontal[0];
    if(!selected)return undefined;
    const {frameId,roomId,layerId}=selected;
    for(const c of horizontal){
      if(first&&(height<c.bounds.min[2]||height>c.bounds.max[2]))continue;
      if(c.frameId!==frameId||c.roomId!==roomId||c.layerId!==layerId)return undefined;
    }
    return { ...(frameId ? { frameId } : {}), ...(roomId ? { roomId } : {}), ...(layerId ? { layerId } : {}) };
  }

  /** True only when a mounted chunk covers this point and the shared S index
   * provides a real, clear landing in the same domain. Visual-only coverage
   * (including an explicitly empty collision sidecar) is never traversal-ready. */
  hasTraversableChunkAt(domainId: string, east: number, north: number, heightH: number): boolean {
    return this.hasMountedGround(domainId,east,north,heightH,true);
  }

  /** Residency for props that occupy their own support point. Not a clear player landing. */
  hasMountedGroundAt(domainId: string, east: number, north: number, heightH: number): boolean {
    return this.hasMountedGround(domainId,east,north,heightH,false);
  }

  private hasMountedGround(domainId:string,east:number,north:number,heightH:number,requireBodyClear:boolean):boolean {
    if (![east, north, heightH].every(Number.isFinite)) return false;
    const chunks=this.partition.chunksAt(domainId,east,north);
    const scope=this.resolveSpatialScope(chunks,heightH);
    if (!scope) return false;
    const chunkReady = chunks.some(chunk => {
      const slot=this.slots.get(chunk.chunkId);
      return slot?.state === 'mounted' && !!slot.mounted
        && chunk.frameId === scope.frameId && chunk.roomId === scope.roomId && chunk.layerId === scope.layerId;
    });
    if (!chunkReady) return false;
    const landing = this.deps.support.query({ east, north, heightH, maxDrop: 6, domainId,
      ...(scope.roomId ? { roomId: scope.roomId } : {}), ...(scope.layerId ? { layerId: scope.layerId } : {}) });
    return !!landing && (!requireBodyClear || !this.deps.support.bodyBlocked({ east, north, radius: 0.27,
      standH: landing.topH, supportHeight: landing.topH, domainId,
      ...(scope.roomId ? { roomId: scope.roomId } : {}), ...(scope.layerId ? { layerId: scope.layerId } : {}) }));
  }

  /**
   * Mount (or hot-swap) one chunk at the requested LOD. Returns the resulting
   * runtime state; callers that need to observe rejection await this promise.
   */
  async mountChunk(chunkId: string, options: { lod?: number; signal?: AbortSignal; forceReload?: boolean; requireReady?: boolean; predicted?:boolean } = {}): Promise<ChunkRuntime> {
    const mountStartedAt = performance.now();
    const slot = this.slots.get(chunkId);
    if (!slot) throw new Error(`chunk ${chunkId} not indexed`);
    const lod = Math.min(options.lod ?? 0, this.maxLod);
    if (!options.forceReload && slot.state === 'mounted' && slot.lastLod === lod) {
      if(!options.predicted)slot.mounted?.reservation?.setPredicted(false);
      return this.reportChunk(slot);
    }
    const reservation=this.worksetBudget?.reserve(chunkId,this.worksetResources(slot,lod),!!options.predicted);
    if(this.worksetBudget&&!reservation){
      // A refusal must not cancel a live source, remove its support, or
      // change an in-flight attempt's generation.
      const report=this.reportChunk(slot);
      return {...report,error:'workset admission budget exceeded'};
    }

    // Cancel a stale in-flight attempt for this chunk only.
    slot.inFlight?.abort();
    const controller = new AbortController();
    slot.inFlight = controller;
    this.pendingMounts.add(slot);
    const generation = ++slot.generation;
    this.recordMountStage(chunkId, 'mount-start', mountStartedAt);
    const previousBlocked = slot.blocked;
    const previousState:ChunkState = slot.mounted ? (previousBlocked.length?'blocked':'mounted') : 'unloaded';
    const resourceIdentity = stableRecord(this.deps.resourceIdentity?.()??{});
    slot.state = 'loading';
    slot.blocked = slot.mounted ? [...previousBlocked] : [];
    slot.error = undefined;
    let timedOut=false;
    const criticalTimeout=this.deps.requireCompleteChunks?.has(chunkId)&&this.deps.criticalMountTimeoutMs!==undefined?setTimeout(()=>{timedOut=true;controller.abort();},this.deps.criticalMountTimeoutMs):undefined;
    const externalSignal = options.signal;
    const forwardAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', forwardAbort, { once: true });
    }

    const staged: StagedTier = {
      chunkId, lod, roots: [], entities: [], colliders: slot.mounted?.colliders ?? [],
      walkableColliderCount: slot.mounted?.walkableColliderCount ?? 0,
      supportSurfaces: slot.mounted?.supportSurfaces ?? [], walkableSurfaceCount: slot.mounted?.walkableSurfaceCount ?? 0, surfaceLeases: [], loads: [], reservation,
    };
    try {
      await this.buildTier(slot, staged, controller.signal, generation);
      this.recordMountStage(chunkId, 'tier-build-ready', mountStartedAt);
      // Existing S is reused on LOD-only swaps. Count newly built S once,
      // rather than scanning every mounted collider at every stream/report tick.
      if(staged.colliders!==slot.mounted?.colliders){
        staged.walkableColliderCount=0;
        for(const c of staged.colliders)if(c.walkable)staged.walkableColliderCount++;
      }
      if(staged.supportSurfaces!==slot.mounted?.supportSurfaces)
        staged.walkableSurfaceCount=staged.supportSurfaces.filter(s=>!s.obstacleOnly).length;
      if(this.deps.enableStaticInstancing&&!slot.blocked.length)
        staged.instancing=await stageStaticInstancing(this.deps.app,this.tierChunk(slot,lod),staged.roots,controller.signal,()=>this.yieldFrame(),this.preferredReplacementMembers);

      if (controller.signal.aborted || generation !== slot.generation || resourceIdentity!==stableRecord(this.deps.resourceIdentity?.()??{})) {
        throw new LoadCancelledError(`mount ${chunkId} superseded`);
      }
      // A blocked chunk is still mounted visually (看得见) but is reported as
      // `blocked`, never `mounted`/traversable (走不了). Only assets with real
      // sidecars contribute support colliders. This is the honest split the
      // 续建令 requires: unresolved must not masquerade as walkable ground.
      if ((options.requireReady || this.deps.requireCompleteChunks?.has(chunkId) || slot.chunk.assets.some(a => a.collision.sha256)) && slot.blocked.length) {
        throw new Error(`strict V/S preparation failed: ${slot.blocked.join('; ')}`);
      }
      const sceneCommitStartedAt = performance.now();
      this.atomicSwap(slot, staged, generation);
      this.recordMountStage(chunkId, 'scene-commit', sceneCommitStartedAt);
      slot.retryAfterMs = 0;
      if (slot.blocked.length > 0) slot.state = 'blocked';
      return this.reportChunk(slot);
    } catch (err) {
      // Rollback: destroy staged visuals, release leases, keep the old tier.
      this.rollback(staged);
      if (generation !== slot.generation) return this.reportChunk(slot); // superseded by a newer attempt
      // A rejected replacement must not invalidate the still-mounted safe tier.
      slot.state = slot.mounted ? previousState : 'failed';
      if (slot.mounted) slot.blocked = previousBlocked;
      slot.error = timedOut ? `critical V/S load timed out: ${chunkId}` : controller.signal.aborted ? undefined : String(err);
      if (controller.signal.aborted&&!timedOut) slot.state = slot.mounted ? previousState : 'unloaded';
      else if (!slot.mounted) slot.retryAfterMs = Date.now() + 3_000;
      return this.reportChunk(slot);
    } finally {
      clearTimeout(criticalTimeout);
      externalSignal?.removeEventListener('abort', forwardAbort);
      if (slot.inFlight === controller) {
        slot.inFlight = undefined;
        this.pendingMounts.delete(slot);
      }
    }
  }

  /** Stage a bounded workset on the same existing loader and container registry.
   * Streaming cannot evict or replace these chunks during preparation. A host
   * must still perform its authoritative transition and protect its source. */
  async stageWorkset(chunkIds: readonly string[], signal?: AbortSignal): Promise<PreparedWorkset> {
    signal?.throwIfAborted();
    const ids = Object.freeze([...new Set(chunkIds)]);
    if (!ids.length || ids.length !== chunkIds.length) throw new Error('invalid workset');
    const slots = ids.map(id => {
      const slot = this.slots.get(id);
      if (!slot || slot.visualVariants || this.preparingChunks.has(id) || slot.inFlight || (slot.mounted && slot.state !== 'mounted'))
        throw new Error(`unavailable workset chunk: ${id}`);
      return slot;
    });
    const owner = Symbol('workset');
    const generations = new Map<string, number>();
    const fresh = new Set<string>();
    let released = false, committed = false;
    const companions=new Set<()=>void>();
    for (const id of ids) this.preparingChunks.set(id, owner);
    const release = () => {
      if (released) return;
      released = true;
      signal?.removeEventListener('abort', release);
      this.worksetReleases.delete(owner);
      // Scoped review V/S is subordinate to the actual prepared workset.
      for(const retire of [...companions])retire();companions.clear();
      for (const id of ids) {
        if (this.preparingChunks.get(id) !== owner) continue;
        this.preparingChunks.delete(id);
        if (!committed && fresh.has(id) && this.slots.get(id)?.generation === generations.get(id)) this.unmountChunk(id);
      }
    };
    this.worksetReleases.set(owner, release);
    signal?.addEventListener('abort', release, { once: true });
    const ready = () => !released && !signal?.aborted && ids.every(id => {
      const slot = this.slots.get(id);
      return this.preparingChunks.get(id) === owner && !!slot && slot.generation === generations.get(id)
        && slot.state === 'mounted' && !!slot.mounted && slot.blocked.length === 0;
    });
    const query = (foot: {domainId: string; east: number; north: number; height: number}) => {
      if (!ready()) return false;
      if (![foot.east, foot.north, foot.height].every(Number.isFinite)) return false;
      const scope = this.getSpatialScopeAt(foot.domainId, foot.east, foot.north, foot.height);
      if (!scope) return false;
      const p = this.deps.support.query({ ...foot, ...scope, heightH: foot.height + .05, maxDrop: .1 });
      return !!p && !!p.chunkId && ids.includes(p.chunkId) &&
        this.hasTraversableChunkAt(foot.domainId,foot.east,foot.north,foot.height + .05);
    };
    try {
      for (const slot of slots) {
        signal?.throwIfAborted();
        if (released) throw new Error('workset superseded');
        const id = slot.chunk.chunkId;
        if (!slot.mounted) {
          fresh.add(id);
          const pending = this.mountChunk(id, {signal, requireReady:true});
          generations.set(id,slot.generation);
          const report = await pending;
          if (report.state !== 'mounted' || slot.generation !== generations.get(id)) throw new Error(`workset blocked: ${id}: ${report.error ?? report.blocked.join('; ')}`);
        } else generations.set(id,slot.generation);
      }
      if (!ready()) throw new Error('workset superseded');
      const handle:PreparedWorkset={chunkIds:ids,ready,query,commit:foot=>{if(!query(foot))return false;for(const id of ids)this.slots.get(id)?.mounted?.reservation?.setPredicted(false);committed=true;return true;},release};
      this.worksetCompanions.set(handle,companions);return Object.freeze(handle);
    } catch (error) { release(); throw error; }
  }

  /** Prepare discrete real V/S endpoints for a selected dynamic blocker.
   * Source pose is retained until an explicit accepted state is applied.
   * The chunk owns the binding; unmount invalidates every old handle. */
  async prepareDynamicBlocker(spec:DynamicBlockerSpec,signal?:AbortSignal):Promise<DynamicBlockerBinding>{
    spec=structuredClone(spec);validateDynamicBlocker(spec);signal?.throwIfAborted();
    const slot=this.slots.get(spec.chunkId),tier=slot?.mounted;
    if(!slot||!tier||slot.state!=='mounted'||slot.inFlight||slot.chunk.domainId!==spec.domainId||slot.dynamicBlockers?.has(spec.instanceId))throw Error('dynamic blocker chunk unavailable');
    const i=slot.chunk.instances.find(i=>i.instanceId===spec.instanceId),a=slot.chunk.assets.find(a=>a.assetId===spec.assetId);
    if(!i||!a||i.assetId!==a.assetId||a.kind!=='dynamic-interactive'||a.collision.supportRequired||a.collision.sha256!==spec.collisionSha256
     ||a.visual.lods.find(l=>l.level===0)?.sha256!==spec.sourceVisualSha256||stableRecord(i.transform)!==stableRecord(spec.sourceTransform))throw Error('dynamic blocker source identity mismatch');
    const source=tier.colliders.filter(c=>c.instanceId===i.instanceId);
    if(!source.length||source.some(c=>c.walkable)||tier.supportSurfaces.some(s=>s.instanceId===i.instanceId))throw Error('dynamic blocker is not blocker-only S');
    const scope={domainId:spec.domainId,roomId:i.roomId??slot.chunk.roomId,layerId:i.layerId??slot.chunk.layerId};
    const poses={} as DynamicBlockerRecord['poses'];
    for(const state of ['open','closed'] as const){
      const r=await this.resolveSupport(a,i.instanceId,spec.poses[state],scope,slot.chunk.sidecarBaseUrl??this.defaultSidecarBaseUrl,signal);
      if(r.floors.length||r.surfaces.length||r.truncated||r.blockers.length!==source.length)throw Error('dynamic blocker S topology mismatch');
      poses[state]=r.blockers.map(c=>({...c,domainId:spec.domainId,chunkId:spec.chunkId,instanceId:spec.instanceId}));
      if(poses[state].some((c,j)=>c.id!==source[j].id))throw Error('dynamic blocker S identities changed');
    }
    signal?.throwIfAborted();
    if(slot.mounted!==tier||slot.state!=='mounted'||slot.inFlight||slot.dynamicBlockers?.has(i.instanceId))throw Error('dynamic blocker prepare superseded');
    const record:DynamicBlockerRecord={spec,state:'source',revision:-1,colliders:source,poses};
    const records=slot.dynamicBlockers??=new Map();records.set(i.instanceId,record);
    const valid=()=>!!slot.mounted&&slot.dynamicBlockers?.get(i.instanceId)===record;
    return {instanceId:i.instanceId,get state(){return record.state},get revision(){return record.revision},valid,
      setStateFromAuthority:(state,revision)=>{
        if(!valid()||slot.inFlight||slot.state!=='mounted'||!['open','closed'].includes(state)||!Number.isSafeInteger(revision)||revision<0||revision<record.revision)return false;
        if(revision===record.revision)return state===record.state;
        const mounted=slot.mounted!,root=mounted.roots.find(r=>r.name===i.instanceId);
        if(!root)return false;
        const old=record.colliders,next=record.poses[state];
        if(old.some(c=>!mounted.colliders.includes(c))||!this.deps.support.replaceOwnedColliders(old,next))return false;
        try{this.applyTransform(root,record.spec.poses[state])}
        catch{this.deps.support.replaceOwnedColliders(next,old);this.applyTransform(root,record.state==='source'?i.transform:record.spec.poses[record.state]);return false}
        for(let j=0;j<old.length;j++)mounted.colliders[mounted.colliders.indexOf(old[j])]=next[j];
        record.colliders=next;record.state=state;record.revision=revision;return true;
      }};
  }

  /** Optional exact static parent V. An explicit warm callback must certify
   * draw readiness before selection; it may render the staged parent during
   * an isolated loading frame. All original semantic roots and S stay live.
   * Disjoint instance clusters may coexist; overlapping member ownership
   * and room/layer scope are rejected. */
  async prepareHlodGroup(group:HlodGroup,warm:(parent:Entity,signal:AbortSignal)=>Promise<boolean>,signal?:AbortSignal):Promise<HlodLease>{
    if('lightmap' in group)throw Error('offline lightmap requires explicit lighting policy');
    return this.prepareStaticReplacement(group,warm,signal);
  }
  /** Explicit isolated static-lighting opt-in. Caller must deactivate before
   * a lighting/weather/state change; HLOD and instancing cannot overlap. */
  async prepareLightmapGroup(group:LightmapGroup,staticLightingOnly:boolean,warm:(parent:Entity,signal:AbortSignal)=>Promise<boolean>,signal?:AbortSignal):Promise<LightmapLease>{
    if(!staticLightingOnly)throw Error('static lighting scope unavailable');
    group=structuredClone(group);validateLightmapSpec(group.lightmap);
    if(group.members.length!==1||group.worldErrorM!==0||stableRecord(group.transform)!==stableRecord(group.members[0].transform))throw Error('lightmap source placement mismatch');
    const slot=this.slots.get(group.chunkId);
    if(!slot||slot.chunk.instances.some(i=>i.stateBinding||!['fixed-static','repeated-static'].includes(slot.chunk.assets.find(a=>a.assetId===i.assetId)?.kind??'')))throw Error('dynamic bake context unavailable');
    const context=new Map(group.lightmap.context.map(c=>[c.instanceId,c]));
    if(context.size!==group.lightmap.context.length||context.size!==slot.chunk.instances.length||slot.chunk.instances.some(i=>{
      const c=context.get(i.instanceId),a=slot.chunk.assets.find(a=>a.assetId===i.assetId);
      return !c||c.assetId!==i.assetId||a?.stateBinding||a?.anchors?.length||c.sourceSha256!==a?.visual.lods.find(l=>l.level===0)?.sha256||stableRecord(c.transform)!==stableRecord(i.transform);
    }))throw Error('lightmap bake context mismatch');
    const lease=await this.prepareStaticReplacement(group,warm,signal,group);
    return {groupId:lease.groupId,get active(){return lease.mode==='parent'},
      activate(policy){return lease.update({distance:1,fovY:Math.PI/3,viewportHeight:1,forceChildren:!policy})==='parent'},
      release:()=>lease.release()};
  }
  private async prepareStaticReplacement(group:HlodGroup,warm:(parent:Entity,signal:AbortSignal)=>Promise<boolean>,signal?:AbortSignal,lighting?:LightmapGroup):Promise<HlodLease>{
    group=structuredClone(group);
    const slot=this.slots.get(group.chunkId),tier=slot?.mounted;
    if(!slot||!tier||slot.inFlight||slot.state!=='mounted'||tier.lod!==0||slot.chunk.domainId!==group.domainId
      ||!group.id||!validHlodHash(group.sha256)||!validHlodHash(group.dependencyHash)||!validHlodUri(group.uri)
      ||!Number.isSafeInteger(group.bytes)||group.bytes<=0||!Number.isFinite(group.worldErrorM)||group.worldErrorM<0||!group.members.length
      ||slot.chunk.roomId||slot.chunk.layerId||!group.transform.position.every(Number.isFinite)||!group.transform.rotation.every(Number.isFinite)
      ||Math.abs(Math.hypot(...group.transform.rotation)-1)>1e-6||group.transform.scale.some(v=>v!==1))throw Error('HLOD tier or identity unavailable');
    const existing=tier.hlod??=new Map<string,OwnedHlodLease>(),pending=tier.hlodPending??=new Map<string,AbortController>();
    // Do not stage another group concurrently on this tier: pending member
    // overlap is not resolved until the first candidate has returned.
    if(existing.has(group.id)||pending.size)throw Error('HLOD group already staged or pending');
    const members=new Set(group.members.map(m=>m.instanceId));
    if(members.size!==group.members.length||[...existing.values()].some(l=>l.members.some(m=>members.has(m)))||tier.instancing?.members.some(m=>members.has(m))||tier.pinnedQ2?.some(m=>members.has(m.member)))throw Error('static replacement member overlap');
    const children:Entity[]=[];
    for(const m of group.members){
      const inst=slot.chunk.instances.find(i=>i.instanceId===m.instanceId),asset=slot.chunk.assets.find(a=>a.assetId===m.assetId);
      const root=tier.roots.find(r=>r.name===m.instanceId),visual=root?.children.find(c=>c.name===m.instanceId+':visual') as Entity|undefined;
      if(!inst||!asset||!root||!visual||!root.enabled||!visual.enabled||inst.assetId!==asset.assetId
        ||!['fixed-static','repeated-static'].includes(asset.kind)||asset.stateBinding||asset.anchors?.length||inst.stateBinding||inst.roomId||inst.layerId
        ||asset.visual.lods.find(l=>l.level===0)?.sha256!==m.sourceSha256||stableRecord(inst.transform)!==stableRecord(m.transform))throw Error('HLOD member mismatch '+m.instanceId);
      children.push(visual);
    }
    const key:LoadKey={assetId:'hlod:'+group.id,revision:group.sha256,level:0,uri:versionedResourceUrl(group.uri,group.sha256),contentHash:group.sha256,byteLength:group.bytes,
      verifiedPins:[{uri:group.uri,sha256:group.sha256,bytes:group.bytes,kind:'V'},...group.images.map(p=>({...p,kind:'V'}))],...this.deps.resourceIdentity?.()};
    const textureBytes=lighting?.lightmap.decodedTextureBytes??0;
    if(textureBytes+this.lightmapTextureBytes>(this.deps.maxLightmapTextureBytes??0)&&lighting)throw Error('lightmap decoded texture budget denied');
    const resources:WorksetResource[]=[{kind:'V',key:loadKeyOf(key),bytes:group.bytes}];
    resources.push(...this.imageBudgetResources(key));
    if(lighting)resources.push({kind:'V',key:'lightmap:'+lighting.lightmap.sha256,bytes:lighting.lightmap.bytes});
    const reservation=this.worksetBudget?.reserve(group.chunkId,resources);
    if(this.worksetBudget&&!reservation)throw Error('static replacement overlap budget denied');
    this.lightmapTextureBytes+=textureBytes;
    const controller=new AbortController(),forward=()=>controller.abort();
    signal?.addEventListener('abort',forward,{once:true});if(signal?.aborted)forward();
    pending.set(group.id,controller);
    let container:LoadedContainer|undefined,visual:Entity|undefined,parent:Entity|undefined,bound:BoundLightmap|undefined,acquired=false,cleaned=false;
    const resourceIdentity=stableRecord(this.deps.resourceIdentity?.()??{});
    const dispose=()=>{
      if(cleaned)return;cleaned=true;
      if(container&&visual)this.deps.containers.disposeInstance(container,visual);
      parent?.destroy();
      bound?.release();this.lightmapTextureBytes-=textureBytes;
      if(acquired)this.deps.containers.release(key);
      reservation?.release();
      existing.delete(group.id);
    };
    const check=()=>{controller.signal.throwIfAborted();if(slot.mounted!==tier||slot.inFlight||resourceIdentity!==stableRecord(this.deps.resourceIdentity?.()??{}))throw Error('static replacement tier superseded')};
    controller.signal.addEventListener('abort',dispose,{once:true});
    try{
      // ContainerRegistry verifies the exact local closure and feeds those
      // same GLB/image bytes into PlayCanvas; no verify-then-refetch gap.
      check();container=await this.deps.containers.load(key,{generation:this.deps.containers.currentGeneration,signal:controller.signal});
      check();
      if(!this.deps.containers.acquire(key))throw Error('HLOD lease unavailable');acquired=true;
      visual=container.instantiate('hlod:'+group.id+':visual');
      parent=new Entity('hlod:'+group.id);parent.enabled=false;parent.addChild(visual);this.applyTransform(parent,group.transform);
      this.sceneRoot.addChild(parent);
      if(lighting){const result=await bindStaticLightmap(this.deps.app.graphicsDevice,visual,lighting,controller.signal);if(cleaned){result.release();throw Error('lightmap staging cancelled')}bound=result;check()}
      const drawReady=await new Promise<boolean>((resolve,reject)=>{
        const abort=()=>reject(new DOMException('HLOD warmup cancelled','AbortError'));
        const cleanup=()=>controller.signal.removeEventListener('abort',abort);
        controller.signal.addEventListener('abort',abort,{once:true});
        if(controller.signal.aborted){cleanup();abort();return}
        Promise.resolve().then(()=>warm(parent!,controller.signal)).then(v=>{cleanup();resolve(v)},e=>{cleanup();reject(e)});
      });
      check();parent.enabled=false;
      if(!drawReady||children.some(c=>!c.enabled))throw Error('HLOD parent draw warmup rejected');
      const lease=createHlodLease(group,parent,children,dispose);existing.set(group.id,lease);
      return lease;
    }catch(e){dispose();throw e}
    finally{pending.delete(group.id);signal?.removeEventListener('abort',forward);controller.signal.removeEventListener('abort',dispose)}
  }

  /** Rebuild currently mounted V tiers against the latest device/resource identity.
   * Serial staging limits recovery pressure; each chunk keeps its previous V/S
   * until its replacement commits, and a failed rebuild leaves that tier live. */
  refreshMountedResources(): Promise<ChunkRuntime[]> {
    const previous=this.visualRecovery;
    previous?.controller.abort();
    const controller=new AbortController(),signal=controller.signal;
    const identity=stableRecord(this.deps.resourceIdentity?.()??{});
    const current=()=>!signal.aborted&&identity===stableRecord(this.deps.resourceIdentity?.()??{});
    const run=async()=>{
      // Serialize new loss/restore epochs, including cleanup of cancelled V.
      if(previous)await previous.promise.catch(()=>{});
      const reports:ChunkRuntime[]=[];
      if(!current())return reports;
      const mounted=[...this.slots.values()].filter(slot=>slot.mounted&&!slot.inFlight&&!this.preparingChunks.has(slot.chunk.chunkId))
        .map(slot=>({slot,tier:slot.mounted,generation:slot.generation,lod:slot.lastLod}));
      for(const entry of mounted){
        if(!current())break;
        const {slot}=entry;
        // Exit, normal stream eviction, or a newer mount invalidates the
        // captured lease. Never recreate an unloaded domain from this list.
        if(slot.mounted!==entry.tier||slot.generation!==entry.generation||slot.inFlight||this.preparingChunks.has(slot.chunk.chunkId))continue;
        reports.push(await this.mountChunk(slot.chunk.chunkId,{lod:entry.lod,forceReload:true,signal}));
      }
      return reports;
    };
    const promise=run().finally(()=>{if(this.visualRecovery?.controller===controller)this.visualRecovery=undefined});
    this.visualRecovery={controller,promise};
    return promise;
  }
  /** Host may call on device loss or teardown to interrupt an old epoch. */
  cancelVisualRecovery():void{this.visualRecovery?.controller.abort();
    // A scoped review cannot survive a graphics identity change as an
    // untracked visual. Retire its workset and require explicit reprepare.
    for(const id of [...this.scopedCompanions.keys()])this.unmountChunk(id);
  }

  /** Build everything off-scene. Any failure aborts the whole tier. */
  private westTimings:PerformanceResourceTiming[]=[];
  private readonly sReadAhead=new SidecarReadAhead();
  private sidecarKey(asset:CompiledAsset,baseUrl:string){return JSON.stringify([asset.assetId,asset.revision,asset.collision.uri,baseUrl,asset.collision.sha256??null,asset.collision.byteLength??null])}
  private readSidecarBytes(uri:string,baseUrl:string,signal:AbortSignal){
    return this.deps.fetchSidecarBytes?.(uri,baseUrl,signal)??fetch(joinUrl(baseUrl,uri),{signal}).then(response=>{
      if(!response.ok)throw new Error('sidecar HTTP '+response.status+': '+uri);return response.arrayBuffer();
    });
  }
  private async buildTier(slot: ChunkSlot, staged: StagedTier, signal: AbortSignal, generation: number): Promise<void> {
    const chunk=this.tierChunk(slot,staged.lod);
    const byAsset = new Map(chunk.assets.map((a) => [a.assetId, a]));
    const instances = chunk.instances.filter((i) => byAsset.has(i.assetId));
    const containerCache = new Map<string, Promise<LoadedContainer>>();
    let stagedInstances = 0;

    for (const inst of instances) {
      if (signal.aborted) throw new LoadCancelledError(`mount ${chunk.chunkId} aborted`);
      const asset = byAsset.get(inst.assetId)!;
      const key = this.pickLod(asset, staged.lod);
      if (!key) { slot.blocked.push(`${asset.assetId}: no LOD for level <= ${staged.lod}`); continue; }
      // A-R05: the manifest LOD uri is relative to assetBaseUrl. PlayCanvas Asset
      // resolves a bare relative url against the PAGE, so we must hand it the
      // fully-qualified url (the token key still uses the manifest uri for dedupe).
      const resolvedKey = { ...key, uri: versionedResourceUrl(joinUrl(this.deps.assetBaseUrl, key.uri), key.contentHash) };
      const keyId = loadKeyOf(resolvedKey);

      let containerPromise = containerCache.get(keyId);
      if (!containerPromise) {
        containerPromise = this.deps.containers.load(resolvedKey, {
          generation: this.deps.containers.currentGeneration,
          signal,
        });
        containerCache.set(keyId, containerPromise);
      }
      const base=chunk.sidecarBaseUrl??this.defaultSidecarBaseUrl,identity=this.sidecarKey(asset,base),pin=asset.collision;
      const releaseRead=this.deps.enableWestSidecarReadAhead===true&&chunk.domainId==='west'&&this.westTimings.length===2&&this.westTimings.every(t=>observedSlowSidecar(t,performance.now())&&new URL(t.name).origin===new URL(joinUrl(base,pin.uri),document.baseURI).origin)&&!slot.mounted&&!slot.visualVariants&&!isUnresolvedUri(pin.uri)&&!pin.uri.startsWith('source-grid://')&&
        /^[a-f0-9]{64}$/.test(pin.sha256??'')&&Number.isSafeInteger(pin.byteLength)&&pin.byteLength!>0&&!this.sidecarCache.has(identity)
        ?this.sReadAhead.begin(identity,signal,s=>this.readSidecarBytes(versionedResourceUrl(pin.uri,pin.sha256!),base,s)):undefined;
      try{
      let container: LoadedContainer;
      try {
        container = await containerPromise;
      } catch (err) {
        if (slot.mounted) throw err;
        slot.blocked.push(`${asset.assetId}: ${String(err)}`);
        continue;
      }
      if (generation !== slot.generation) throw new LoadCancelledError(`mount ${chunk.chunkId} superseded during load`);

      const makeVisual = () => {
        if (!this.deps.containers.acquire(resolvedKey)) throw new Error(`container lease failed for ${asset.assetId}`);
        try {
          const visual = container.instantiate(`${inst.instanceId}:visual`);
          retirePinnedTavernDetachedDraws(visual,asset,resolvedKey);
          staged.loads.push({ key: resolvedKey, entry: container, visual });
          return visual;
        } catch (err) {
          this.deps.containers.release(resolvedKey);
          throw err;
        }
      };
      const mountBytes=decodedContainerMountWeight(container.decodedFootprint,container.byteLength);
      const mobileD09=this.deps.containers.nativeD09MobileVisualEnabled&&isD09NativeAsset(asset.assetId);
      const atomicLimit=d09MobileAtomicMountLimit(asset.assetId,resolvedKey.verifiedPins,mobileD09);
      // A frame job larger than its atomic cap can otherwise never run.
      // Only the isolated mobile D09 stage fails here; normal PC/world
      // budgets and exact original geometry are untouched.
      if(mobileD09&&mountBytes>atomicLimit)throw Error('D09 mobile decoded mount exceeds bounded budget: '+asset.assetId);
      const visual = this.deps.scheduleVisualInstance
        ? await this.deps.scheduleVisualInstance({
          id: `${chunk.chunkId}:${generation}:${inst.instanceId}:instantiate`,
          priority: staged.lod === 0 ? 100 : 10,
          // The container is already decoded. Weight this indivisible scene
          // publication by its known GPU footprint plus a conservative source-
          // byte reserve for opaque decoder allocations; it is a scheduler
          // admission estimate, not a claim that this call performs GPU upload.
          bytes: mountBytes,
          // Decoded admission reserves up to 4x encoded bytes for opaque
          // instancing. Current legacy town assets fit below 80 MiB; larger
          // indivisible work waits for a smaller authored shard.
          maxAtomicBytes:atomicLimit,
          estimatedMs: 0.25,
          signal,
          run: makeVisual,
        })
        : makeVisual();

      // Collision S is independent of visual V. A same-manifest LOD swap
      // reuses the old per-placement colliders and never removes/reinserts S.
      if (slot.mounted||slot.visualVariants) {
        const semantic = createSemanticRoot(inst.instanceId);
        semantic.visual.addChild(visual);
        if(asset.visual.basis==='ENH')semantic.visual.setLocalEulerAngles(-90,0,0);
        const dynamic=slot.dynamicBlockers?.get(inst.instanceId);
        this.applyTransform(semantic.root,dynamic&&dynamic.state!=='source'?dynamic.spec.poses[dynamic.state]:inst.transform);
        staged.roots.push(semantic.root);
        staged.entities.push(semantic.root, semantic.visual, semantic.collider, semantic.effect, visual);
        if (++stagedInstances % this.maxInstancesPerFrame === 0) await this.yieldFrame();
        continue;
      }

      // Consume every declared sidecar, including blocker-only assets where
      // supportRequired=false. Floors and blockers have independent readiness.
      if(asset.collision.uri.startsWith('source-grid://')){
        const exact=this.sourceGrid(chunk.chunkId);
        if(!exact||asset.collision.uri!=='source-grid://'+chunk.chunkId||exact.chunkId!==chunk.chunkId||exact.domainId!==chunk.domainId||exact.instanceId!==inst.instanceId||!this.validSourceResource(exact)||asset.collision.supportRequired&&exact.obstacleOnly)
          slot.blocked.push(asset.assetId+': pinned source grid unavailable or not walkable');
        else staged.supportSurfaces.push(exact);
      }else if (!isUnresolvedUri(asset.collision.uri)) {
        try {
          const supportStartedAt = performance.now();
          const support = await this.resolveSupport(asset, inst.instanceId, inst.transform, {
            domainId: chunk.domainId, roomId: inst.roomId ?? chunk.roomId, layerId: inst.layerId ?? chunk.layerId,
          }, chunk.sidecarBaseUrl ?? this.defaultSidecarBaseUrl, signal);
          this.recordMountStage(chunk.chunkId, 'support-ready', supportStartedAt);
          staged.supportSurfaces.push(...support.surfaces.map(surface => ({
            ...surface, chunkId: chunk.chunkId, instanceId: inst.instanceId,
            ...westLipGroundStep(chunk.chunkId,chunk.domainId,asset.collision.sha256,surface),
          })));
          staged.colliders.push(...[...support.floors, ...support.blockers].map((collider) => ({
            ...collider, domainId: chunk.domainId, chunkId: chunk.chunkId, instanceId: inst.instanceId,
          })));
          if (support.truncated) slot.blocked.push(`${asset.assetId}: blocker sidecar truncated at runtime cap`);
          if (asset.collision.supportRequired && support.floors.length === 0 && support.walkableSurfaceCount === 0) {
            slot.blocked.push(`${asset.assetId}: supportRequired but sidecar contains no walkable floor`);
          }
        } catch (err) {
          if (signal.aborted) throw new LoadCancelledError(`mount ${chunk.chunkId} aborted during collision load`);
          slot.blocked.push(`${asset.assetId}: collision ${String(err)}`);
        }
      } else if (asset.collision.supportRequired) {
        slot.blocked.push(`${asset.assetId}: unresolved collision URI (support unavailable)`);
      }

      // Instantiate semantic root off-scene and apply the ENH transform.
      // This happens for every resolved visual, regardless of support, so a
      // support-blocked asset is still visible but never walkable.
      const semantic = createSemanticRoot(inst.instanceId);
      semantic.visual.addChild(visual);
      if(asset.visual.basis==='ENH')semantic.visual.setLocalEulerAngles(-90,0,0);
      this.applyTransform(semantic.root, inst.transform);
      staged.roots.push(semantic.root);
      staged.entities.push(semantic.root, semantic.visual, semantic.collider, semantic.effect, visual);
      if (++stagedInstances % this.maxInstancesPerFrame === 0) await this.yieldFrame();
      }finally{releaseRead?.()}
    }

    if (signal.aborted) throw new LoadCancelledError(`mount ${chunk.chunkId} aborted`);
  }

  private yieldFrame(): Promise<void> {
    if (this.deps.yieldFrame) return this.deps.yieldFrame();
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 0);
    });
  }

  private worksetResources(slot:ChunkSlot,lod:number):WorksetResource[]{
    const assets=new Map(slot.chunk.assets.map(a=>[a.assetId,a])),resources:WorksetResource[]=[];
    for(const id of new Set(this.tierChunk(slot,lod).instances.map(i=>i.assetId))){
      const a=assets.get(id);if(!a)continue;
      const v=this.pickLod(a,lod);
      if(v){const key={...v,uri:versionedResourceUrl(joinUrl(this.deps.assetBaseUrl,v.uri),v.contentHash)};
        resources.push({kind:'V',key:loadKeyOf(key),bytes:v.byteLength},...this.imageBudgetResources(key));
      }
      if(a.collision.uri.startsWith('source-grid://')){
        const s=this.sourceGrid(slot.chunk.chunkId);
        if(!s||!this.validSourceResource(s)){resources.push({kind:'S',key:a.collision.uri,bytes:undefined});continue}
        const pin=s.sourceResource!;
        // Inline predicates are part of the application bundle, not an additional
        // fetched S allocation. A shared verified binary is charged once across
        // tiles, tiers and wire-domain aliases.
        if(pin!=='inline')resources.push({kind:'S',key:JSON.stringify(['encoded-source-grid',pin.uri,pin.sha256]),bytes:pin.bytes});
      }else if(!isUnresolvedUri(a.collision.uri))resources.push({kind:'S',key:JSON.stringify([a.assetId,a.revision,a.collision.uri,slot.chunk.sidecarBaseUrl??this.defaultSidecarBaseUrl,a.collision.sha256??null]),bytes:a.collision.byteLength});
    }
    return resources;
  }
  private validSourceResource(s:SupportSurfaceProvider):boolean{
    const p=s.sourceResource;
    return p==='inline'?s.obstacleOnly===true&&typeof s.blocksBody==='function':!!p&&/^\/models\/[a-zA-Z0-9_./-]+$/.test(p.uri)&&!p.uri.split('/').some(s=>s==='.'||s==='..')&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&p.bytes>0;
  }
  private imageBudgetResources(key:LoadKey):WorksetResource[]{
    return (key.verifiedPins??[]).filter(p=>p.uri.endsWith('.png')).map(p=>({kind:'V',key:JSON.stringify(['encoded-image',p.uri,p.sha256]),bytes:p.bytes}));
  }
  /** Verify the actual indexed revision and the single runtime context before
   * reserving a reviewed source companion. Chunk IDs alone are not revisions. */
  assertScopedCompanionOwner(expected:CompiledChunk,assets:readonly CompiledAsset[],context:Pick<DomainLoaderDeps,'app'|'support'|'containers'>):void{
    const slot=this.slots.get(expected.chunkId);
    if(context.app!==this.deps.app||context.support!==this.deps.support||context.containers!==this.deps.containers)throw Error('scoped companion context mismatch');
    if(!slot)throw Error('scoped companion owner not indexed');
    const {assets:_actualAssets,sidecarBaseUrl:_actualBase,...actual}=slot.chunk;
    const {assets:_expectedAssets,sidecarBaseUrl:_expectedBase,...wanted}=expected;
    if(stableRecord(actual)!==stableRecord(wanted)||stableRecord(slot.chunk.assets)!==stableRecord(assets))throw Error('scoped companion owner revision mismatch');
  }
  /** Track detached and active scoped review resources before starting I/O.
   * Explicit owner retirement cancels pending loads as well as active V/S. */
  trackScopedCompanion(chunkId:string,retire:()=>void):()=>void{
    if(!this.slots.has(chunkId))throw Error('scoped companion owner not indexed');
    let callbacks=this.scopedCompanions.get(chunkId);
    if(!callbacks){callbacks=new Set();this.scopedCompanions.set(chunkId,callbacks)}
    callbacks.add(retire);
    return ()=>{callbacks!.delete(retire);if(!callbacks!.size&&this.scopedCompanions.get(chunkId)===callbacks)this.scopedCompanions.delete(chunkId)};
  }
  /** Reject foreign or fabricated workset handles even if their IDs match. */
  bindScopedCompanionWorkset(chunkId:string,workset:PreparedWorkset,retire:()=>void):()=>void{
    const callbacks=this.worksetCompanions.get(workset);
    if(!callbacks||!workset.ready()||!workset.chunkIds.includes(chunkId)||!this.scopedCompanions.get(chunkId)?.has(retire))throw Error('scoped companion owner not ready');
    callbacks.add(retire);return ()=>callbacks.delete(retire);
  }
  /** Reviewed source companion uses the SAME encoded V/S admission ledger
   * as the candidate owner. Caller owns its explicit detached/active lease.
   * This reserves resources only; it cannot authorize entry or publish S. */
  reserveScopedCompanion(chunkId:string,key:LoadKey,supportPin:{uri:string;sha256:string;bytes:number}):WorksetReservation {
    if(!this.slots.has(chunkId)||!this.worksetBudget)throw Error('scoped companion requires indexed owner and shared workset budget');
    const primary=key.verifiedPins?.find(p=>p.uri===key.uri&&p.sha256===key.contentHash&&p.bytes===key.byteLength);
    if(!primary||!/^\/models\/[a-zA-Z0-9_./-]+$/.test(supportPin.uri)||!/^[a-f0-9]{64}$/.test(supportPin.sha256)||!Number.isSafeInteger(supportPin.bytes)||supportPin.bytes<=0)throw Error('scoped companion pin invalid');
    const reservation=this.worksetBudget.reserve(chunkId,[{kind:'V',key:loadKeyOf(key),bytes:key.byteLength},...this.imageBudgetResources(key),{kind:'S',key:JSON.stringify(['encoded-scoped-support',supportPin.uri,supportPin.sha256]),bytes:supportPin.bytes}]);
    if(!reservation)throw Error('scoped companion workset budget denied');
    return reservation;
  }
  /** Exact scoped S-only lease; its native V is already part of the
   * selected atomic workset. Never load the overlapping companion V. */
  reserveScopedSupport(chunkId:string,pin:{uri:string;sha256:string;bytes:number}):WorksetReservation {
    if(!this.slots.has(chunkId)||!this.worksetBudget||!/^\/models\/[a-zA-Z0-9_./-]+$/.test(pin.uri)||!/^[a-f0-9]{64}$/.test(pin.sha256)||!Number.isSafeInteger(pin.bytes)||pin.bytes<=0)throw Error('invalid scoped S-only pin');
    const r=this.worksetBudget.reserve(chunkId,[{kind:'S',key:JSON.stringify(['encoded-scoped-support',pin.uri,pin.sha256]),bytes:pin.bytes}]);
    if(!r)throw Error('scoped S-only budget denied');return r;
  }
  /** A pinned visual-only companion shares the owner's normal V budget.
   * Its collision remains the already mounted source; no second S lease. */
  reserveScopedVisual(chunkId:string,pin:VerifiedVisualPin):WorksetReservation {
    if(!this.slots.has(chunkId)||!/^\/models\/[a-zA-Z0-9_./-]+$/.test(pin.uri)||!/^[a-f0-9]{64}$/.test(pin.sha256)||!Number.isSafeInteger(pin.bytes)||pin.bytes<=0)throw Error('invalid scoped visual pin');
    const reservation=(this.worksetBudget??this.scopedVisualBudget).reserve(chunkId,[{kind:'V',key:JSON.stringify(['encoded-scoped-visual',pin.uri,pin.sha256]),bytes:pin.bytes}]);
    if(!reservation)throw Error('scoped visual workset budget denied');return reservation;
  }
  get scopedVisualBudgetDiagnostics(){return this.scopedVisualBudget.diagnostics}
  get worksetBudgetDiagnostics(){return this.worksetBudget?.diagnostics}
  private pickLod(asset: CompiledAsset, desired: number): LoadKey | undefined {
    const lods = [...asset.visual.lods].sort((a, b) => a.level - b.level);
    const exact = lods.find((l) => l.level === desired);
    const chosen = exact ?? lods.filter((l) => l.level <= desired).pop() ?? lods[0];
    if (!chosen) return undefined;
    const pins=this.visualPins(chosen.uri);
    if(pins&&!pins.some(p=>p.uri===chosen.uri&&p.sha256===chosen.sha256&&p.bytes===chosen.byteLength))throw Error('visual dependency primary mismatch '+chosen.uri);
    const key:LoadKey={ assetId: asset.assetId, revision: asset.revision, level: chosen.level, uri: chosen.uri,
      byteLength: chosen.byteLength, contentHash: chosen.sha256, ...(pins?{verifiedPins:pins}:{}), ...this.deps.resourceIdentity?.() };
    return this.deps.enablePinnedQ2Clusters?withPinnedQ2Verification(asset,key,joinUrl(this.deps.assetBaseUrl,key.uri)):key;
  }

  private async resolveSupport(asset: CompiledAsset, instanceId: string, transform: Transform,
    scope: Readonly<{ domainId?: string; roomId?: string; layerId?: string }> = {}, baseUrl = this.defaultSidecarBaseUrl, signal?: AbortSignal): Promise<ResolvedSupport> {
    signal?.throwIfAborted();
    const cacheKey = this.sidecarKey(asset,baseUrl);
    let entry = this.sidecarCache.get(cacheKey);
    if (entry) {
      // Map insertion order is the small LRU: hot sidecars stay reusable while
      // traversing many domains does not retain every parsed collision forever.
      this.sidecarCache.delete(cacheKey);
      this.sidecarCache.set(cacheKey, entry);
    } else {
      let created!: SidecarCacheEntry;
      const controller = new AbortController();
      const promise = Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return asset.collision.sha256
          ? this.fetchVerifiedSidecar(asset.collision, baseUrl, controller.signal,cacheKey)
          : this.fetchSidecar(asset.collision.uri, baseUrl, controller.signal);
      }).then((raw) => {
        controller.signal.throwIfAborted();
        return parseCollisionSidecar(raw, asset.assetId);
      })
        .then((sidecar) => {
          created.settled = true;
          if (this.sidecarCache.get(cacheKey) === created) {
            this.sidecarCache.delete(cacheKey);
            this.sidecarCache.set(cacheKey, created);
            this.pruneSidecarCache();
          }
          return sidecar;
        }, (error: unknown) => {
          if (this.sidecarCache.get(cacheKey) === created) this.sidecarCache.delete(cacheKey);
          throw error;
        });
      created = { settled: false, promise, controller, consumers: 0 };
      entry = created;
      this.sidecarCache.set(cacheKey, created);
    }
    entry.consumers++;
    try {
      const shared = entry;
      const sidecar = await new Promise<CollisionSidecar>((resolve, reject) => {
        const onAbort = () => { cleanup(); reject(new LoadCancelledError('collision consumer aborted')); };
        const cleanup = () => signal?.removeEventListener('abort', onAbort);
        signal?.addEventListener('abort', onAbort, { once: true });
        // Always observe the shared promise, even if the consumer has already cancelled.
        shared.promise.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
        if (signal?.aborted) onAbort();
      });
      signal?.throwIfAborted();
      return await toSupportCollidersCooperative(sidecar, instanceId, transform, { domainId: scope.domainId, roomId: scope.roomId, layerId: scope.layerId },{yieldFrame:()=>this.yieldFrame(),signal});
    } finally {
      entry.consumers--;
      if (!entry.settled && entry.consumers === 0) {
        if (this.sidecarCache.get(cacheKey) === entry) this.sidecarCache.delete(cacheKey);
        entry.controller.abort();
      }
    }
  }

  private async fetchVerifiedSidecar(collision: CompiledAsset['collision'], baseUrl: string, signal: AbortSignal, cacheKey?:string): Promise<unknown> {
    const hash = collision.sha256!;
    if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(collision.byteLength) || collision.byteLength! <= 0)
      throw new Error('invalid pinned S identity');
    const uri = versionedResourceUrl(collision.uri, hash);
    const bytes = await ((cacheKey?this.sReadAhead.take(cacheKey,signal):undefined)??this.readSidecarBytes(uri,baseUrl,signal));
    signal.throwIfAborted();
    if(this.deps.enableWestSidecarReadAhead&&typeof document!=='undefined'&&uri.includes('/crater-r1/')){
      const url=new URL(joinUrl(baseUrl,uri),document.baseURI).href;
      const t=performance.getEntriesByName(url,'resource').at(-1) as PerformanceResourceTiming|undefined;
      if(!observedSlowSidecar(t,performance.now()))this.westTimings=[];
      else if(t&&!this.westTimings.includes(t))this.westTimings=[...this.westTimings.slice(-1),t];
    }
    if (bytes.byteLength !== collision.byteLength) throw new Error('S resource byte length mismatch');
    const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      b => b.toString(16).padStart(2, '0')).join('');
    signal.throwIfAborted();
    if (actual !== hash) throw new Error('S resource content hash mismatch');
    const raw=JSON.parse(new TextDecoder().decode(bytes));
    if(raw?.encoding==='gzip-json-base64-v1'){
      // Only verified S reaches this decoder. Bound both the advertised and
      // actual decompressed bytes; a cancellation retires the stream.
      const max=8*1024*1024,n=raw.decodedBytes;
      if(!Number.isSafeInteger(n)||n<=0||n>max||typeof raw.data!=='string'||raw.data.length>max*2)throw Error('invalid compressed S envelope');
      // Uint8Array.from(string, fn) materializes every character before mapping.
      const compressed=decodeBase64Bytes(raw.data);
      const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      const output=new Uint8Array(n);let offset=0;
      const cancel=()=>{void reader.cancel().catch(()=>{});};
      signal.addEventListener('abort',cancel,{once:true});
      try{
        while(true){signal.throwIfAborted();const r=await reader.read();signal.throwIfAborted();if(r.done)break;
          if(offset+r.value.length>n)throw Error('compressed S length overflow');
          output.set(r.value,offset);offset+=r.value.length;
        }
        if(offset!==n)throw Error('compressed S length mismatch');
        return JSON.parse(new TextDecoder().decode(output));
      }finally{signal.removeEventListener('abort',cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
    }
    return raw;
  }

  private pruneSidecarCache(): void {
    while (this.sidecarCache.size > MAX_RESOLVED_SIDECAR_CACHE_ENTRIES) {
      const oldestResolved = [...this.sidecarCache].find(([, entry]) => entry.settled);
      // A burst of in-flight requests may temporarily exceed the cap. Their
      // completion path calls this method again; pending shared loads survive.
      if (!oldestResolved) return;
      this.sidecarCache.delete(oldestResolved[0]);
    }
  }

  private applyTransform(root: Entity, t: Transform): void {
    const [e, n, h] = t.position;
    const q: Quat = t.rotation;
    const r = enToRender([e, n, h]);
    root.setLocalPosition(r[0], r[1], r[2]);
    const rq = quatToRender(q);
    root.setLocalRotation(rq[0], rq[1], rq[2], rq[3]);
    // Manifest scale is E/N/H; render scale is X/Y/Z = E/H/N.
    root.setLocalScale(t.scale[0], t.scale[2], t.scale[1]);
  }

  /** One synchronous commit: scene children + support colliders swap together. */
  private atomicSwap(slot: ChunkSlot, staged: StagedTier, generation: number): void {
    const previous = slot.mounted;
    const preservedSupport = !!previous && previous.colliders === staged.colliders
      && previous.supportSurfaces === staged.supportSurfaces;
    const attached: Entity[] = [];
    try {
      for (const root of staged.roots) { this.sceneRoot.addChild(root); attached.push(root); }
      // Q2's static batcher requires attached source entities. Bind in this
      // synchronous atomic swap and retire the lease before destroying roots.
      // Only reviewed, byte-pinned tavern props are admitted.
      if(this.deps.enablePinnedQ2Clusters&&!slot.blocked.length){
        staged.pinnedQ2=[];
        for(const inst of slot.chunk.instances){
          if(inst.assetId!=='uw.town.town-core.tavern-captured.01'||this.preferredReplacementMembers.has(inst.instanceId)||staged.instancing?.members.includes(inst.instanceId))continue;
          const asset=slot.chunk.assets.find(a=>a.assetId===inst.assetId);
          const root=staged.roots.find(r=>r.name===inst.instanceId);
          const load=staged.loads.find(l=>l.visual.parent?.parent===root);
          if(!asset||!root||!load)continue;
          try{const lease=bindPinnedQ2Clusters(this.deps.app,root,asset,inst,load.key);if(lease)staged.pinnedQ2.push(lease)}
          catch{/* Q2 transaction restores the original V on failure. */}
        }
      }
    } catch (error) {
      staged.pinnedQ2?.splice(0).reverse().forEach(l=>l.release());
      staged.instancing?.release();
      for (const root of attached) { this.sceneRoot.removeChild(root); root.destroy(); }
      throw error;
    }

    if (!preservedSupport) {
      // Retain the old visuals and exact S recipe until every replacement
      // collider/provider has registered. Registration can fail (duplicate
      // provider IDs, invalid owner data); restore the old S lease on failure.
      if (previous) {
        for (const collider of previous.colliders) this.deps.support.remove(collider.id);
        for (const release of previous.surfaceLeases.splice(0)) release();
      }
      const insertedColliderIds: string[] = [];
      try {
        for (const collider of staged.colliders) {
          this.deps.support.insert(collider);
          insertedColliderIds.push(collider.id);
        }
        for (const surface of staged.supportSurfaces) staged.surfaceLeases.push(this.deps.support.registerSurface(surface));
      } catch (error) {
        // A failed insert may mean that this ID belongs to another owner.
        // Remove only entries this transaction actually installed; blindly
        // removing every staged ID would erase the conflicting owner's lease.
        for (const id of insertedColliderIds) this.deps.support.remove(id);
        for (const release of staged.surfaceLeases.splice(0)) release();
        if (previous) {
          for (const collider of previous.colliders) this.deps.support.insert(collider);
          for (const surface of previous.supportSurfaces) previous.surfaceLeases.push(this.deps.support.registerSurface(surface));
        }
        staged.pinnedQ2?.splice(0).reverse().forEach(l=>l.release());
        staged.instancing?.release();
        for (const root of attached) { this.sceneRoot.removeChild(root); root.destroy(); }
        throw error;
      }
    } else if (previous) staged.surfaceLeases = previous.surfaceLeases;

    // Only now is the replacement committed: old collision was replaced (or
    // deliberately reused for an LOD-only swap), so retire its V/leases alone.
    if (previous) this.releaseVisualTier(previous);
    slot.mounted = staged;
    slot.state = 'mounted';
    slot.lastLod = staged.lod;
    slot.generation = generation;
    const gateId = `domain-loader:${slot.chunk.chunkId}`;
    if (!slot.blocked.length && this.traversalGateIds.delete(gateId)) this.deps.support.removeTraversalGate(gateId);
  }

  /** Destroy an uncommitted tier; the old mounted tier is untouched. */
  private rollback(staged: StagedTier): void {
    staged.pinnedQ2?.splice(0).reverse().forEach(l=>l.release());
    staged.instancing?.release();
    staged.reservation?.release();
    for (const release of staged.surfaceLeases.splice(0)) release();
    for (const l of staged.loads) this.deps.containers.disposeInstance(l.entry, l.visual);
    for (const r of staged.roots) r.destroy();
    for (const l of staged.loads) this.deps.containers.release(l.key);
  }

  private releaseTier(tier: StagedTier): void {
    for (const c of tier.colliders) this.deps.support.remove(c.id);
    for (const release of tier.surfaceLeases.splice(0)) release();
    this.releaseVisualTier(tier);
  }

  private releaseVisualTier(tier: StagedTier): void {
    for(const c of tier.hlodPending?.values()??[])c.abort();
    for(const lease of tier.hlod?.values()??[])lease.release();
    tier.pinnedQ2?.splice(0).reverse().forEach(l=>l.release());
    tier.instancing?.release();
    tier.reservation?.release();
    for (const l of tier.loads) this.deps.containers.disposeInstance(l.entry, l.visual);
    for (const r of tier.roots) { this.sceneRoot.removeChild(r); r.destroy(); }
    for (const l of tier.loads) this.deps.containers.release(l.key);
  }

  /** Unmount one chunk and free all of its scene/support/lease resources. */
  unmountChunk(chunkId: string): boolean {
    const slot = this.slots.get(chunkId);
    if (!slot) return false;
    // An explicit retirement invalidates the entire preparation, not just
    // its local generation. Otherwise stale pins prevent later re-entry.
    const owner = this.preparingChunks.get(chunkId);
    if (owner) {
      this.preparingChunks.delete(chunkId);
      this.worksetReleases.get(owner)?.();
    }
    for(const retire of [...(this.scopedCompanions.get(chunkId)??[])])retire();
    slot.inFlight?.abort();
    slot.generation++;
    if (slot.mounted) {
      this.releaseTier(slot.mounted);
      slot.mounted = undefined;
    }
    slot.dynamicBlockers?.clear();
    slot.state = 'unloaded';
    slot.lastLod = -1;
    return true;
  }

  /** Retire a server-selected, unscoped D09 near workset after the actual
   * coordinator released its berth. The caller must still be on safe spine.
   * Removes planner and source-grid ownership so a nearby old ship cannot
   * be automatically remounted or retain its large triangle index. */
  removeD09NearChunk(chunkId:string):boolean{
    const slot=this.slots.get(chunkId);if(!slot||slot.chunk.domainId!=='weiyang-hub'||
      !/^original-weiyang-d09-(interceptor|escort|expedition|transport-engineering)$/.test(chunkId)||
      slot.chunk.portals?.length||slot.chunk.roomId||slot.chunk.layerId||slot.visualVariants||this.preparingChunks.has(chunkId))return false;
    if(!this.partition.removeUnscopedChunk(chunkId))return false;
    const keys=slot.mounted?.loads.map(l=>l.key)??[];
    this.unmountChunk(chunkId);
    // Retire idle decoded near-ship data immediately; shared active leases
    // are refused by ContainerRegistry.unload, so common AO survives.
    for(const key of keys)this.deps.containers.unload(key);this.deps.planner.remove(slot.chunk.domainId,chunkId);
    this.slots.delete(chunkId);this.admittedSourceGrids.delete(chunkId);this.mobileCoarseable.delete(slot);
    const gateId='domain-loader:'+chunkId;this.deps.support.removeTraversalGate(gateId);this.traversalGateIds.delete(gateId);
    const remaining=new Set([...this.slots.values()].flatMap(s=>s.chunk.assets.flatMap(a=>a.visual.lods.map(l=>l.uri))));
    for(const a of slot.chunk.assets)for(const l of a.visual.lods)if(!remaining.has(l.uri))this.admittedVisualPins.delete(l.uri);
    return true;
  }

  /** Domain exit: advance generation, cancel in-flight, unmount every chunk. */
  exitDomain(domainId: string): number {
    this.domainGeneration++;this.westTimings=[];
    let count = 0;
    for (const [id, slot] of this.slots) {
      if (slot.chunk.domainId !== domainId) continue;
      this.unmountChunk(id);
      const gateId = `domain-loader:${id}`;
      this.deps.support.removeTraversalGate(gateId);
      this.traversalGateIds.delete(gateId);
      count++;
    }
    return count;
  }

  /** One bounded streaming pump; call from the host frame loop. */
  updateFromFoot(foot: { east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }, request: DomainStreamRequest = {}): Promise<DomainLoadReport> {
    if (this.updateInFlight) {
      this.cancelObsoleteMounts(foot, request);
      return this.updateInFlight;
    }
    this.updateInFlight = this.updateStreamTick(foot, request).finally(() => { this.updateInFlight = undefined; });
    return this.updateInFlight;
  }

  private cancelObsoleteMounts(foot: { east: number; north: number }, request: DomainStreamRequest): void {
    // While an async stream tick is pending, only in-flight mounts can be
    // cancelled. Replanning every indexed chunk on every host frame is wasteful.
    for (const slot of this.pendingMounts) {
      const {domainId,chunkId}=slot.chunk;
      const controller=slot.inFlight;
      if(!controller||controller.signal.aborted||this.preparingChunks.has(chunkId))continue;
      if(request.activeDomains&&!request.activeDomains.has(domainId)){
        const neighbor=request.scenicNeighbors?.find(n=>n.domainId===domainId&&n.chunkId===chunkId);
        const p=neighbor&&this.deps.planner.observeChunk(domainId,chunkId,neighbor.foot);
        if(!p||p.tier==='unloaded')controller.abort();
        continue;
      }
      if(request.protectedChunkIds?.has(chunkId))continue;
      const wanted=(at:Parameters<ChunkStreamPlanner['observeChunk']>[2])=>{
        const plan=this.deps.planner.observeChunk(domainId,chunkId,at);
        return !!plan&&plan.tier!=='unloaded';
      };
      const at=request.domainFeet?request.domainFeet.get(domainId):foot;
      if(at&&wanted(at))continue;
      if(request.predictedFeet?.some(p=>p.domainId===domainId&&wanted(p)))continue;
      controller.abort();
    }
  }

  private async updateStreamTick(foot: { east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }, request: DomainStreamRequest): Promise<DomainLoadReport> {
    const domainEpoch=this.domainGeneration;
    const activeDomains = request.activeDomains ?? this.deps.planner.owners();
    const desired = new Map<string, ResidencyPlan>();
    const feet = new Map<string, { east: number; north: number; height?: number; frameId?: string; roomId?: string; layerId?: string }>();
    for (const domain of activeDomains) {
      const at = request.domainFeet ? request.domainFeet.get(domain) : foot;
      if (at) feet.set(domain,at);
    }
    const tierRank = { near: 0, middle: 1, far: 2, unloaded: 3 } as const;
    for (const [domain, at] of feet) {
      for (const plan of this.deps.planner.observe(at, new Set([domain]))) {
        const old = desired.get(plan.chunkId);
        if (!old || tierRank[plan.tier] < tierRank[old.tier]) desired.set(plan.chunkId, plan);
      }
    }
    const currentDesired=new Set([...desired.values()].filter(p=>p.tier!=='unloaded').map(p=>p.chunkId));
    for (const predicted of request.predictedFeet ?? []) {
      if (!activeDomains.has(predicted.domainId)) continue;
      for (const plan of this.deps.planner.observe(predicted, new Set([predicted.domainId]))) {
        const old = desired.get(plan.chunkId);
        if (!old || tierRank[plan.tier] < tierRank[old.tier]) desired.set(plan.chunkId, plan);
      }
    }

    // Explicit neighbor scenery is a low-priority speculative residency only.
    // It uses the same exact V/S slots (no duplicate renders), and the
    // authority/physics domain set remains unchanged.
    const scenicIds=new Set<string>();
    for(const n of request.scenicNeighbors??[]){
      const slot=this.slots.get(n.chunkId);
      if(!slot||slot.chunk.domainId!==n.domainId||activeDomains.has(n.domainId)||desired.has(n.chunkId))continue;
      const p=this.deps.planner.observeChunk(n.domainId,n.chunkId,n.foot);
      if(!p||p.tier==='unloaded')continue;
      desired.set(n.chunkId,p);scenicIds.add(n.chunkId);
    }

    // A host may suspend only an unmounted optional chunk after a resource
    // failure. Never remove an active lease or the ground under the player.
    for(const id of request.suspendedUnreadyChunkIds??[]){
      const slot=this.slots.get(id);
      if(slot&&!slot.mounted&&!this.preparingChunks.has(id)){desired.delete(id);slot.inFlight?.abort();}
    }
    // Current and predicted positions are observations of one desired state.
    // Merge first, then update planner hysteresis exactly once per chunk.
    for (const plan of desired.values()) {
      const slot = this.slots.get(plan.chunkId);
      if (slot) this.deps.planner.commit(slot.chunk.domainId, plan);
    }

    const protectedIds = new Set([...(request.protectedChunkIds ?? []), ...this.preparingChunks.keys()]);
    for (const slot of this.slots.values()) {
      const at = feet.get(slot.chunk.domainId);
      if (!slot.visualVariants && activeDomains.has(slot.chunk.domainId) && at
        && (!slot.chunk.frameId || slot.chunk.frameId === at.frameId)
        && (!slot.chunk.roomId || slot.chunk.roomId === at.roomId)
        && (!slot.chunk.layerId || slot.chunk.layerId === at.layerId)
        && at.east >= slot.chunk.bounds.min[0] && at.east <= slot.chunk.bounds.max[0]
        && at.north >= slot.chunk.bounds.min[1] && at.north <= slot.chunk.bounds.max[1]
        && (at.height === undefined || (at.height >= slot.chunk.bounds.min[2] && at.height <= slot.chunk.bounds.max[2]))) {
        protectedIds.add(slot.chunk.chunkId);
      }
      if (!activeDomains.has(slot.chunk.domainId) && !scenicIds.has(slot.chunk.chunkId) && !this.preparingChunks.has(slot.chunk.chunkId)) slot.inFlight?.abort();
    }

    const spatialPriority = new Map<string,number>();
    const addHints = (domain:string,at:{east:number;north:number;height?:number},rank:number) => {
      if (at.height === undefined) return;
      const hints = this.partition.hints(domain,{east:at.east,north:at.north,height:at.height});
      for (const id of hints.current) spatialPriority.set(id,Math.min(spatialPriority.get(id)??4,rank));
      for (const id of hints.adjacent) spatialPriority.set(id,Math.min(spatialPriority.get(id)??4,rank+1));
    };
    for (const [domain,at] of feet) addHints(domain,at,0);
    for (const at of request.predictedFeet??[]) if (activeDomains.has(at.domainId)) addHints(at.domainId,at,2);
    // Promote P already reached by a current observation without rebuilding.
    for(const id of new Set([...currentDesired,...protectedIds]))this.slots.get(id)?.mounted?.reservation?.setPredicted(false);
    const predictedOnly=(id:string)=>!currentDesired.has(id)&&!protectedIds.has(id);
    // Current coverage and local room hints precede predicted work. A small
    // finite number of independent chunk transactions may run together; each
    // still stages V/S off-scene and atomically swaps on its own success.
    // A visible adjoining seam is nearer than distant current scenery,
    // but never outranks required/grounded current geometry or blocks its
    // foreground transaction. Its budget still remains speculative.
    const required=(p:ResidencyPlan)=>!!this.deps.requireCompleteChunks?.has(p.chunkId)&&!scenicIds.has(p.chunkId);
    const predictionRank=(p:ResidencyPlan)=>Number(predictedOnly(p.chunkId)&&!scenicIds.has(p.chunkId));
    const rankPlan=(a:ResidencyPlan,b:ResidencyPlan)=>Number(!required(a))-Number(!required(b)) || Number(!protectedIds.has(a.chunkId))-Number(!protectedIds.has(b.chunkId)) || predictionRank(a)-predictionRank(b) || (spatialPriority.get(a.chunkId)??4)-(spatialPriority.get(b.chunkId)??4) || tierRank[a.tier]-tierRank[b.tier] || Number(!!this.slots.get(a.chunkId)?.visualVariants)-Number(!!this.slots.get(b.chunkId)?.visualVariants) || a.distance-b.distance;
    // Mobile moves only the visual middle→far boundary; residency, near detail,
    // collision, actor simulation, and traversal protection remain canonical.
    const visualLod=(p:ResidencyPlan)=>{
      const base=tierToLod(p.tier,this.maxLod);
      if(this.visualScale===1||p.tier!=='middle'||this.maxLod<2||protectedIds.has(p.chunkId))return base;
      const slot=this.slots.get(p.chunkId)!;
      const {middle,hysteresis}=this.deps.planner.policy;
      return this.mobileCoarseable.has(slot)&&p.distance>middle*this.visualScale+(slot.mounted?.lod===1?hysteresis:0)?2:base;
    };
    const candidates = [...desired.values()]
      .filter((p) => p.tier !== 'unloaded' && !this.preparingChunks.has(p.chunkId))
      .filter((p) => {
        const slot = this.slots.get(p.chunkId)!;
        // A slow off-foot mount is already doing its own atomic V/S transaction.
        // Do not cancel/restart it on each stream tick while another chunk loads.
        if(slot.inFlight)return false;
        if (!slot.mounted && slot.state === 'failed' && Date.now() < slot.retryAfterMs) return false;
        return !slot.mounted || slot.mounted.lod !== visualLod(p);
      })
      .sort(rankPlan);
    let retired=false;
    // A previously current chunk must not remain outside P accounting when
    // it becomes purely speculative. If P cannot hold it, retire that chunk.
    if(this.worksetBudget)for(const slot of this.slots.values()){
      const id=slot.chunk.chunkId,p=desired.get(id);
      if(slot.mounted&&p&&p.tier!=='unloaded'&&predictedOnly(id)&&!slot.mounted.reservation?.setPredicted(true)){
        this.unmountChunk(id);retired=true;break;
      }
    }
    const fits=(p:ResidencyPlan)=>!this.worksetBudget||this.worksetBudget.canReserve(p.chunkId,this.worksetResources(this.slots.get(p.chunkId)!,visualLod(p)),predictedOnly(p.chunkId));
    const first=candidates[0];
    if(!retired&&first&&!predictedOnly(first.chunkId)&&!fits(first)){
      // Prefer current coverage over obsolete or lower-priority resident
      // chunks, but never remove a protected source or the chunk being swapped.
      const victim=[...this.slots.values()].filter(s=>s.mounted&&s.chunk.chunkId!==first.chunkId&&!protectedIds.has(s.chunk.chunkId))
        .filter(s=>{const p=desired.get(s.chunk.chunkId);return !p||p.tier==='unloaded'||rankPlan(first,p)<0})
        .sort((a,b)=>{const x=desired.get(a.chunk.chunkId),y=desired.get(b.chunk.chunkId);return !x?-1:!y?1:rankPlan(y,x)})[0];
      if(victim){this.unmountChunk(victim.chunk.chunkId);retired=true}
    }
    const capacity=Math.max(0,this.maxConcurrentChunkMounts-this.pendingMounts.size);
    const mountQueue=retired||capacity===0?[]:candidates.filter(fits);
    if(request.firstBackgroundChunkId&&currentDesired.has(request.firstBackgroundChunkId)){
      const firstBackground=mountQueue.findIndex(p=>!protectedIds.has(p.chunkId)&&!this.deps.requireCompleteChunks?.has(p.chunkId));
      const preferred=mountQueue.findIndex(p=>p.chunkId===request.firstBackgroundChunkId);
      if(firstBackground>=0&&preferred>firstBackground)mountQueue.splice(firstBackground,0,...mountQueue.splice(preferred,1));
    }
    const mounts=mountQueue.slice(0,capacity);
    if (mounts.length) {
      const tasks=mounts.map(mount=>[mount,this.mountChunk(mount.chunkId,{
        lod:visualLod(mount),predicted:predictedOnly(mount.chunkId),
      })] as const);
      // Foreground/current-foot coverage remains synchronous for callers that
      // need a certified report. Adjacent/predicted/distant mounts keep their
      // own atomic transaction in flight and cannot extend the birth gate.
      const foreground=tasks.filter(([mount])=>!scenicIds.has(mount.chunkId)&&(protectedIds.has(mount.chunkId)||this.deps.requireCompleteChunks?.has(mount.chunkId)));
      const awaited=this.backgroundNonProtectedMounts?foreground:tasks;
      for(const [mount,task] of tasks)if(!awaited.some(([required])=>required.chunkId===mount.chunkId))void task.catch(()=>{});
      await Promise.all(awaited.map(([,task])=>task));
    } else if(!retired) {
      const evict = [...this.slots.values()].find((slot) =>
        (!activeDomains.has(slot.chunk.domainId)&&!scenicIds.has(slot.chunk.chunkId) || !desired.has(slot.chunk.chunkId) || desired.get(slot.chunk.chunkId)?.tier === 'unloaded')
        && slot.mounted && !protectedIds.has(slot.chunk.chunkId));
      if (evict) this.unmountChunk(evict.chunk.chunkId);
    }
    // An exit during an awaited mount has already retired its gates.
    // A stale stream tick must not reinstall them after that exit.
    if(domainEpoch===this.domainGeneration)this.syncTraversalGates(activeDomains);
    return this.report();
  }

  private syncTraversalGates(activeDomains: ReadonlySet<string>): void {
    const previous=new Set(this.traversalGateIds);
    for (const slot of this.slots.values()) {
      if (slot.visualVariants||!activeDomains.has(slot.chunk.domainId) || (slot.mounted && slot.state !== 'blocked')) continue;
      const id = `domain-loader:${slot.chunk.chunkId}`;
      previous.delete(id);
      // Indexed chunk bounds are immutable for a slot's lifetime. Existing
      // gates already have the identical source geometry and scope.
      if(this.traversalGateIds.has(id))continue;
      this.deps.support.setTraversalGate({
        id, domainId: slot.chunk.domainId, roomId: slot.chunk.roomId, layerId: slot.chunk.layerId,
        west: slot.chunk.bounds.min[0], east: slot.chunk.bounds.max[0],
        south: slot.chunk.bounds.min[1], north: slot.chunk.bounds.max[1],
        bottomH: slot.chunk.bounds.min[2], topH: slot.chunk.bounds.max[2],
      });
      this.traversalGateIds.add(id);
    }
    for(const id of previous){this.deps.support.removeTraversalGate(id);this.traversalGateIds.delete(id)}
  }

  getInstancingMembers(chunkId:string):readonly string[]{const tier=this.slots.get(chunkId)?.mounted;return [...(tier?.instancing?.members??[]),...(tier?.pinnedQ2?.map(l=>l.member)??[])]}
  get pinnedQ2Diagnostics(){return [...this.slots.values()].flatMap(s=>s.mounted?.pinnedQ2?.map(l=>({member:l.member,ms:l.ms,...l.stats}))??[])}
  get instancingDiagnostics(): InstancingStats {
    const stats:InstancingStats={clusters:0,instances:0,meshInstancesBefore:0,meshInstancesAfter:0,bufferBytes:0};
    for(const slot of this.slots.values()){
      const s=slot.mounted?.instancing?.stats;if(!s)continue;
      for(const k of Object.keys(stats) as (keyof InstancingStats)[])stats[k]+=s[k];
    }
    return stats;
  }
  reportChunk(slot: ChunkSlot): ChunkRuntime {
    const m = slot.mounted;
    return {
      chunkId: slot.chunk.chunkId,
      domainId: slot.chunk.domainId,
      state: slot.state,
      structural: { assets: slot.chunk.assets.length, instances: slot.chunk.instances.length },
      runtime: {
        sceneEntities: m?.roots.length ?? 0,
        colliders: (m?.walkableColliderCount ?? 0) + (m?.walkableSurfaceCount ?? 0),
        blockers: m ? m.colliders.length - m.walkableColliderCount + m.supportSurfaces.length - m.walkableSurfaceCount : 0,
        lod: m?.lod ?? -1,
      },
      blocked: [...slot.blocked],
      error: slot.error,
    };
  }

  report(): DomainLoadReport {
    let sa = 0, si = 0, se = 0, sc = 0;
    const blocked: string[] = [];
    const chunks: ChunkRuntime[] = [];
    for (const slot of this.slots.values()) {
      const r = this.reportChunk(slot);
      chunks.push(r);
      sa += r.structural.assets; si += r.structural.instances;
      se += r.runtime.sceneEntities; sc += r.runtime.colliders;
      blocked.push(...r.blocked.map((b) => `${slot.chunk.chunkId}: ${b}`));
    }
    const mounted = chunks.filter((c) => c.state === 'mounted').length;
    return {
      domainId: [...new Set([...this.slots.values()].map((s) => s.chunk.domainId))].join(','),
      structural: { chunks: this.slots.size, assets: sa, instances: si },
      runtime: { chunks: mounted, sceneEntities: se, colliders: sc },
      blocked, chunks,
    };
  }
}

// Local type alias kept out of the public surface to avoid a circular import.
