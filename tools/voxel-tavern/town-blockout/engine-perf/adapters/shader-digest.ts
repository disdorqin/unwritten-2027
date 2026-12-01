/**
 * Shader variant accounting for engines that cannot reach their renderer's
 * program cache.
 *
 * `WebGLProbe` counts how many shaders compile in a frame; this digest answers
 * *which* shaders compile. WebGL sets the source with `shaderSource(shader,
 * source)` and later calls argument-less `compileShader(shader)`, so the digest
 * classifies every source at `shaderSource` time by material marker (`#define
 * STANDARD`, `#define LAMBERT`, depth materials, ...) and by the `#define`
 * feature flags that make three.js build a separate program (maps, instancing,
 * vertex colours, shadows, morphing, skinning, ...). Aggregating gives the
 * variant explosion directly: "N compiles across M distinct programs, and 40 of
 * them are LAMBERT+USE_MAP".
 *
 * It is read-only accounting: the original `shaderSource` is always called and
 * the digest never inspects or changes program behaviour.
 */

type AnyFunction = (...args: any[]) => any;
type ProtoLike = Record<string, AnyFunction> & { __townEnginePerfDigest?: ShaderDigest };

export type ShaderVariant = {
  signature: string;
  shaderType: 'vertex' | 'fragment' | 'unknown';
  marker: string;
  features: string[];
  count: number;
  bytes: number;
};

export type ShaderDigestSnapshot = {
  total: number;
  variants: ShaderVariant[];
};

/** Material markers written by three.js shader chunks at the top of a source. */
const MARKER_PATTERN = /#define\s+(LAMBERT|STANDARD|PHYSICAL|PHONG|TOON|MATCAP|BASIC|DEPTH|DISTANCE|NORMAL|POINTS|SPRITE|SHADOW_DEPTH)\b/;
/** Feature defines that change the generated program. */
const FEATURE_PREFIXES = ['USE_'];
const FEATURE_EXACT = new Set([
  'FLAT_SHADED',
  'TONE_MAPPING',
  'DITHERING',
  'NUM_DIR_LIGHTS',
  'NUM_POINT_LIGHTS',
  'NUM_SPOT_LIGHTS',
  'NUM_HEMI_LIGHTS',
  'NUM_RECT_AREA_LIGHTS',
  'NUM_CLIPPING_PLANES',
  'VERTEX_ALPHA',
  'ALPHATEST',
  'ALPHAMAP',
  'LTC',
]);

function classifySource(source: unknown): {shaderType: 'vertex' | 'fragment' | 'unknown'; marker: string; features: string[]; signature: string} {
  const text = typeof source === 'string' ? source : '';
  const shaderType = /gl_FragColor|gl_FragData|#define gl_FragColor/.test(text) ? 'fragment' : text.includes('gl_Position') ? 'vertex' : 'unknown';
  const markerMatch = MARKER_PATTERN.exec(text);
  const marker = markerMatch ? markerMatch[1] : '';
  const features = new Set<string>();
  for (const match of text.matchAll(/#define\s+([A-Z0-9_]+)/g)) {
    const name = match[1];
    if (FEATURE_PREFIXES.some((prefix) => name.startsWith(prefix)) || FEATURE_EXACT.has(name)) features.add(name);
    else if (/^SHADOWMAP_TYPE_/.test(name)) features.add(name);
  }
  // Three replaces light macros with integers before calling shaderSource
  // (r180 and r183). Preserve the actual generated array size, not only
  // the presence of a generic light define.
  for (const match of text.matchAll(/uniform\s+(?:PointLight|DirectionalLight|SpotLight|HemisphereLight)\s+(pointLights|directionalLights|spotLights|hemisphereLights)\s*\[\s*(\d+)\s*\]/g)) {
    features.add(match[1] + '=' + match[2]);
  }
  const sorted = [...features].sort();
  const signature = `${shaderType}|${marker}|${sorted.join(',')}`;
  return {shaderType, marker, features: sorted, signature};
}

/** Exposed for tests: classifies one shader source without installing anything. */
export function classifyShaderSource(source: unknown): {shaderType: 'vertex' | 'fragment' | 'unknown'; marker: string; features: string[]; signature: string} {
  return classifySource(source);
}

export class ShaderDigest {
  private readonly originals = new Map<string, AnyFunction>();
  private readonly variants = new Map<string, ShaderVariant>();
  private total = 0;
  private closed = false;

  private constructor(private readonly proto: ProtoLike) {}

  get installed(): boolean {
    return this.originals.size > 0 && !this.closed;
  }

  /** Installs on a context prototype (browser) or a compatible stub (tests). */
  static install(proto: ProtoLike): ShaderDigest | undefined {
    if (!proto) return undefined;
    if (proto.__townEnginePerfDigest) return proto.__townEnginePerfDigest;
    const original = proto.shaderSource;
    if (typeof original !== 'function') return undefined;
    const digest = new ShaderDigest(proto);
    digest.originals.set('shaderSource', original);
    proto.shaderSource = function patchedShaderSource(this: unknown, shader: unknown, source: unknown, ...rest: unknown[]): unknown {
      if (!digest.closed) digest.record(source);
      return (original as AnyFunction).call(this, shader, source, ...rest);
    };
    proto.__townEnginePerfDigest = digest;
    return digest;
  }

  read(): ShaderDigestSnapshot {
    return {
      total: this.total,
      variants: [...this.variants.values()]
        .map((variant) => ({...variant, features: [...variant.features]}))
        .sort((left, right) => right.count - left.count || left.signature.localeCompare(right.signature)),
    };
  }

  reset(): void {
    this.variants.clear();
    this.total = 0;
  }

  uninstall(): void {
    this.closed = true;
    for (const [name, original] of this.originals) {
      try {
        (this.proto as Record<string, unknown>)[name] = original;
      } catch {
        /* frozen prototype: the closure is closed anyway */
      }
    }
    this.originals.clear();
    if (this.proto.__townEnginePerfDigest === this) delete this.proto.__townEnginePerfDigest;
  }

  private record(source: unknown): void {
    const classified = classifySource(source);
    this.total += 1;
    const existing = this.variants.get(classified.signature);
    const bytes = typeof source === 'string' ? source.length : 0;
    if (existing) {
      existing.count += 1;
      existing.bytes += bytes;
      return;
    }
    this.variants.set(classified.signature, {...classified, count: 1, bytes});
  }
}
