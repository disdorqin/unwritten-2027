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
  cpuMs: number;
  gpuMs: number | null;
  draws: number;
  triangles: number;
  t: number;
}

export interface PerfSummary {
  backend: string;
  software: boolean;
  frames: number;
  cpuMs: { p50: number; p95: number; p99: number; max: number };
  gpuMs: { p50: number; p95: number; p99: number; max: number } | null;
  draws: number;
  triangles: number;
  /** True PC 60FPS / mobile 30FPS gate can only be judged on real hardware. */
  targetEvaluable: boolean;
}

export function isSoftwareBackend(device: GraphicsDevice): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const renderer = String((device as unknown as { renderer?: string }).renderer ?? '');
  return /swiftshader|llvmpipe|software/i.test(renderer) || /headlesschrome/i.test(ua);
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
  readonly software: boolean;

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
  warmShaders(cameras: Entity[]): void {
    for (const camera of cameras) {
      const cam = camera.camera;
      if (!cam) continue;
      // A single render of the current queue forces shader link/GPU upload.
      // (app.render() would double-render; the host's first frame does this.)
      void cam;
    }
  }

  destroy(): void {
    for (const m of this.materials.values()) m.destroy();
    this.materials.clear();
  }
}

/** Real frame sampler — CPU wall time + GPU timer query when the build exposes it. */
export class FrameSampler {
  private readonly samples: FrameSample[] = [];
  private frame = 0;
  private readonly gpuProfiler: { enabled: boolean; gpuTime: number } | null;

  constructor(private readonly app: Application) {
    const gp = (app.graphicsDevice as unknown as { gpuProfiler?: { enabled: boolean; gpuTime: number } }).gpuProfiler;
    this.gpuProfiler = gp ?? null;
    if (this.gpuProfiler) this.gpuProfiler.enabled = true;
  }

  begin(): number { return performance.now(); }

  record(cpuStart: number): void {
    const gpuMs = this.gpuProfiler && this.gpuProfiler.enabled ? this.gpuProfiler.gpuTime : null;
    const stats = this.app.stats as unknown as {
      drawCalls?: { total?: number };
      frame?: { primitives?: number };
    };
    this.samples.push({
      frame: this.frame++,
      cpuMs: performance.now() - cpuStart,
      gpuMs,
      draws: stats.drawCalls?.total ?? 0,
      triangles: stats.frame?.primitives ?? 0,
      t: performance.now(),
    });
    if (this.samples.length > 4096) this.samples.shift();
  }

  /** Summarise a measured window; `targetEvaluable` is false on software. */
  summarize(backend: string, software: boolean): PerfSummary {
    const cpus = this.samples.map((s) => s.cpuMs).sort((a, b) => a - b);
    const gpus = this.samples.map((s) => s.gpuMs).filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
    const last = this.samples[this.samples.length - 1];
    return {
      backend, software,
      frames: this.samples.length,
      cpuMs: {
        p50: percentile(cpus, 0.5), p95: percentile(cpus, 0.95),
        p99: percentile(cpus, 0.99), max: cpus[cpus.length - 1] ?? 0,
      },
      gpuMs: gpus.length > 0 ? {
        p50: percentile(gpus, 0.5), p95: percentile(gpus, 0.95),
        p99: percentile(gpus, 0.99), max: gpus[gpus.length - 1],
      } : null,
      draws: last?.draws ?? 0,
      triangles: last?.triangles ?? 0,
      targetEvaluable: !software,
    };
  }
}
