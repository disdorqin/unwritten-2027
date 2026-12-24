/**
 * A-R06 rendering port: PlayCanvas-native material families, clustered lighting,
 * static instancing/merge decisions (from engine-perf pure core), shader first-use
 * warmup, and REAL frame sampling (CPU ms, GPU timer query when available,
 * draws/triangles from app.stats).
 *
 * Reuses engine-perf's renderer-independent `decideCompile` and the installed
 * official PlayCanvas Skills' conventions. It does NOT implement a second
 * renderer, and a SwiftShader/software backend is always labelled as such —
 * never presented as RTX4060 performance.
 */
import {
  StandardMaterial,
  Color,
  LIGHTTYPE_DIRECTIONAL,
  SEMANTIC_TEXCOORD1,
  type Application,
  type Entity,
  type GraphicsDevice,
} from 'playcanvas';
import { decideCompile, type CompileDecision } from './materials';
import { FrameWindow, type SamplePhase } from '../diagnostics/q2/frame-window';
import { StageWindow, type BudgetSummaryInput } from '../diagnostics/q2/stage-window';
import { detectTimingCapabilities, type TimingCapabilities } from '../diagnostics/q2/capabilities';
import { assessBottleneck, formatLocalReport, type BottleneckAssessment } from '../diagnostics/q2/report';
import { detectPcCapabilities, inventoryFromScene, PcShaderCompilePort, WebglProgramProbe, readPcCapabilities, observePcShaderFrame,
  type PcGraphicsDevicePort, type PcSceneMaterialPort } from './q2/pc-shader-adapter';
import { createWarmupSession, planWarmup, requestWarmupCancel, stepWarmup,
  type WarmupSession } from './q2/shader-warmup';
import {summarizeScenario, type ScenarioInput} from '../diagnostics/q2/scenario-capture';
import {runCoveredPrewarm,drainCoveredGpu,invalidateCoveredPrewarm,type CoveredPrewarmOptions} from './covered-prewarm';
import {observeDriverCalls} from './q2/driver-observer';
import {createMobileBudgetApplier} from './q2/mobile-budget-wiring';
import {createMobileQuality,mobileCoveredLimits} from './mobile-quality';
import type {MobileBudget,MobileCapabilityFactsInput} from './q2/mobile-tier';
import type { BatchDescriptor } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/rendering/batching';

export interface RenderProfile {
  clusteredLighting: boolean;
  shadows: boolean;
  dayNight: boolean;
  weather: 'none' | 'snow' | 'rain';
  backend: string;
}

export interface FrameSample {
  frame: number;
  phase?: SamplePhase;
  /** Interval between PlayCanvas application ticks; includes time outside engine. */
  frameMs: number;
  /** Actual postrender observed; undefined for manually injected samples. */
  rendered?:boolean;
  /** PlayCanvas update and render CPU phases, sampled after frameend. */
  cpuUpdateMs: number;
  cpuRenderMs: number;
  /** Asynchronous PlayCanvas profiler reading; not paired to this sample's frame id. */
  gpuMs: number | null;
  draws: number;
  triangles: number | null;
  /** PlayCanvas GPU-resource estimate, not an OS/device allocation query. */
  vramEstimatedBytes: number | null;
  vramBreakdownEstimatedBytes: { textures: number | null; vertexBuffers: number | null;
    indexBuffers: number | null; uniformBuffers: number | null; storageBuffers: number | null };
  /** Backward-compatible alias for vramEstimatedBytes. */
  vramBytes: number | null;
  t: number;
}

export interface PerfSummary {
  backend: string;
  /** null means the browser/backend did not expose a classifiable renderer. */
  software: boolean | null;
  frames: number;
  /** Rendered cadence, not simulation/update tick rate. Active contiguous intervals only. */
  displayCadence:{rendered:number;skipped:number;unknown:number;intervalSamples:number;fps:number|null;p95Ms:number|null;p99Ms:number|null;maxMs:number|null};
  frameMs: { p50: number; p95: number; p99: number; max: number };
  cpuUpdateMs: { p50: number; p95: number; p99: number; max: number };
  cpuRenderMs: { p50: number; p95: number; p99: number; max: number };
  /** Backward-compatible alias for CPU update time; not whole-frame time. */
  cpuMs: { p50: number; p95: number; p99: number; max: number };
  /** Unpaired asynchronous PlayCanvas timer results in the current sample window. */
  gpuMs: { p50: number; p95: number; p99: number; max: number } | null;
  gpuSamples: number;
  draws: number;
  triangles: number | null;
  /** Last PlayCanvas GPU-resource estimate, not a device allocation query. */
  vramEstimatedBytes: number | null;
  vramBreakdownEstimatedBytes: FrameSample['vramBreakdownEstimatedBytes'];
  vramBytes: number | null;
  /** True PC 60FPS / mobile 30FPS gate can only be judged on real hardware. */
  targetEvaluable: boolean;
  /** Q2 fixed-bucket report fed by actual PlayCanvas frame and BudgetQueue observations. */
  q2: { frame: ReturnType<FrameWindow['summary']>; stage: ReturnType<StageWindow['summary']>;
    capabilities: TimingCapabilities; assessment: BottleneckAssessment; report: string };
}

export interface ShaderWarmupResult {
  status: 'rendered' | 'skipped';
  cameraCount: number;
  renderCpuMs: number | null;
  draws: number | null;
  q2?: Q2ShaderEvidenceSummary;
}

export interface Q2ShaderEvidenceSummary {
  backend: 'webgl2' | 'webgpu' | 'unknown';
  renderer: string | null;
  software: boolean | null;
  variants: number;
  ready: number;
  failed: number;
  unverifiable: number;
  skipped: number;
  scheduledSteps: number;
  realReady: boolean;
  unknownInputCount: number;
  unknownInputs: readonly string[];
  versionMismatchCount: number;
  versionMismatches: readonly string[];
  /** Exact observed frame scope, not all possible future shader variants. */
  nativeFrame?: {frame:number;observedDraws:number;submittedDraws:number|null;driver:{upload:{calls:number;cpuMs:number};compile:{calls:number;cpuMs:number}};unobservedDraws:number|null;
    /** CPU wall milestones, not display-present timestamps or GPU timer queries. */
    timing:{requestToRenderStartMs:number|null;renderStartToFrameEndMs:number|null;requestToFrameEndMs:number;evidenceAfterFrameEndMs:number;requestToEvidenceMs:number}};
}

