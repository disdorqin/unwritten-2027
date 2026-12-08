/**
 * Q2-02: renderer-independent shader variant inventory.
 *
 * Reads material/scene facts supplied by the host and produces a deterministic,
 * de-duplicated variant portfolio. It never imports `playcanvas` (dependency is
 * a controller-level install item) and never claims a shader is compiled: the
 * real compile/link is driven through the injected port in shader-warmup.ts.
 *
 * Official PlayCanvas Skills used as the API contract (2.24):
 *  - shader version must be pinned via `material.shaderChunksVersion = '2.24'`;
 *  - per-device chunks come from `ShaderChunks.get(device, language)`, and every
 *    custom-chunk material must supply BOTH GLSL and WGSL for WebGL2/WebGPU;
 *  - a vertex chunk touching the model matrix must keep the INSTANCING path.
 */

export type RenderPass = 'forward' | 'depth' | 'shadow' | 'ui' | 'skybox' | 'unknown';
export type AlphaMode = 'opaque' | 'test' | 'blend' | 'unknown';
export type ShaderLanguage = 'glsl' | 'wgsl';
export type WorkingSet = 'current' | 'predicted';

export type VertexFeature = 'instancing' | 'skin' | 'morph' | 'uv2' | 'lightmap' | 'unknown';

export const REQUIRED_SHADER_VERSION = '2.24';

export interface ShaderMaterialSpec {
  materialId: string;
  pass?: RenderPass;
  alpha?: AlphaMode;
  /** Exact light count; bucketed in the signature to avoid unbounded variants. */
  lightCount: number;
  shadows: boolean;
  clusteredLighting?: boolean;
  vertexFeatures: readonly VertexFeature[];
  textureSlots: readonly string[];
  /** True when the material overrides shader chunks or uses a ShaderMaterial. */
  customChunks?: boolean;
  shaderChunksVersion?: string;
  glslChunksDeclared?: boolean;
  wgslChunksDeclared?: boolean;
  /** Which working set this material belongs to; `predicted` is warmed after `current`. */
  workingSet?: WorkingSet;
  /** Host identity for the exact engine program and options, when available. */
  programKey?: string;
}

export interface VariantSignature {
  /** Identity of the compiled program family; materialId is deliberately excluded. */
  key: string;
  pass: RenderPass;
  alpha: AlphaMode;
  lightBucket: string;
  shadows: boolean;
  clustered: boolean;
  vertexFeatures: readonly string[];
  textureSignature: string;
  customChunks: boolean;
  shaderChunksVersion: string | null;
  languages: readonly ShaderLanguage[];
  workingSet: WorkingSet;
  sourceMaterialIds: readonly string[];
}

export interface VariantInventory {
  variants: readonly VariantSignature[];
  /** Group count where more than one material shares one program family. */
  sharedProgramFamilies: readonly { key: string; materialIds: readonly string[] }[];
  missingWgsl: readonly string[];
  missingGlsl: readonly string[];
  versionMismatches: readonly string[];
  unknownInputs: readonly string[];
}

const LIGHT_BUCKETS = [0, 1, 2, 4, 8, 16, 32, 64] as const;

export function bucketLights(lightCount: number): string {
  if (!Number.isFinite(lightCount) || lightCount < 0) return 'unknown';
  for (const bucket of LIGHT_BUCKETS) {
    if (lightCount <= bucket) return String(bucket);
  }
  return '64+';
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

export function buildVariantSignature(spec: ShaderMaterialSpec): VariantSignature {
  const pass: RenderPass = spec.pass ?? 'unknown';
  const alpha: AlphaMode = spec.alpha ?? 'unknown';
  const lightBucket = bucketLights(spec.lightCount);
  const vertexFeatures = sortedUnique(spec.vertexFeatures.map(String));
  const textureSignature = sortedUnique(spec.textureSlots).join(',');

  const languages: ShaderLanguage[] = [];
  if (spec.glslChunksDeclared) languages.push('glsl');
  if (spec.wgslChunksDeclared) languages.push('wgsl');
  // Non-custom StandardMaterial variants are provided by the engine for both
  // languages; only custom chunks must explicitly prove both sources exist.
  const customChunks = spec.customChunks === true;
  const shaderChunksVersion = spec.shaderChunksVersion ?? null;

  const fields = [
    spec.programKey ?? (customChunks ? spec.materialId : null),
    pass, alpha, spec.lightCount,
    spec.shadows ? 'shadow' : 'no-shadow',
    spec.clusteredLighting ? 'clustered' : 'unclustered',
    vertexFeatures, sortedUnique(spec.textureSlots),
    customChunks ? 'custom' : 'standard',
    shaderChunksVersion ?? 'version-unknown',
    languages.join('+'),
  ];
  return {
    key: JSON.stringify(fields),
    pass, alpha, lightBucket,
    shadows: spec.shadows,
    clustered: spec.clusteredLighting === true,
    vertexFeatures,
    textureSignature,
    customChunks,
    shaderChunksVersion,
    languages,
    workingSet: spec.workingSet ?? 'current',
    sourceMaterialIds: [spec.materialId],
  };
}

export function inventoryVariants(specs: readonly ShaderMaterialSpec[]): VariantInventory {
  const byKey = new Map<string, VariantSignature>();
  const unknownInputs: string[] = [];
  const missingWgsl: string[] = [];
  const missingGlsl: string[] = [];
  const versionMismatches: string[] = [];

  for (const spec of specs) {
    if (!spec || typeof spec.materialId !== 'string' || spec.materialId.length === 0) {
      unknownInputs.push('unnamed material spec');
      continue;
    }
    if (!spec.pass || spec.pass === 'unknown') unknownInputs.push(`${spec.materialId}:pass`);
    if (!spec.alpha || spec.alpha === 'unknown') unknownInputs.push(`${spec.materialId}:alpha`);
    if (!Number.isFinite(spec.lightCount) || spec.lightCount < 0) unknownInputs.push(`${spec.materialId}:lightCount`);
    if (spec.vertexFeatures.some((feature) => feature === 'unknown')) unknownInputs.push(`${spec.materialId}:vertexFeatures`);
    if (spec.customChunks) {
      if (!spec.wgslChunksDeclared) missingWgsl.push(spec.materialId);
      if (!spec.glslChunksDeclared) missingGlsl.push(spec.materialId);
      if (spec.shaderChunksVersion !== REQUIRED_SHADER_VERSION) {
        versionMismatches.push(`${spec.materialId}:${spec.shaderChunksVersion ?? 'unset'}`);
      }
    }
    const signature = buildVariantSignature(spec);
    const existing = byKey.get(signature.key);
    if (existing) {
      byKey.set(signature.key, {
        ...existing,
        workingSet: existing.workingSet === 'current' ? 'current' : signature.workingSet,
        sourceMaterialIds: sortedUnique([...existing.sourceMaterialIds, spec.materialId]),
      });
    } else {
      byKey.set(signature.key, signature);
    }
  }

  const variants = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
  const sharedProgramFamilies = variants
    .filter((variant) => variant.sourceMaterialIds.length > 1)
    .map((variant) => ({ key: variant.key, materialIds: variant.sourceMaterialIds }));
  return { variants, sharedProgramFamilies, missingWgsl, missingGlsl, versionMismatches, unknownInputs };
}
