/**
 * Q2 real PlayCanvas 2.24.3 shader adapter.
 *
 * This is NOT a second warmup system. It implements the Q2 injected
 * ShaderCompilePort against a REAL PlayCanvas GraphicsDevice and the AB-owned
 * RenderPipeline.warmShaders() one-shot frame path (renderNextFrame + frameend).
 * Q2 never creates its own Application, never calls app.render() beside the
 * host loop and never edits AB's pipeline.ts / vertical-slice-main.ts.
 *
 * Truth rules (same as the Q2 pure core):
 *  - backend/parallel-compile are feature-detected on the injected device;
 *  - a variant is "ready" only with first-hand WebGL2 LINK_STATUS / WebGPU
 *    pipeline evidence captured from the real device after a real render;
 *  - software/SwiftShader backends are labelled, never sold as RTX4060;
 *  - claim-only results stay unverifiable and never flip visualReadyClaimed.
 */
import { ShaderChunks, version as pcVersion, type GraphicsDevice, type Shader } from 'playcanvas';
import {
  REQUIRED_SHADER_VERSION,
  buildVariantSignature,
  inventoryVariants,
  type ShaderMaterialSpec,
  type VariantInventory,
  type VariantSignature,
  type ShaderLanguage,
} from './shader-variants';
import type {
  ShaderCompileEvidence,
  ShaderCompilePort,
  CompileAttempt,
  AttemptStatus,
  WarmupBackend,
} from './shader-warmup';

/** Minimal real device surface we read. Declared structurally, no playcanvas import. */
export interface PcGraphicsDevicePort {
  readonly isWebGL2: boolean;
  readonly isWebGPU: boolean;
  readonly gl?: WebGL2RenderingContext | null;
  /** PlayCanvas 2.24 real device exposes extParallelShaderCompile internally. */
  readonly extParallelShaderCompile?: { COMPLETION_STATUS_KHR: number } | null;
  /** PlayCanvas renderer disclosure, may be absent. */
  readonly renderer?: string;
}

export interface PcCapabilities {
  backend: WarmupBackend;
  parallelCompileAvailable: boolean;
  webgl2: boolean;
  webgpu: boolean;
  renderer: string | null;
  software: boolean | null;
  fallbackAdapter: boolean | null;
  engineVersion: string | null;
  shaderChunksVersion: string | null;
  glslChunksDeclared: boolean | null;
  wgslChunksDeclared: boolean | null;
  versionMatchesLock: boolean | null;
}

function detectSoftware(renderer: string | null): boolean | null {
  if (!renderer) return null;
  if (/swiftshader|llvmpipe|software|microsoft basic render|warp/i.test(renderer)) return true;
  if (/nvidia|geforce|radeon|amd|intel|apple|mali|adreno|qualcomm|arm/i.test(renderer)) return false;
  return null;
}

/**
 * Feature-detect the real device. `getShaderChunks` is an injected accessor so
 * Q2 does not statically import playcanvas; AB/host passes the real
 * `ShaderChunks.get(device, lang)` backed function.
 */
export function detectPcCapabilities(
  device: PcGraphicsDevicePort,
  options: {
    engineVersion?: string | null;
    shaderChunksVersion?: string | null;
    hasGlslChunks?: boolean;
    hasWgslChunks?: boolean;
    renderer?: string | null;
  } = {},
): PcCapabilities {
  const backend: WarmupBackend = device.isWebGPU ? 'webgpu' : device.isWebGL2 ? 'webgl2' : 'unknown';
  let parallel = false;
  if (backend === 'webgl2') {
    const gl = device.gl;
    const ext = device.extParallelShaderCompile;
    if (gl && typeof gl.getExtension === 'function') {
      parallel = Boolean(gl.getExtension('KHR_parallel_shader_compile')) || Boolean(ext);
    }
  }
  const version = options.shaderChunksVersion ?? null;
  return {
    backend,
    parallelCompileAvailable: parallel,
    webgl2: device.isWebGL2 === true,
    webgpu: device.isWebGPU === true,
    renderer: options.renderer ?? device.renderer ?? null,
    fallbackAdapter: null,
    software: detectSoftware(options.renderer ?? device.renderer ?? null),
    engineVersion: options.engineVersion ?? null,
    shaderChunksVersion: version,
    glslChunksDeclared: options.hasGlslChunks ?? null,
    wgslChunksDeclared: options.hasWgslChunks ?? null,
    versionMatchesLock: options.engineVersion == null ? null : options.engineVersion === '2.24.3',
  };
}