const Q2_DIAGNOSTIC_SAMPLE_LIMIT = 64;

export type ScheduleShaderEvidenceStep = (id: string, run: () => void, signal: AbortSignal) => Promise<void>;

type Q2ShaderPortDevice = PcGraphicsDevicePort & { renderer?: string; gl?: WebGL2RenderingContext | null;
  extParallelShaderCompile?: { COMPLETION_STATUS_KHR: number } | null };

/** Enumerate only shader programs attached to actual mounted PlayCanvas render/model components. */
function inspectRenderedMaterials(app: Application): { materials: PcSceneMaterialPort[];
  programsByMaterial: Map<string, Set<WebGLProgram>>; chunksVersion: string | null;
  glslCustomChunks: boolean; wgslCustomChunks: boolean } {
  const root = app.root as unknown as { findComponents?: (type: string) => unknown[] } | undefined;
  const components = [...(root?.findComponents?.('render') ?? []), ...(root?.findComponents?.('model') ?? [])] as unknown as Array<{
    meshInstances?: Array<Record<string, any>>;
    model?: { meshInstances?: Array<Record<string, any>> };
  }>;
  const seen = new Set<object>();
  const materials: PcSceneMaterialPort[] = [];
  const programsByMaterial = new Map<string, Set<WebGLProgram>>();
  const customVersions: string[] = [];
  let customCount = 0;
  let glslCustomChunks = true;
  let wgslCustomChunks = true;
  const sceneLightCount = (app.scene as unknown as { lights?: unknown[] }).lights?.length;
  for (const component of components) {
    for (const instance of component.meshInstances ?? component.model?.meshInstances ?? []) {
      if (!instance || seen.has(instance)) continue;
      seen.add(instance);
      const material = instance.material as Record<string, any> | undefined;
      if (!material) continue;
      const materialId = `mesh-instance:${String(instance.id ?? materials.length)}:material:${String(material.id ?? material.name ?? 'unnamed')}`;
      const formatElements = instance.mesh?.vertexBuffer?.format?.elements as Array<{ semantic?: string }> | undefined;
      const hasUv1 = formatElements?.some((element) => element.semantic === SEMANTIC_TEXCOORD1) === true;
      const features: string[] = [];
      if (instance.instancingData) features.push('instancing');
      if (instance.skinInstance) features.push('skin');
      if (instance.morphInstance) features.push('morph');
      if (hasUv1) features.push('uv2');
      if (material.lightMap) features.push('lightmap');
      const textureSlots = ['diffuseMap', 'normalMap', 'emissiveMap', 'opacityMap', 'metalnessMap', 'aoMap', 'lightMap']
        .filter((key) => material[key] != null);
      const customChunks = material.hasShaderChunks === true;
      if (customChunks) {
        customCount++;
        const version = material.shaderChunksVersion;
        customVersions.push(typeof version === 'string' ? version : 'unknown');
        glslCustomChunks &&= (material.shaderChunks?.glsl?.size ?? 0) > 0;
        wgslCustomChunks &&= (material.shaderChunks?.wgsl?.size ?? 0) > 0;
      }
      const alpha = typeof material.alphaTest === 'number' && material.alphaTest > 0
        ? 'test' : typeof material.blendType === 'number' ? (material.blendType === 0 ? 'opaque' : 'blend') : 'unknown';
      materials.push({ materialId, pass: 'unknown', alpha,
        lightCount: Number.isFinite(sceneLightCount) ? sceneLightCount! : 0,
        shadows: app.scene.lighting?.shadowsEnabled === true,
        clusteredLighting: app.scene.clusteredLightingEnabled === true,
        vertexFeatures: features, textureSlots, customChunks,
      });
      const programSet = new Set<WebGLProgram>();
      const shaderCache = instance._shaderCache;
      if (shaderCache && typeof shaderCache.values === 'function') {
        for (const cached of shaderCache.values() as Iterable<Record<string, any>>) {
          const program = cached?.shader?.impl?.glProgram as WebGLProgram | undefined;
          if (program) programSet.add(program);
        }
      }
      programsByMaterial.set(materialId, programSet);
    }
  }
  const distinctVersions = [...new Set(customVersions)];
  return { materials, programsByMaterial,
    chunksVersion: customCount === 0 ? '2.24' : distinctVersions.length === 1 ? distinctVersions[0]! : null,
    glslCustomChunks: customCount > 0 && glslCustomChunks,
    wgslCustomChunks: customCount > 0 && wgslCustomChunks };
}

