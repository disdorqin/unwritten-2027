/**
 * Low-level WebGL accounting for hosts that cannot instrument their renderer.
 *
 * The probe wraps a context prototype's upload and draw entry points and keeps
 * per-frame counters: draw calls, submitted triangles, buffer bytes uploaded,
 * texture bytes estimated, shader compiles and links. It is intentionally
 * conservative: unknown shapes are counted as zero rather than guessed.
 *
 * Every patched function is restored by `uninstall()`; a probe that failed to
 * install reports `installed === false` and reads as all zero.
 */

export type WebGLProbeFrame = {
  draws: number;
  triangles: number;
  points: number;
  bufferBytes: number;
  textureBytes: number;
  uploadCalls: number;
  shaderCompiles: number;
  shaderLinks: number;
  textureUploads: number;
};

type AnyFunction = (...args: any[]) => any;
type ProtoLike = Record<string, AnyFunction> & { __townEnginePerfProbe?: WebGLProbe };

const DRAW_METHODS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'];
const UPLOAD_METHODS = ['bufferData', 'bufferSubData'];
const TEXTURE_METHODS = ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexSubImage2D'];
const POINTS_MODES = new Set([0 /* POINTS */]);

function byteLengthOf(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
  if (value && typeof value === 'object') {
    const view = value as { byteLength?: unknown; buffer?: { byteLength?: unknown } };
    if (typeof view.byteLength === 'number') return view.byteLength;
    if (typeof view.buffer?.byteLength === 'number') return view.buffer.byteLength;
  }
  return 0;
}

function emptyFrame(): WebGLProbeFrame {
  return {
    draws: 0,
    triangles: 0,
    points: 0,
    bufferBytes: 0,
    textureBytes: 0,
    uploadCalls: 0,
    shaderCompiles: 0,
    shaderLinks: 0,
    textureUploads: 0,
  };
}

export class WebGLProbe {
  private readonly originals = new Map<string, AnyFunction>();
  private frame = emptyFrame();
  private closed = false;

  private constructor(private readonly proto: ProtoLike) {}

  get installed(): boolean {
    return this.originals.size > 0 && !this.closed;
  }

  /** Installs on a context prototype (browser) or a compatible stub (tests). */
  static install(proto: ProtoLike): WebGLProbe | undefined {
    if (!proto) return undefined;
    if (proto.__townEnginePerfProbe) return proto.__townEnginePerfProbe;
    const probe = new WebGLProbe(proto);
    try {
      for (const name of DRAW_METHODS) {
        const original = proto[name];
        if (typeof original !== 'function') continue;
        probe.originals.set(name, original);
        proto[name] = function patchedDraw(this: unknown, mode: number, first: number, count: number, ...rest: unknown[]): unknown {
          if (!probe.closed) {
            probe.frame.draws += 1;
            if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
              if (POINTS_MODES.has(mode)) probe.frame.points += count;
              else probe.frame.triangles += Math.floor(count / 3);
            }
          }
          return original.call(this, mode, first, count, ...rest);
        };
      }
      for (const name of UPLOAD_METHODS) {
        const original = proto[name];
        if (typeof original !== 'function') continue;
        probe.originals.set(name, original);
        proto[name] = function patchedUpload(this: unknown, target: number, data: unknown, ...rest: unknown[]): unknown {
          if (!probe.closed) {
            probe.frame.bufferBytes += byteLengthOf(data);
            probe.frame.uploadCalls += 1;
          }
          return original.call(this, target, data, ...rest);
        };
      }
      for (const name of TEXTURE_METHODS) {
        const original = proto[name];
        if (typeof original !== 'function') continue;
        probe.originals.set(name, original);
        proto[name] = function patchedTexture(this: unknown, ...args: unknown[]): unknown {
          if (!probe.closed) {
            probe.frame.textureUploads += 1;
            const payload = args.find((value) => value && typeof value === 'object' && 'byteLength' in (value as object));
            if (payload) probe.frame.textureBytes += byteLengthOf(payload);
          }
          return (original as AnyFunction).apply(this, args);
        };
      }
      for (const name of ['compileShader', 'linkProgram'] as const) {
        const original = proto[name];
        if (typeof original !== 'function') continue;
        probe.originals.set(name, original);
        proto[name] = function patchedShader(this: unknown, ...args: unknown[]): unknown {
          if (!probe.closed) {
            if (name === 'compileShader') probe.frame.shaderCompiles += 1;
            else probe.frame.shaderLinks += 1;
          }
          return (original as AnyFunction).apply(this, args);
        };
      }
    } catch {
      probe.uninstall();
      return undefined;
    }
    if (probe.originals.size === 0) return undefined;
    proto.__townEnginePerfProbe = probe;
    return probe;
  }

  /** Clears the current frame counters; the probe keeps running. */
  beginFrame(): void {
    this.frame = emptyFrame();
  }

  read(): WebGLProbeFrame {
    return { ...this.frame };
  }

  uninstall(): void {
    this.closed = true;
    for (const [name, original] of this.originals) {
      try {
        (this.proto as Record<string, unknown>)[name] = original;
      } catch {
        /* frozen prototype: leave it, the closure is closed anyway */
      }
    }
    this.originals.clear();
    if (this.proto.__townEnginePerfProbe === this) delete this.proto.__townEnginePerfProbe;
  }
}