/** The engine registers its language-specific chunk source maps in AppBase.init.
 * The API contract is the running engine major.minor. Individual material overrides
 * carry their own declaration and are checked separately in the inventory. */
export function readPcCapabilities(device: GraphicsDevice, renderer?: string | null): PcCapabilities {
  const languageHasSources = (language: ShaderLanguage): boolean =>
    Array.from(ShaderChunks.get(device, language).values()).some((source) => typeof source === 'string' && source.length > 0);
  const native = device as unknown as PcGraphicsDevicePort & {
    gpuAdapter?: { info?: { description?: string; vendor?: string; architecture?: string; isFallbackAdapter?: boolean } };
  };
  const info = native.gpuAdapter?.info;
  const gl = native.gl;
  const debug = gl?.getExtension('WEBGL_debug_renderer_info');
  const disclosed = debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
  const identity = info?.description || [info?.vendor, info?.architecture].filter(Boolean).join(' ') || null;
  const caps = detectPcCapabilities(native, {
    renderer: renderer || disclosed || identity, engineVersion: pcVersion,
    shaderChunksVersion: /^\d+\.\d+/.exec(pcVersion)?.[0] ?? null,
    hasGlslChunks: languageHasSources('glsl'), hasWgslChunks: languageHasSources('wgsl'),
  });
  caps.fallbackAdapter = info?.isFallbackAdapter ?? null;
  return caps;
}

/** A real material/entity surface we read to build variant signatures. */
export interface PcSceneMaterialPort {
  materialId: string;
  pass?: ShaderMaterialSpec['pass'];
  alpha?: ShaderMaterialSpec['alpha'];
  lightCount: number;
  shadows: boolean;
  clusteredLighting?: boolean;
  vertexFeatures: readonly string[];
  textureSlots: readonly string[];
  customChunks?: boolean;
  shaderChunksVersion?: string;
  glslChunksDeclared?: boolean;
  wgslChunksDeclared?: boolean;
  programKey?: string;
  workingSet?: ShaderMaterialSpec['workingSet'];
}

/** Build real variant specs from an actual scene material enumeration. */
export function specsFromSceneMaterials(
  materials: readonly PcSceneMaterialPort[],
  caps: PcCapabilities,
): ShaderMaterialSpec[] {
  return materials.map((m) => ({
    materialId: m.materialId,
    pass: m.pass,
    alpha: m.alpha,
    lightCount: m.lightCount,
    shadows: m.shadows,
    clusteredLighting: m.clusteredLighting,
    vertexFeatures: m.vertexFeatures.filter((f): f is NonNullable<ShaderMaterialSpec['vertexFeatures'][number]> =>
      ['instancing', 'skin', 'morph', 'uv2', 'lightmap', 'unknown'].includes(f)),
    textureSlots: m.textureSlots,
    customChunks: m.customChunks,
    programKey: m.programKey,
    shaderChunksVersion: m.customChunks ? m.shaderChunksVersion : caps.shaderChunksVersion ?? undefined,
    glslChunksDeclared: m.customChunks ? m.glslChunksDeclared : caps.glslChunksDeclared === true,
    wgslChunksDeclared: m.customChunks ? m.wgslChunksDeclared : caps.wgslChunksDeclared === true,
    workingSet: m.workingSet,
  }));
}

export function inventoryFromScene(
  materials: readonly PcSceneMaterialPort[],
  caps: PcCapabilities,
): VariantInventory {
  return inventoryVariants(specsFromSceneMaterials(materials, caps));
}

/**
 * Ties one real variant to a first-hand GPU evidence probe.
 *
 * WebGL2: a `glProgram` is linked by the real device; readiness is read from
 * `gl.getProgramParameter(program, LINK_STATUS)` after AB's render frame, with
 * `KHR_parallel_shader_compile` COMPLETION_STATUS_KHR used as the NON-BLOCKING
 * poll (never a synchronous link-status spin that would reintroduce the hitch).
 * WebGPU: `submitted` comes from a real pipeline submit observed on the device.
 */