async function verifyRenderedQ2Shaders(app: Application, signal: AbortSignal,
  scheduleStep?: ScheduleShaderEvidenceStep): Promise<Q2ShaderEvidenceSummary> {
  const controller = new AbortController();
  const abortFromOwner = () => controller.abort();
  if (signal.aborted) controller.abort();
  else signal.addEventListener('abort', abortFromOwner, { once: true });
  const device = app.graphicsDevice as unknown as Q2ShaderPortDevice;
  const inspected = inspectRenderedMaterials(app);
  const caps = detectPcCapabilities(device, { shaderChunksVersion: inspected.chunksVersion,
    hasGlslChunks: inspected.glslCustomChunks, hasWgslChunks: inspected.wgslCustomChunks });
  const inventory = inventoryFromScene(inspected.materials, caps);
  const programForVariant = new Map<string, WebGLProgram | null>();
  for (const variant of inventory.variants) {
    const programs = new Set<WebGLProgram>();
    for (const id of variant.sourceMaterialIds) for (const program of inspected.programsByMaterial.get(id) ?? []) programs.add(program);
    programForVariant.set(variant.key, programs.size === 1 ? [...programs][0]! : null);
  }
  const port = new PcShaderCompilePort({ backend: caps.backend,
    parallelCompileAvailable: caps.parallelCompileAvailable,
    createProbe: (variant) => {
      const program = programForVariant.get(variant.key);
      if (caps.backend === 'webgl2' && device.gl && program) return new WebglProgramProbe(device, program);
      // There is no exact material→program mapping (or per-variant WebGPU submit
      // trace). Keep the attempt visible but unverifiable instead of borrowing a
      // different draw's currently-bound program.
      return { isComplete: () => true, evidence: () => ({ linkStatus: null, submitted: false,
        source: null, error: null }) };
    },
  });
  const plan = planWarmup(inventory, port, { maxAttemptsPerStep: 1 });
  let session: WarmupSession = createWarmupSession(plan);
  let step = 0;
  let scheduledSteps = 0;
  const deadline = performance.now() + 8000;
  try {
    while (session.phase !== 'done' && session.phase !== 'cancelled' && !controller.signal.aborted && performance.now() < deadline) {
      const advance = () => {
        scheduledSteps += 1;
        session = stepWarmup(session, plan, port, { remainingAttempts: 1 });
      };
      if (scheduleStep) {
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        const timedOut = await Promise.race([
          scheduleStep(`q2-shader-evidence:${++step}`, advance, controller.signal).then(() => false),
          new Promise<boolean>((resolve) => { timeoutId = setTimeout(() => resolve(true), Math.max(1, deadline - performance.now())); }),
        ]);
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        if (timedOut) { controller.abort(); break; }
      }
      else advance();
    }
  } catch { /* queue cancellation/teardown leaves pending variants unverifiable */ }
  signal.removeEventListener('abort', abortFromOwner);
  if (session.phase !== 'done' && !controller.signal.aborted) controller.abort();
  if (session.phase !== 'done') session = requestWarmupCancel(session, port);
  return { backend: caps.backend, renderer: caps.renderer, software: caps.software,
    variants: plan.totalVariants,
    ready: session.records.filter((record) => record.verdict === 'ready').length,
    failed: session.records.filter((record) => record.verdict === 'failed').length,
    unverifiable: session.records.filter((record) => record.verdict === 'unverifiable').length + Math.max(0, plan.totalVariants - session.records.length),
    skipped: plan.skipped.length, scheduledSteps, realReady: session.realReady,
    unknownInputCount: inventory.unknownInputs.length,
    unknownInputs: inventory.unknownInputs.slice(0, Q2_DIAGNOSTIC_SAMPLE_LIMIT),
    versionMismatchCount: inventory.versionMismatches.length,
    versionMismatches: inventory.versionMismatches.slice(0, Q2_DIAGNOSTIC_SAMPLE_LIMIT) };
}

export function isSoftwareBackend(device: GraphicsDevice): boolean | null {
  const raw = device as unknown as { renderer?: string; gl?: WebGL2RenderingContext };
  let renderer = String(raw.renderer ?? '');
  if (!renderer && raw.gl) {
    try {
      const extension = raw.gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL?: number } | null;
      const value = extension?.UNMASKED_RENDERER_WEBGL;
      if (value !== undefined) renderer = String(raw.gl.getParameter(value) ?? '');
    } catch { /* renderer disclosure is optional and privacy-restricted */ }
  }
  if (/swiftshader|llvmpipe|software|microsoft basic render|warp/i.test(renderer)) return true;
  if (/nvidia|geforce|radeon|amd|intel|apple|mali|adreno|qualcomm|arm/i.test(renderer)) return false;
  return null;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[i];
}

/** PlayCanvas-native render configuration. Call once at host startup. */
export class RenderPipeline {
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly decisions = new Map<string, CompileDecision>();
  private warmupPromise: Promise<ShaderWarmupResult> | null = null;
  private cancelWarmup: (() => void) | null = null;
  private coveredPrewarmAbort: AbortController | null = null;
  private coveredFinalFrame=false;
  private mobileQualityCleanup?:()=>void;
  private mobileQualityBudget?:MobileBudget;
  readonly software: boolean | null;

  constructor(private readonly app: Application, profile: RenderProfile) {
    this.software = isSoftwareBackend(app.graphicsDevice);
    // Clustered lighting is the modern PlayCanvas default for many lights.
    this.app.scene.clusteredLightingEnabled = profile.clusteredLighting;
    // Shadow policy lives on Scene.lighting (LightingParams) in Engine 2.24.
    if (profile.clusteredLighting && profile.shadows) {
      this.app.scene.lighting.shadowsEnabled = true;
    }
    this.app.scene.ambientLight = new Color(0.22, 0.24, 0.28);
    this.app.scene.exposure = profile.dayNight ? 1.0 : 1.0;
    // Shadows are per-light; the host adds lights and this profile only sets policy.
    this.configureDecodersHint();
  }

