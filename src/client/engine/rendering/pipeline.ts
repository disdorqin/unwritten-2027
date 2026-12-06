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
  type Application,
  type Entity,
  type GraphicsDevice,
} from 'playcanvas';
import { decideCompile, type CompileDecision } from './materials';
import { FrameWindow, type SamplePhase } from '../diagnostics/q2/frame-window';
import { StageWindow } from '../diagnostics/q2/stage-window';
import { detectTimingCapabilities, type TimingCapabilities } from '../diagnostics/q2/capabilities';
import { assessBottleneck, formatLocalReport, type BottleneckAssessment } from '../diagnostics/q2/report';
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
  /** Interval between PlayCanvas application ticks; includes time outside engine. */
  frameMs: number;
  /** PlayCanvas update and render CPU phases, sampled after frameend. */
  cpuUpdateMs: number;
  cpuRenderMs: number;
  /** Asynchronous PlayCanvas profiler reading; not paired to this sample's frame id. */
  gpuMs: number | null;
  draws: number;
  triangles: number | null;
  /** PlayCanvas GPU-resource estimate, not an OS/device allocation query. */
  vramEstimatedBytes: number | null;
  /** Backward-compatible alias for vramEstimatedBytes. */
  vramBytes: number | null;
  t: number;
}

export interface PerfSummary {
  backend: string;
  /** null means the browser/backend did not expose a classifiable renderer. */
  software: boolean | null;
  frames: number;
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
  warmShaders(cameras: Entity[]): Promise<ShaderWarmupResult> {
    if (this.warmupPromise) return this.warmupPromise;
    const active = cameras.filter((entity) => entity.enabled && entity.camera?.enabled !== false);
    if (active.length === 0) return Promise.resolve({ status: 'skipped', cameraCount: 0, renderCpuMs: null, draws: null });

    // Ask PlayCanvas' normal frame loop for exactly one render. This exercises
    // the real visible camera/layers/material/pass variants in the device's
    // program cache; it never calls app.render() beside the host render loop.
    const wasAutoRender = this.app.autoRender;
    const wasRenderNextFrame = this.app.renderNextFrame;
    this.warmupPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (result: ShaderWarmupResult) => {
        if (settled) return;
        settled = true;
        this.app.off('frameend', onFrameEnd);
        this.app.autoRender = wasAutoRender;
        this.app.renderNextFrame = wasRenderNextFrame;
        this.cancelWarmup = null;
        this.warmupPromise = null;
        resolve(result);
      };
      const onFrameEnd = () => {
        const stats = this.app.stats as unknown as { cpuRenderTime?: number; drawCallCount?: number };
        const renderCpuMs = typeof stats.cpuRenderTime === 'number' && Number.isFinite(stats.cpuRenderTime)
          ? stats.cpuRenderTime : null;
        const draws = typeof stats.drawCallCount === 'number' && Number.isFinite(stats.drawCallCount) && stats.drawCallCount > 0
          ? stats.drawCallCount : null;
        finish({ status: 'rendered', cameraCount: active.length, renderCpuMs, draws });
      };
      this.cancelWarmup = () => finish({ status: 'skipped', cameraCount: active.length, renderCpuMs: null, draws: null });
      this.app.on('frameend', onFrameEnd);
      this.app.autoRender = false;
      this.app.renderNextFrame = true;
    });
    return this.warmupPromise;
  }

  destroy(): void {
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
  private readonly onFrameEnd = () => this.record();

  constructor(private readonly app: Application) {
    const gp = (app.graphicsDevice as unknown as { gpuProfiler?: { enabled: boolean } }).gpuProfiler;
    this.gpuProfiler = gp ?? null;
    this.previousProfilerEnabled = this.gpuProfiler?.enabled ?? false;
    if (this.gpuProfiler) this.gpuProfiler.enabled = true;
    this.app.on('frameend', this.onFrameEnd);
  }

  /** `frameend` is after PlayCanvas update/render; phase stats refer to real engine phases. */
  record(): void {
    if (this.destroyed) return;
    const stats = this.app.stats as unknown as {
      frameTime?: number; cpuUpdateTime?: number; cpuRenderTime?: number; gpuFrameTime?: number;
      drawCallCount?: number; primitiveCount?: number; vramTotalBytes?: number;
    };
    const finite = (value: number | undefined): number | null =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const frameMs = finite(stats.frameTime);
    const cpuUpdateMs = finite(stats.cpuUpdateTime);
    const cpuRenderMs = finite(stats.cpuRenderTime);
    if (frameMs === null || cpuUpdateMs === null || cpuRenderMs === null) return;
    const gpu = this.gpuProfiler?.enabled ? finite(stats.gpuFrameTime) : null;
    const frame = this.frame++;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const phase = hidden ? 'hidden' : this.loadingActivities.size > 0 ? 'loading' : this.phase;
    const draws = Number.isFinite(stats.drawCallCount) ? stats.drawCallCount! : 0;
    const triangles = finite(stats.primitiveCount);
    this.samples.push({
      frame,
      frameMs,
      cpuUpdateMs,
      cpuRenderMs,
      // PlayCanvas GPU time resolves asynchronously and may describe an older frame.
      gpuMs: gpu !== null && gpu > 0 ? gpu : null,
      draws,
      triangles,
      vramEstimatedBytes: finite(stats.vramTotalBytes),
      vramBytes: finite(stats.vramTotalBytes),
      t: performance.now(),
    });
    // Q2 does not attach PlayCanvas' asynchronous profiler value to the current
    // frame: no public frame ID proves that pairing, so its GPU bucket stays null.
    this.frameWindow.record({ frame, frameMs, cpuUpdateMs, cpuRenderMs, draws, triangles, phase,
      t: performance.now() });
    if (this.samples.length > 4096) this.samples.shift();
  }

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
    pending: number; budget: { samples: number; completed: number; failed: number; p95DrainMs: number; p95OvershootMs: number } }): void {
    this.stageWindow.recordStage({ stage: 'staging', ms: Math.max(0, input.elapsedMs) });
    this.stageWindow.recordQueueDepth(input.pending);
    this.stageWindow.recordOvershoot(input.overshootMs);
    this.stageWindow.ingestBudgetSummary(input.budget);
  }

  reset(): void { this.samples.length = 0; this.frame = 0; this.frameWindow.reset(); this.stageWindow.reset(); }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.off('frameend', this.onFrameEnd);
    if (this.gpuProfiler) this.gpuProfiler.enabled = this.previousProfilerEnabled;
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
    const frameWindow = this.frameWindow.summary();
    const stageWindow = this.stageWindow.summary();
    const capabilities = detectTimingCapabilities({ device: this.app.graphicsDevice as unknown as Record<string, unknown>,
      windowLike: globalThis as unknown as Record<string, unknown> });
    const reportInput = { frame: frameWindow, stage: stageWindow, capabilities, software, buildId: 'uw4-playcanvas-2.24.3' };
    return {
      backend, software,
      frames: this.samples.length,
      frameMs: stats(frames), cpuUpdateMs: stats(updates), cpuRenderMs: stats(renders),
      cpuMs: stats(updates),
      gpuMs: gpus.length > 0 ? stats(gpus) : null,
      gpuSamples: gpus.length,
      draws: last?.draws ?? 0,
      triangles: last?.triangles ?? null,
      vramEstimatedBytes: last?.vramEstimatedBytes ?? null,
      vramBytes: last?.vramEstimatedBytes ?? null,
      targetEvaluable: software === false,
      q2: { frame: frameWindow, stage: stageWindow, capabilities,
        assessment: assessBottleneck(reportInput), report: formatLocalReport(reportInput) },
    };
  }
}