export interface RealEvidenceProbe {
  /** True only after a real render/submit produced first-hand evidence. */
  isComplete(): boolean;
  evidence(): ShaderCompileEvidence;
  cancel?(): void;
}

export interface PcPortOptions {
  backend: WarmupBackend;
  parallelCompileAvailable: boolean;
  /** Create a fresh first-hand probe for a real compile attempt. */
  createProbe: (variant: VariantSignature, language: ShaderLanguage) => RealEvidenceProbe;
  /** Cancel hook forwarded to the real device/probe when Q2 cancels warmup. */
  onCancel?: (attempt: CompileAttempt) => void;
}

/**
 * A ShaderCompilePort whose attempts are backed by real probes. The caller
 * supplies probes from the real PlayCanvas device; no synthetic LINK_STATUS.
 */
export class PcShaderCompilePort implements ShaderCompilePort {
  private readonly probes = new Map<string, RealEvidenceProbe>();

  private nextAttempt = 0;

  constructor(private readonly options: PcPortOptions) {}

  backend(): WarmupBackend { return this.options.backend; }

  parallelCompileAvailable(): boolean { return this.options.parallelCompileAvailable; }

  beginCompile(variant: VariantSignature, language: ShaderLanguage): CompileAttempt {
    const attempt: CompileAttempt = {
      id: `pc-${this.options.backend}-${++this.nextAttempt}`,
      variantKey: variant.key,
      language,
    };
    this.probes.set(attempt.id, this.options.createProbe(variant, language));
    return attempt;
  }

  poll(attempt: CompileAttempt): AttemptStatus {
    const probe = this.probes.get(attempt.id);
    if (!probe) return 'failed';
    if (!probe.isComplete()) return 'pending';
    const ev = probe.evidence();
    if (ev.error || ev.linkStatus === false) return 'failed';
    return 'complete';
  }

  evidence(attempt: CompileAttempt): ShaderCompileEvidence {
    const probe = this.probes.get(attempt.id);
    if (!probe) return { linkStatus: null, submitted: false, source: null, error: 'no-real-probe' };
    return probe.evidence();
  }

  cancel(attempt: CompileAttempt): void {
    this.probes.get(attempt.id)?.cancel?.();
    this.options.onCancel?.(attempt);
    this.release(attempt);
  }

  release(attempt: CompileAttempt): void {
    this.probes.delete(attempt.id);
  }
}

/**
 * WebGL2 first-hand probe over a real glProgram. Readiness uses
 * COMPLETION_STATUS_KHR when the extension exists (non-blocking), otherwise a
 * single post-render LINK_STATUS read. Errors and source are recorded verbatim.
 */
export class WebglProgramProbe implements RealEvidenceProbe {
  private error: string | null = null;
  private complete = false;
  private readonly extension;
  private cached?: ShaderCompileEvidence;

  constructor(
    private readonly device: PcGraphicsDevicePort,
    private readonly program: WebGLProgram,
  ) {
    this.extension = device.extParallelShaderCompile ?? device.gl?.getExtension('KHR_parallel_shader_compile');
  }

  isComplete(): boolean {
    if (this.complete) return true;
    const gl = this.device.gl;
    if (!gl) { this.error = 'no-webgl2-context'; this.complete = true; return true; }
    const ext = this.extension;
    if (ext) {
      // Non-blocking completion query; no sleep, no synchronous link poll.
      try {
        if (gl.isContextLost()) this.error = 'context-lost';
        else if (!gl.getProgramParameter(this.program, ext.COMPLETION_STATUS_KHR)) return false;
      } catch (err) { this.error = String(err); }
    }
    this.complete = true;
    return true;
  }