  /** Install after the host's own update handler and sampler, before app.start().
   * Only the normal mobile host opts in. Covers and explicit redraws take
   * precedence; the original simulation/network update always runs. */
  installMobileQuality(sampler:FrameSampler,options:{
    facts:MobileCapabilityFactsInput;active:()=>boolean;now?:()=>number;minimumPixelRatio?:number;
    pairedWorkMs?:(frame:FrameSample)=>number|null;
    /**
     * Optional container registry, so the tier's cache budget can actually be applied. The tier is
     * only known after device probing, which is later than registry construction, so the limit has
     * to move at runtime. Omit it and the cache item stays `not-wired` rather than claiming to work.
     */
    cacheRegistry?:{setCacheLimits(l:{maxIdleContainers?:number;maxIdleBytes?:number}):void;
      cacheLimits():{maxIdleContainers:number;maxIdleBytes:number}};
    /** Actual visual-tier planner, not a second HLOD or collision system. */
    lodPlanner?:{setVisualDistanceScale(scale:number):void;visualDistanceScale():number};
  }){
    if(this.mobileQualityCleanup)throw Error('mobile quality already installed');
    const app=this.app,device=app.graphicsDevice,baseRatio=device.maxPixelRatio;
    const now=options.now??(()=>performance.now());
    const idle=()=>options.active()&&!this.warmupPromise&&!this.coveredPrewarmAbort;
    const result=createMobileQuality(options.facts,{applyScale:scale=>{
      const ratio=baseRatio*scale;
      if(device.maxPixelRatio===ratio)return;
      this.invalidatePrewarmCoverage();device.maxPixelRatio=ratio;app.updateCanvasSize();
    }},Math.min(1,Math.max(0,(options.minimumPixelRatio??0)/baseRatio)));
    const controller=result.controller;if(!controller)return result;
    this.mobileQualityBudget=controller.budget;
    // A budget is a ceiling: never turn decorative lights into shadow casters.
    // Streamed lights use the locked engine component-system lifecycle.
    type ShadowLight={castShadows:boolean;shadowResolution:number;numCascades:number;type?:string};
    type ShadowTarget={enabled:boolean;cascades:number;resolution:number};
    const originalSceneShadows=app.scene.lighting?.shadowsEnabled===true;
    const originalLights=new Map<ShadowLight,{castShadows:boolean;shadowResolution:number;numCascades:number}>();
    const shadowLights=()=>{
      const root=(app as unknown as {root?:{findComponents?:unknown}}).root;
      return root&&typeof root.findComponents==='function'?root.findComponents('light') as ShadowLight[]:[];
    };
    const remember=(light:ShadowLight)=>{
      if(!originalLights.has(light))originalLights.set(light,{castShadows:light.castShadows,shadowResolution:light.shadowResolution,numCascades:light.numCascades});
    };
    for(const light of shadowLights())remember(light);
    let shadowTarget:ShadowTarget=controller.budget.shadows;
    const capLight=(light:ShadowLight)=>{
      remember(light);const original=originalLights.get(light)!;
      light.castShadows=original.castShadows&&originalSceneShadows&&shadowTarget.enabled;
      if(!light.castShadows)return;
      light.shadowResolution=Math.min(original.shadowResolution,shadowTarget.resolution);
      if(light.type==='directional')light.numCascades=Math.min(original.numCascades,shadowTarget.cascades);
    };
    const applyShadows=(target:ShadowTarget)=>{
      shadowTarget=target;
      if(app.scene.lighting)app.scene.lighting.shadowsEnabled=originalSceneShadows&&target.enabled;
      for(const light of originalLights.keys())capLight(light);
    };
    const readShadows=()=>{
      const enabled=app.scene.lighting?.shadowsEnabled===true;
      const active=enabled?[...originalLights.keys()].filter(l=>l.castShadows):[];
      return {enabled,resolution:Math.max(0,...active.map(l=>l.shadowResolution)),
        cascades:Math.max(0,...active.filter(l=>l.type==='directional').map(l=>l.numCascades))};
    };
    const lightSystem=(app as unknown as {systems?:{light?:{on:(name:string,fn:(entity:unknown,light:ShadowLight)=>void)=>unknown;off:(name:string,fn:(entity:unknown,light:ShadowLight)=>void)=>unknown}}}).systems?.light;
    let shadowDirty=false;
    const onLightAdded=(_:unknown,light:ShadowLight)=>{capLight(light);shadowDirty=true;};
    const onLightRemoved=(_:unknown,light:ShadowLight)=>{originalLights.delete(light);shadowDirty=true;};
    lightSystem?.on('add',onLightAdded);lightSystem?.on('beforeremove',onLightRemoved);
    const cacheRegistry=options.cacheRegistry;
    const initialCacheLimits=cacheRegistry?.cacheLimits();
    const lodPlanner=options.lodPlanner,initialLodScale=lodPlanner?.visualDistanceScale();
    // One port set, reused by the retry, so a re-apply does not silently drop the cache item.
    const budgetPorts={
      applyShadows,readShadows,
      ...(lodPlanner?{applyLod:(target:{distanceScale:number})=>lodPlanner.setVisualDistanceScale(target.distanceScale),readLod:()=>lodPlanner.visualDistanceScale()}:{}),
      ...(cacheRegistry?{
        applyCache:(t:{lruEntries:number;maxBytes:number})=>cacheRegistry.setCacheLimits({maxIdleContainers:t.lruEntries,maxIdleBytes:t.maxBytes}),
        readCache:()=>{const l=cacheRegistry.cacheLimits();return {lruEntries:l.maxIdleContainers,maxBytes:l.maxIdleBytes}}
      }:{})
    };
    let shadowWiring=createMobileBudgetApplier(controller.budget,budgetPorts).apply();
    // The real component system reports late lights; bare harnesses have no
    // system, so do just one late scan. Re-read once per changed frame.
    let scannedFallback=!!lightSystem||originalLights.size>0;
    const reapplyShadows=()=>{
      if(!scannedFallback){const lights=shadowLights();if(lights.length){scannedFallback=true;for(const light of lights)remember(light);shadowDirty=true;}}
      if(!shadowDirty)return;shadowDirty=false;
      shadowWiring=createMobileBudgetApplier(controller.budget,budgetPorts).apply();
    };
    let skipped=false,rendered=false,tickAt:number|null=null,disposed=false;
    const restore=()=>{if(skipped){app.autoRender=true;skipped=false;}};
    const onUpdate=()=>{
      reapplyShadows();
      restore();rendered=false;tickAt=now();
      if(!idle()||sampler.samplingPhase!=='active'){controller.suspend(tickAt);return;}
      controller.resume(tickAt);
      if(app.autoRender&&!app.renderNextFrame&&!controller.shouldDraw(tickAt)){
        app.autoRender=false;skipped=true;
      }
    };
    const onPostRender=()=>{rendered=true;};
    const onFrameEnd=()=>{
      restore();
      if(tickAt===null)return;
      const phase=idle()?sampler.samplingPhase:'loading';
      const frame=sampler.latestFrame;
      controller.observe({rendered,frameMs:frame?.frameMs??0,t:tickAt,phase,
        workMs:rendered&&frame?options.pairedWorkMs?.(frame):null});
    };
    const cleanup=()=>{
      if(disposed)return;disposed=true;
      restore();app.off('update',onUpdate);app.off('postrender',onPostRender);app.off('frameend',onFrameEnd);
      controller.dispose();this.mobileQualityCleanup=undefined;this.mobileQualityBudget=undefined;
      lightSystem?.off('add',onLightAdded);lightSystem?.off('beforeremove',onLightRemoved);
      if(app.scene.lighting)app.scene.lighting.shadowsEnabled=originalSceneShadows;
      for(const [light,original] of originalLights){light.castShadows=original.castShadows;light.shadowResolution=original.shadowResolution;if(light.type==='directional')light.numCascades=original.numCascades;}
      originalLights.clear();
      if(initialCacheLimits)cacheRegistry?.setCacheLimits(initialCacheLimits);
      if(initialLodScale!==undefined)lodPlanner?.setVisualDistanceScale(initialLodScale);
      if(device.maxPixelRatio!==baseRatio){this.invalidatePrewarmCoverage();device.maxPixelRatio=baseRatio;app.updateCanvasSize();}
    };
    app.on('update',onUpdate);app.on('postrender',onPostRender);app.on('frameend',onFrameEnd);
    this.mobileQualityCleanup=cleanup;
    // A getter, not a snapshot: the report is re-taken once the lights exist, and the host reads
    // this later. Returning the first result would report an empty-scene attempt forever.
    return {...result,dispose:cleanup,get budgetWiring(){return shadowWiring;}};
  }

