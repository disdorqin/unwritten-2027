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
  shaderChunksVersion: string | null;
  glslChunksDeclared: boolean;
  wgslChunksDeclared: boolean;
  versionMatchesLock: boolean;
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
    software: detectSoftware(options.renderer ?? device.renderer ?? null),
    shaderChunksVersion: version,
    glslChunksDeclared: options.hasGlslChunks === true,
    wgslChunksDeclared: options.hasWgslChunks === true,
    versionMatchesLock: version === REQUIRED_SHADER_VERSION,
  };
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
    shaderChunksVersion: caps.shaderChunksVersion ?? undefined,
    glslChunksDeclared: caps.glslChunksDeclared || !m.customChunks,
    wgslChunksDeclared: caps.wgslChunksDeclared || !m.customChunks,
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

  constructor(private readonly options: PcPortOptions) {}

  backend(): WarmupBackend { return this.options.backend; }

  parallelCompileAvailable(): boolean { return this.options.parallelCompileAvailable; }

  beginCompile(variant: VariantSignature, language: ShaderLanguage): CompileAttempt {
    const attempt: CompileAttempt = {
      id: `pc-${this.options.backend}-${language}-${variant.key}`,
      variantKey: variant.key,
      language,
    };
    // Idempotent: a variant already dispatched keeps its real probe.
    if (!this.probes.has(attempt.id)) {
      this.probes.set(attempt.id, this.options.createProbe(variant, language));
    }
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
    this.options.onCancel?.(attempt);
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

  constructor(
    private readonly device: PcGraphicsDevicePort,
    private readonly program: WebGLProgram,
  ) {}

  isComplete(): boolean {
    if (this.complete) return true;
    const gl = this.device.gl;
    if (!gl) { this.error = 'no-webgl2-context'; this.complete = true; return true; }
    const ext = this.device.extParallelShaderCompile;
    if (ext) {
      // Non-blocking completion query; no sleep, no synchronous link poll.
      const done = Boolean(gl.getProgramParameter(this.program, ext.COMPLETION_STATUS_KHR));
      if (!done) return false;
    }
    this.complete = true;
    return true;
  }

  evidence(): ShaderCompileEvidence {
    const gl = this.device.gl;
    if (!gl) return { linkStatus: null, submitted: false, source: null, error: this.error ?? 'no-webgl2-context' };
    if (!this.complete) return { linkStatus: null, submitted: false, source: null, error: 'probe-incomplete' };
    let linkStatus: boolean | null = null;
    try {
      linkStatus = Boolean(gl.getProgramParameter(this.program, gl.LINK_STATUS));
      if (!linkStatus) this.error = String(gl.getProgramInfoLog(this.program) ?? 'link-failed');
    } catch (err) {
      this.error = String(err);
    }
    return {
      linkStatus,
      submitted: false,
      source: 'webgl2-link-status',
      error: this.error,
    };
  }
}

/**
 * WebGPU first-hand probe: a pipeline is only real after the caller supplies a
 * submit observation captured from the device. No submit => unverifiable.
 */
export class WebgpuSubmitProbe implements RealEvidenceProbe {
  constructor(
    private readonly submitted: boolean,
    private readonly error: string | null = null,
  ) {}

  isComplete(): boolean { return true; }

  evidence(): ShaderCompileEvidence {
    return {
      linkStatus: this.submitted ? true : null,
      submitted: this.submitted,
      source: 'webgpu-pipeline-submit',
      error: this.error,
    };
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