  evidence(): ShaderCompileEvidence {
    const gl = this.device.gl;
    if (!gl) return { linkStatus: null, submitted: false, source: null, error: this.error ?? 'no-webgl2-context' };
    if (!this.complete) return { linkStatus: null, submitted: false, source: null, error: 'probe-incomplete' };
    if (this.cached) return this.cached;
    if (this.error) return { linkStatus: null, submitted: false, source: null, error: this.error };
    let linkStatus: boolean | null = null;
    try {
      const status = gl.getProgramParameter(this.program, gl.LINK_STATUS);
      linkStatus = typeof status === 'boolean' ? status : null;
      if (!linkStatus) this.error = String(gl.getProgramInfoLog(this.program) ?? 'link-failed');
    } catch (err) {
      this.error = String(err);
    }
    return this.cached = {
      linkStatus,
      submitted: false,
      source: 'webgl2-link-status',
      error: this.error,
    };
  }
}

/** Compatibility for old boolean-only callers. A boolean cannot identify the submitted pipeline. */
export class WebgpuSubmitProbe implements RealEvidenceProbe {
  constructor(private readonly claimedSubmission: boolean, private readonly error: string | null = null) {}
  isComplete(): boolean { return true; }
  evidence(): ShaderCompileEvidence {
    return { linkStatus: null, submitted: false, source: this.claimedSubmission ? 'claim-only' : null, error: this.error };
  }
}

/** Summarise a real GLB/glTF primitive's contribution to a variant signature. */
export function primitiveVertexFeatures(input: {
  hasInstancing?: boolean;
  hasSkin?: boolean;
  hasMorph?: boolean;
  hasUv1?: boolean;
  lightmap?: boolean;
}): string[] {
  const features: string[] = [];
  if (input.hasInstancing) features.push('instancing');
  if (input.hasSkin) features.push('skin');
  if (input.hasMorph) features.push('morph');
  if (input.hasUv1) features.push('uv2');
  if (input.lightmap) features.push('lightmap');
  if (features.length === 0) features.push('unknown');
  return features;
}

export function formatPcCapabilities(caps: PcCapabilities): string {
  const lines = [
    `backend=${caps.backend} webgl2=${caps.webgl2} webgpu=${caps.webgpu}`,
    `renderer=${caps.renderer ?? 'unknown'} software=${caps.software === null ? 'unknown' : caps.software}`,
    `parallel_compile=${caps.parallelCompileAvailable}`,
    `shader_chunks_version=${caps.shaderChunksVersion ?? 'unknown'} lock=${REQUIRED_SHADER_VERSION} match=${caps.versionMatchesLock}`,
    `chunks glsl=${caps.glslChunksDeclared} wgsl=${caps.wgslChunksDeclared}`,
  ];
  return lines.join('\n');
}

/** Precompute a variant key without importing playcanvas, for host-side mapping. */
export function variantKeyFor(spec: ShaderMaterialSpec): string {
  return buildVariantSignature(spec).key;
}

export { observePcShaderFrame, createPcFrameCompilePort, pcNativeVariantKey } from './pc-shader-frame';

/** Prepare a real PC shader using the host's locked pass, vertex layout and material options.
 * In 2.24.3 constructing the resulting WebglShader issues compileShader/linkProgram. Poll on
 * later budget ticks and leave an unverified result when the driver cannot poll non-blockingly.
 */
export function createPcWebglPrecompilePort(
  graphics: GraphicsDevice,
  prepareShader: (variant: VariantSignature) => Shader | null,
): PcShaderCompilePort {
  const device = graphics as unknown as PcGraphicsDevicePort;
  const parallel = Boolean(device.gl?.getExtension('KHR_parallel_shader_compile'));
  return new PcShaderCompilePort({
    backend: device.isWebGL2 ? 'webgl2' : 'unknown',
    parallelCompileAvailable: parallel,
    createProbe(variant) {
      if (parallel && device.isWebGL2) {
        const shader = prepareShader(variant) as unknown as {
          device: GraphicsDevice; impl?: { glProgram?: WebGLProgram };
        } | null;
        if (shader?.device === graphics && shader.impl?.glProgram) {
          return new WebglProgramProbe(device, shader.impl.glProgram);
        }
      }
      return {
        isComplete: () => true,
        evidence: () => ({ source: null, linkStatus: null, submitted: false, error: null }),
      };
    },
  });
}