  private configureDecodersHint(): void {
    // Decoder init stays the owner's one-time call in assets/registry; this is
    // only a marker so a future profiler can correlate shader warmup with GPU upload.
  }

  /** Resolve a material family to a native StandardMaterial (cached, cloned-safe). */
  material(spec: {
    id: string; color: number; roughness: number; metalness: number;
    transparent?: boolean; emissive?: number;
  }): StandardMaterial {
    const existing = this.materials.get(spec.id);
    if (existing) return existing;
    const mat = new StandardMaterial();
    if (spec.metalness > 0) mat.useMetalness = true;
    mat.diffuse.set(
      ((spec.color >> 16) & 0xff) / 255,
      ((spec.color >> 8) & 0xff) / 255,
      (spec.color & 0xff) / 255,
    );
    mat.gloss = 1 - spec.roughness;
    mat.metalness = spec.metalness;
    if (spec.transparent) { mat.blendType = 2; mat.opacity = 0.5; }
    if (spec.emissive !== undefined) {
      mat.emissive.set(
        ((spec.emissive >> 16) & 0xff) / 255,
        ((spec.emissive >> 8) & 0xff) / 255,
        (spec.emissive & 0xff) / 255,
      );
    }
    mat.update();
    this.materials.set(spec.id, mat);
    return mat;
  }

  /** Record the compile decision for an asset kind (delegated to pure core). */
  decide(assetId: string, kind: string, desc: BatchDescriptor): CompileDecision {
    const decision = decideCompile(kind, desc);
    this.decisions.set(assetId, decision);
    return decision;
  }

  /**
   * Shader first-use warmup. PlayCanvas compiles lazily; forcing a first render
   * of the scene before the measured window avoids charging long-frame shader
   * linking to the first gameplay frame. Uses the device's real program cache.
   */
  warmShaders(cameras: Entity[], scheduleEvidenceStep?: ScheduleShaderEvidenceStep): Promise<ShaderWarmupResult> {
    if (this.warmupPromise) return this.warmupPromise;
    if(this.coveredPrewarmAbort&&!this.coveredFinalFrame)return Promise.resolve({status:'skipped',cameraCount:0,renderCpuMs:null,draws:null});
    const active = cameras.filter((entity) => entity.enabled && entity.camera?.enabled !== false);
    if (active.length === 0) return Promise.resolve({ status: 'skipped', cameraCount: 0, renderCpuMs: null, draws: null });

    // Ask PlayCanvas' normal frame loop for exactly one render. This exercises
    // the real visible camera/layers/material/pass variants in the device's
    // program cache; it never calls app.render() beside the host render loop.
    const wasAutoRender = this.app.autoRender;
    const wasRenderNextFrame = this.app.renderNextFrame;
    const evidenceAbort = new AbortController();
    const graphics=this.app.graphicsDevice;
    const requestedAt=performance.now();let renderStartedAt:number|null=null;
    // The locked Friend Q2 adapter observes only the requested actual host
    // frame. No extra render, and no stale _shaderCache program attribution.
    // Structural test devices retain the old explicitly unverifiable path.
    const realDevice=(graphics.isWebGL2||graphics.isWebGPU)&&typeof (graphics as unknown as {draw?:unknown}).draw==='function';
    let observation:ReturnType<typeof observePcShaderFrame>|undefined;
    let stopDriver:ReturnType<typeof observeDriverCalls>|undefined;
    let captureFailure:string|undefined;
    const startEvidence=()=>{
      if(!realDevice||observation||captureFailure)return;
      renderStartedAt=performance.now();
      try{
        observation=observePcShaderFrame(graphics,this.app.frame);
        stopDriver=observeDriverCalls(graphics);
      }catch(e){captureFailure=String(e);observation?.finish(e);stopDriver?.()}
    };
    const stopEvidence=(error?:unknown)=>{
      this.app.off('framerender',startEvidence);
      observation?.finish(error);
      return stopDriver?.()??{upload:{calls:0,cpuMs:0},compile:{calls:0,cpuMs:0}};
    };
    this.warmupPromise = new Promise((resolve) => {
      let settled = false;
      let policyRestored=false;
      const restoreRenderPolicy = (clearCancel = true) => {
        this.app.off('frameend', onFrameEnd);
        this.app.off('framerender',startEvidence);
        if(!policyRestored){this.app.autoRender=wasAutoRender;this.app.renderNextFrame=wasRenderNextFrame;policyRestored=true}
        if (clearCancel) this.cancelWarmup = null;
      };
      const finish = (result: ShaderWarmupResult) => {
        if (settled) return;
        settled = true;
        restoreRenderPolicy();
        this.warmupPromise = null;
        resolve(result);
      };
      const onFrameEnd = () => {
        const endedAt=performance.now();
        const stats = this.app.stats as unknown as { cpuRenderTime?: number; drawCallCount?: number };
        const renderCpuMs = typeof stats.cpuRenderTime === 'number' && Number.isFinite(stats.cpuRenderTime)
          ? stats.cpuRenderTime : null;
        const currentDraws=(this.app.graphicsDevice as unknown as {_drawCallsPerFrame?:number})._drawCallsPerFrame??stats.drawCallCount;
        const draws=typeof currentDraws==='number'&&Number.isFinite(currentDraws)&&currentDraws>0?currentDraws:null;
        // Keep the cancellation hook alive while Q2 evidence steps are still
        // queued; destroy() must abort those tasks after the render completes.
        restoreRenderPolicy(false);
        const driver=stopEvidence();
        const nativeEvidence=async():Promise<Q2ShaderEvidenceSummary>=>{
          const caps=readPcCapabilities(graphics);
          const rows=observation&&!captureFailure?await observation.results():[];
          const observedDraws=rows.reduce((n,r)=>n+r.draws,0);
          const submittedDraws=caps.backend==='webgpu'?rows.reduce((n,r)=>n+(r.submittedDraws??0),0):null;
          const ready=rows.filter(r=>!r.error&&r.linkStatus===true&&(caps.backend==='webgl2'?r.source==='webgl2-link-status':r.source==='webgpu-pipeline-submit'&&r.submitted===true&&r.submittedDraws===r.draws)).length;
          const failed=rows.filter(r=>r.error||r.linkStatus===false).length;
          const unobservedDraws=draws===null?null:Math.max(0,draws-observedDraws);
          const evidenceAt=performance.now();
          const unknownInputs=captureFailure?[captureFailure]:!rows.length?['no-native-draw-evidence']:[];
          return {backend:caps.backend,renderer:caps.renderer,software:caps.software,variants:rows.length,ready,failed,unverifiable:rows.length-ready-failed,skipped:0,scheduledSteps:0,
            realReady:!evidenceAbort.signal.aborted&&rows.length>0&&ready===rows.length&&draws!==null&&observedDraws===draws,
            unknownInputCount:unknownInputs.length,unknownInputs,versionMismatchCount:caps.versionMatchesLock===false?1:0,versionMismatches:caps.versionMatchesLock===false?[String(caps.engineVersion)]:[],
            nativeFrame:{frame:observation?.frame??this.app.frame,observedDraws,submittedDraws,driver,unobservedDraws,
              timing:{requestToRenderStartMs:renderStartedAt===null?null:renderStartedAt-requestedAt,renderStartToFrameEndMs:renderStartedAt===null?null:endedAt-renderStartedAt,requestToFrameEndMs:endedAt-requestedAt,evidenceAfterFrameEndMs:evidenceAt-endedAt,requestToEvidenceMs:evidenceAt-requestedAt}}};
        };
        void (realDevice?nativeEvidence():verifyRenderedQ2Shaders(this.app, evidenceAbort.signal, scheduleEvidenceStep))
          .then((q2) => finish({ status: 'rendered', cameraCount: active.length, renderCpuMs, draws, q2 }))
          .catch(() => finish({ status: 'rendered', cameraCount: active.length, renderCpuMs, draws }));
      };
      this.cancelWarmup = () => {
        evidenceAbort.abort();
        stopEvidence('cancelled');
        finish({ status: 'skipped', cameraCount: active.length, renderCpuMs: null, draws: null });
      };
      if(realDevice)this.app.on('framerender',startEvidence);
      this.app.on('frameend', onFrameEnd);
      this.app.autoRender = false;
      this.app.renderNextFrame = true;
    });
    return this.warmupPromise;
  }

  /** Budgeted Q2 draw-readiness and actual GPU completion under the host's
   * loading/input guard. The final full frame remains the ordinary warmShaders
   * frame so per-frame native evidence is never inferred from the plan. */
  private async withCoveredPreparation<T>(options:CoveredPrewarmOptions,run:(guarded:CoveredPrewarmOptions,remaining:()=>number)=>Promise<T>):Promise<T>{
    if(this.coveredPrewarmAbort||this.warmupPromise||!options.isLoadingCovered())throw Error('covered preparation requires idle covered host');
    const timeout=options.timeoutMs??20000;
    if(!Number.isFinite(timeout)||timeout<=0)throw Error('invalid covered preparation timeout');
    const deadline=performance.now()+timeout,abort=new AbortController();
    const fromOwner=()=>abort.abort(options.signal.reason);
    const cancel=()=>this.cancelWarmup?.();
    const remaining=()=>Math.max(1,deadline-performance.now());
    const isLoadingCovered=()=>!abort.signal.aborted&&performance.now()<deadline&&options.isLoadingCovered();
    options.signal.throwIfAborted();
    options.signal.addEventListener('abort',fromOwner,{once:true});
    abort.signal.addEventListener('abort',cancel,{once:true});
    this.coveredPrewarmAbort=abort;
    const timer=setTimeout(()=>abort.abort(Error('covered preparation deadline exceeded')),timeout);
    try{
      const mobileLimits=this.mobileQualityBudget?mobileCoveredLimits(this.mobileQualityBudget,options):{};
      const result=await run({...options,...mobileLimits,signal:abort.signal,isLoadingCovered},remaining);
      abort.signal.throwIfAborted();if(!isLoadingCovered())throw Error('covered preparation guard lost');
      return result;
    }finally{
      clearTimeout(timer);options.signal.removeEventListener('abort',fromOwner);abort.signal.removeEventListener('abort',cancel);
      this.coveredFinalFrame=false;this.coveredPrewarmAbort=null;
    }
  }

  async warmCoveredFirstTurn(camera:Entity, options:CoveredPrewarmOptions){
    if(!camera.camera||!camera.enabled)throw Error('covered first turn requires active camera');
    return this.withCoveredPreparation(options,async(guarded,remaining)=>{
      const prewarm=await runCoveredPrewarm(this.app,{...guarded,mountedDelta:false,rebaseStartupDraws:true,timeoutMs:remaining()});
      guarded.signal.throwIfAborted();if(!guarded.isLoadingCovered())throw Error('loading guard lost before full frame');
      this.coveredFinalFrame=true;
      let pending:Promise<ShaderWarmupResult>;
      try{pending=this.warmShaders([camera])}finally{this.coveredFinalFrame=false}
      const finalFrame=await pending;
      guarded.signal.throwIfAborted();if(!guarded.isLoadingCovered()||finalFrame.status!=='rendered')throw Error('covered first-turn full frame cancelled');
      const finalDrain=await drainCoveredGpu(this.app,{...guarded,timeoutMs:remaining()});
      return {prewarm,finalFrame,finalDrain,ready:finalFrame.q2?.realReady===true&&finalDrain.status==='drained'};
    });
  }

  /** Same pipeline lock and cancellation as startup, no duplicate final full
   * draw: the receiving region's changed draw set is fenced under its cover. */
  warmCoveredMountedDelta(options:CoveredPrewarmOptions){
    return this.withCoveredPreparation(options,(guarded,remaining)=>runCoveredPrewarm(this.app,{...guarded,mountedDelta:true,timeoutMs:remaining()}));
  }

  /** Call before a material/pass/quality revision changes. Weak identity
   * coverage is only valid for the same graphics settings. */
  invalidatePrewarmCoverage():void{
    invalidateCoveredPrewarm(this.app);
    this.coveredPrewarmAbort?.abort(Error('render pass or quality revision changed'));
  }

  /** Warm the actual host's approved view set while its loading cover and input
   * guard are still active. No extra camera, no extra application, no teleport
   * or authority change; restore the original pose on every exit. The caller
   * chooses a small source-authored route, not arbitrary whole-map rendering. */
  async warmShaderCoverage(camera:Entity, views:readonly {position:readonly [number,number,number];target:readonly [number,number,number]}[],
    options:{signal:AbortSignal;isLoadingCovered:()=>boolean;onViewReady?:(index:number,result:ShaderWarmupResult)=>void}) {
    const {signal,isLoadingCovered,onViewReady}=options;
    if(this.coveredPrewarmAbort||this.warmupPromise||!views.length||views.length>8||!camera.camera||!camera.enabled||!isLoadingCovered())throw Error('shader coverage requires an idle covered host camera');
    if(views.some(v=>![...v.position,...v.target].every(Number.isFinite)||v.position.every((x,i)=>x===v.target[i])))throw Error('invalid shader coverage view');
    const position=camera.getLocalPosition().clone(),rotation=camera.getLocalRotation().clone();
    const rows:ShaderWarmupResult[]=[];
    const abort=()=>this.cancelWarmup?.();
    signal.throwIfAborted();signal.addEventListener('abort',abort,{once:true});
    try{
      for(let i=0;i<views.length;i++){
        signal.throwIfAborted();if(!isLoadingCovered())throw Error('shader coverage lost input/loading guard');
        const v=views[i];camera.setPosition(...v.position);camera.lookAt(...v.target);
        const row=await this.warmShaders([camera]);
        signal.throwIfAborted();if(!isLoadingCovered()||row.status!=='rendered')throw Error('shader coverage cancelled');
        rows.push(row);onViewReady?.(i,row);
      }
      return {rows,observedOnly:true as const,ready:rows.every(r=>r.q2?.realReady===true)};
    }finally{
      signal.removeEventListener('abort',abort);camera.setLocalPosition(position);camera.setLocalRotation(rotation);
    }
  }

  /** Cancel only the pending ordinary one-shot frame/evidence lease.
   * Covered preparation owns its separate signal and must cancel through it. */
  cancelOrdinaryWarmup(): void {
    if(!this.coveredPrewarmAbort)this.cancelWarmup?.();
  }

  destroy(): void {
    this.mobileQualityCleanup?.();
    this.coveredPrewarmAbort?.abort();
    this.cancelWarmup?.();
    for (const m of this.materials.values()) m.destroy();
    this.materials.clear();
  }
}

/** Real frame sampler — CPU wall time + GPU timer query when the build exposes it. */
export class FrameSampler {
  private readonly samples: FrameSample[] = [];
  private readonly frameWindow = new FrameWindow(4096);
  private readonly stageWindow = new StageWindow();
  private phase: SamplePhase = 'active';
  private readonly loadingActivities = new Set<symbol>();
  private frame = 0;
  private readonly gpuProfiler: { enabled: boolean } | null;
  private readonly previousProfilerEnabled: boolean;
  private destroyed = false;
  private renderedThisTick=false;
  private readonly onPostRender=()=>{this.renderedThisTick=true};
  private readonly onFrameEnd = () => {this.record(this.renderedThisTick);this.renderedThisTick=false};

  constructor(private readonly app: Application, private readonly readStreamingBudget?:()=>BudgetSummaryInput) {
    const gp = (app.graphicsDevice as unknown as { gpuProfiler?: { enabled: boolean } }).gpuProfiler;
    this.gpuProfiler = gp ?? null;
    this.previousProfilerEnabled = this.gpuProfiler?.enabled ?? false;
    if (this.gpuProfiler) this.gpuProfiler.enabled = true;
    this.app.on('postrender',this.onPostRender);
    this.app.on('frameend', this.onFrameEnd);
  }

  /** `frameend` is after PlayCanvas update/render; phase stats refer to real engine phases. */
  record(renderedThisTick?:boolean): void {
    if (this.destroyed) return;
    const stats = this.app.stats as unknown as {
      frameTime?: number; cpuUpdateTime?: number; cpuRenderTime?: number; gpuFrameTime?: number;
      drawCallCount?: number; primitiveCount?: number; vramTotalBytes?: number;
      vramTextureBytes?: number; vramVertexBufferBytes?: number; vramIndexBufferBytes?: number;
      vramUniformBufferBytes?: number; vramStorageBufferBytes?: number;
    };
    const finite = (value: number | undefined): number | null =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const frameMs = finite(stats.frameTime);
    const cpuUpdateMs = finite(stats.cpuUpdateTime);
    // PC 2.24.3 copies _drawCallsPerFrame into app.stats at the
    // beginning of the NEXT tick, then resets the device counter.
    // At frameend the direct counter describes this frame. No-render
    // ticks must not reuse the preceding CPU render time.
    const currentDraws=finite((this.app.graphicsDevice as unknown as {_drawCallsPerFrame?:number})._drawCallsPerFrame);
    const nativeFrame=currentDraws!==null;
    const cpuRenderMs = nativeFrame&&renderedThisTick===false?0:finite(stats.cpuRenderTime);
    if (frameMs === null || cpuUpdateMs === null || cpuRenderMs === null) return;
    const gpu = this.gpuProfiler?.enabled ? finite(stats.gpuFrameTime) : null;
    const frame = this.frame++;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const phase = hidden ? 'hidden' : this.loadingActivities.size > 0 ? 'loading' : this.phase;
    const draws = currentDraws??(Number.isFinite(stats.drawCallCount)?stats.drawCallCount!:0);
    // No current-frame primitive getter is exposed by this locked build.
    const triangles = nativeFrame?null:finite(stats.primitiveCount);
    this.samples.push({
      frame,
      phase,
      frameMs,
      rendered:renderedThisTick,
      cpuUpdateMs,
      cpuRenderMs,
      // PlayCanvas GPU time resolves asynchronously and may describe an older frame.
      gpuMs: gpu !== null && gpu > 0 ? gpu : null,
      draws,
      triangles,
      vramEstimatedBytes: finite(stats.vramTotalBytes),
      vramBreakdownEstimatedBytes: {
        textures: finite(stats.vramTextureBytes),
        vertexBuffers: finite(stats.vramVertexBufferBytes),
        indexBuffers: finite(stats.vramIndexBufferBytes),
        uniformBuffers: finite(stats.vramUniformBufferBytes),
        storageBuffers: finite(stats.vramStorageBufferBytes),
      },
      vramBytes: finite(stats.vramTotalBytes),
      t: performance.now(),
    });
    // Q2 does not attach PlayCanvas' asynchronous profiler value to the current
    // frame: no public frame ID proves that pairing, so its GPU bucket stays null.
    this.frameWindow.record({ frame, frameMs, cpuUpdateMs, cpuRenderMs, draws, triangles, phase,
      t: performance.now() });
    if (this.samples.length > 4096) this.samples.shift();
  }

  /** Q2 local exact-rank capture, only on demand after measurement; no RUM or
   * asynchronous profiler values are attributed to an unpaired frame. */
  captureScenario(input:Omit<ScenarioInput,'frames'|'gpuSamples'>) {
    return summarizeScenario({...input,frames:this.samples.map(s=>({frame:s.frame,frameMs:s.frameMs,cpuUpdateMs:s.cpuUpdateMs,cpuRenderMs:s.cpuRenderMs,draws:s.draws,triangles:s.triangles,vramBytes:s.vramEstimatedBytes,phase:s.phase}))});
  }

  get samplingPhase():SamplePhase {
    return typeof document!=='undefined'&&document.visibilityState==='hidden'?'hidden':this.loadingActivities.size>0?'loading':this.phase;
  }
  get latestFrame():FrameSample|undefined{return this.samples[this.samples.length-1];}
  setPhase(phase: SamplePhase): void { this.phase = phase; }

  /** Mark real asynchronous host work as loading; overlapping work cannot
   * prematurely return the frame classification to active. */
  beginLoading(): () => void {
    const activity = Symbol('frame-sampler-loading');
    this.loadingActivities.add(activity);
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.loadingActivities.delete(activity);
    };
  }

  recordStreamingFrame(input: { elapsedMs: number; overshootMs: number; completed: number; failed: number;
    pending: number; budget?: BudgetSummaryInput }): void {
    this.stageWindow.recordStage({ stage: 'staging', ms: Math.max(0, input.elapsedMs) });
    this.stageWindow.recordQueueDepth(input.pending);
    this.stageWindow.recordOvershoot(input.overshootMs);
    if(input.budget)this.stageWindow.ingestBudgetSummary(input.budget);
  }

  reset(): void { this.samples.length = 0; this.frame = 0; this.frameWindow.reset(); this.stageWindow.reset(); }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.off('frameend', this.onFrameEnd);
    this.app.off('postrender',this.onPostRender);
    if (this.gpuProfiler) this.gpuProfiler.enabled = this.previousProfilerEnabled;
  }

  /** HUD and full diagnostics share Q2 evidence; HUD does not need exact-rank sorts. */
  q2Summary(software: boolean | null): PerfSummary['q2'] {
    // Budget percentiles are exact on diagnostic demand, never on each frame.
    if(this.readStreamingBudget)this.stageWindow.ingestBudgetSummary(this.readStreamingBudget());
    const frameWindow = this.frameWindow.summary();
    const stageWindow = this.stageWindow.summary();
    const capabilities = detectTimingCapabilities({ device: this.app.graphicsDevice as unknown as Record<string, unknown>,
      windowLike: globalThis as unknown as Record<string, unknown> });
    const reportInput = { frame: frameWindow, stage: stageWindow, capabilities, software, buildId: 'uw4-playcanvas-2.24.3' };
    return { frame: frameWindow, stage: stageWindow, capabilities,
      assessment: assessBottleneck(reportInput), report: formatLocalReport(reportInput) };
  }

  /** Summarise real tick, update, render and asynchronous GPU measurements. */
  summarize(backend: string, software: boolean | null): PerfSummary {
    const frames = this.samples.map((s) => s.frameMs).sort((a, b) => a - b);
    const updates = this.samples.map((s) => s.cpuUpdateMs).sort((a, b) => a - b);
    const renders = this.samples.map((s) => s.cpuRenderMs).sort((a, b) => a - b);
    const gpus = this.samples.map((s) => s.gpuMs).filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
    const last = this.samples[this.samples.length - 1];
    const stats = (values: number[]) => ({
      p50: percentile(values, 0.5), p95: percentile(values, 0.95),
      p99: percentile(values, 0.99), max: values[values.length - 1] ?? 0,
    });
    let rendered=0,skipped=0,unknown=0,elapsed=0,hasPrevious=false;
    const intervals:number[]=[];
    for(const s of this.samples){
      if(s.phase!=='active'||s.rendered===undefined){if(s.phase==='active')unknown++;hasPrevious=false;elapsed=0;continue;}
      if(s.rendered)rendered++;else skipped++;
      if(hasPrevious)elapsed+=s.frameMs;
      if(s.rendered){if(hasPrevious&&elapsed>0)intervals.push(elapsed);elapsed=0;hasPrevious=true;}
    }
    const span=intervals.reduce((a,b)=>a+b,0);
    intervals.sort((a,b)=>a-b);
    const displayCadence={rendered,skipped,unknown,intervalSamples:intervals.length,
      fps:span>0?1000*intervals.length/span:null,
      p95Ms:intervals.length?percentile(intervals,.95):null,p99Ms:intervals.length?percentile(intervals,.99):null,
      maxMs:intervals.length?intervals[intervals.length-1]:null};
    return {
      backend, software,
      frames: this.samples.length,
      displayCadence,
      frameMs: stats(frames), cpuUpdateMs: stats(updates), cpuRenderMs: stats(renders),
      cpuMs: stats(updates),
      gpuMs: gpus.length > 0 ? stats(gpus) : null,
      gpuSamples: gpus.length,
      draws: last?.draws ?? 0,
      triangles: last?.triangles ?? null,
      vramEstimatedBytes: last?.vramEstimatedBytes ?? null,
      vramBreakdownEstimatedBytes: last?.vramBreakdownEstimatedBytes ?? {
        textures: null, vertexBuffers: null, indexBuffers: null, uniformBuffers: null, storageBuffers: null,
      },
      vramBytes: last?.vramEstimatedBytes ?? null,
      targetEvaluable: software === false,
      q2: this.q2Summary(software),
    };
  }
}
