import type { GraphicsDevice } from 'playcanvas';
import { PcShaderCompilePort, WebglProgramProbe, type PcGraphicsDevicePort } from './pc-shader-adapter';
import type { ShaderCompileEvidence } from './shader-warmup';
import type { VariantSignature } from './shader-variants';

interface Encoder { finish(): object }
interface Queue {
  submit(buffers: readonly object[]): void;
  onSubmittedWorkDone(): Promise<void>;
}
interface Device extends PcGraphicsDevicePort {
  draw(...args: unknown[]): void;
  shader?: { id: number; name?: string; impl?: { glProgram?: WebGLProgram } };
  readonly contextLost?: boolean;
  _drawCallsPerFrame: number;
  pipeline?: object;
  commandEncoder?: Encoder;
  wgpu?: {
    queue: Queue;
    pushErrorScope(filter: 'validation'): void;
    popErrorScope(): Promise<{ message: string } | null>;
  };
}

export interface PcDrawEvidence extends ShaderCompileEvidence {
  frame: number;
  shaderId: number;
  variantKey: string;
  name: string | null;
  draws: number;
  /** WebGPU draw groups traced to command buffers passed to GPUQueue.submit. */
  submittedDraws: number | null;
}

const nativeIds = new WeakMap<object, number>();
let nextId = 0;
const observing = new WeakSet<object>();
function nativeId(resource: object): number {
  let id = nativeIds.get(resource);
  if (id === undefined) {
    id = ++nextId;
    nativeIds.set(resource, id);
  }
  return id;
}

/** Identity for the actual shader and linked program/render pipeline in this device session. */
export function pcNativeVariantKey(backend: 'webgpu' | 'webgl2', shaderId: number, resource: object): string {
  return [backend, shaderId, nativeId(resource)].join('/');
}

function absent(error: string | null = null): ShaderCompileEvidence {
  return { source: null, submitted: false, linkStatus: null, error };
}

// Limit hooks to one observed device and restore the original own/inherited property.
function intercept<T extends object, K extends keyof T>(target: T, key: K, wrapper: T[K]): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value: wrapper });
  return () => {
    if (target[key] !== wrapper) return;
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else delete target[key];
  };
}

/** Observe only a host-requested evidence frame. Install before drawing, finish in frameend.
 * Groups distinct native GL programs or WebGPU pipelines. The key is device/session-local.
 * Draws count PlayCanvas draw calls (including its aggregated multi-draw path).
 */
export function observePcShaderFrame(graphics: GraphicsDevice, frame: number) {
  if (!Number.isSafeInteger(frame) || frame < 0) throw new Error('Invalid host frame number');
  if (observing.has(graphics)) throw new Error('A Q2 shader evidence frame is already open');
  const device = graphics as unknown as Device;
  const probes = new Map<string, WebglProgramProbe>();
  const rows = new Map<string, PcDrawEvidence>();
  const encoderKeys = new Map<Encoder, Map<string, number>>();
  const bufferKeys = new WeakMap<object, Map<string, number>>();
  const submittedCounts = new Map<string, number>();
  const restore: (() => void)[] = [];
  const gpu = device.isWebGPU ? device.wgpu : undefined;
  let closed = false;
  let validation: Promise<string | null> = Promise.resolve(null);
  let scopeOpen = false;

  let captureError: string | null = null;
  function finish(error?: unknown) {
    if (closed) return;
    closed = true;
    if (error !== undefined) captureError = String(error);
    for (const undo of restore.splice(0).reverse()) {
      try { undo(); } catch (err) { captureError ??= String(err); }
    }
    encoderKeys.clear();
    observing.delete(graphics);
    if (scopeOpen && gpu) {
      try {
        const scope = gpu.popErrorScope();
        const work = submittedCounts.size ? gpu.queue.onSubmittedWorkDone() : Promise.resolve();
        validation = Promise.all([scope, work]).then(([err]) => err?.message ?? null, String);
      } catch (err) { captureError ??= String(err); }
    }
  }

  function tagEncoder(encoder: Encoder, key: string, count: number) {
    let keys = encoderKeys.get(encoder);
    if (!keys) {
      const newKeys = new Map<string, number>();
      encoderKeys.set(encoder, newKeys);
      const original = encoder.finish;
      restore.push(intercept(encoder, 'finish', function(this: Encoder, ...args: []) {
        try {
          const buffer = original.apply(this, args);
          if (!closed && this === encoder) bufferKeys.set(buffer, newKeys);
          return buffer;
        } catch (error) { finish(error); throw error; }
      }));
      keys = newKeys;
    }
    keys.set(key, (keys.get(key) ?? 0) + count);
  }

  try {
    observing.add(graphics);
    if (gpu) {
      gpu.pushErrorScope('validation');
      scopeOpen = true;
      const submit = gpu.queue.submit;
      restore.push(intercept(gpu.queue, 'submit', function(this: Queue, buffers: readonly object[]) {
        try { submit.call(this, buffers); } catch (error) { finish(error); throw error; }
        if (closed || this !== gpu.queue) return;
        for (const buffer of buffers) {
          for (const [key, draws] of bufferKeys.get(buffer) ?? []) {
            submittedCounts.set(key, (submittedCounts.get(key) ?? 0) + draws);
          }
          bufferKeys.delete(buffer);
        }
      }));
    }
    const draw = device.draw;
    restore.push(intercept(device, 'draw', function(this: Device, ...args: unknown[]) {
      const before = this._drawCallsPerFrame;
      try { draw.apply(this, args); } catch (error) { finish(error); throw error; }
      if (closed || this !== device) return;
      const indirect = args[3] as { count?: number } | undefined;
      // WebGL2 increments its device counter even when an explicit zero skips the native draw.
      if (this.isWebGL2 && !indirect && args[2] === 0) return;
      if (indirect?.count === 0) return;
      const count = this._drawCallsPerFrame - before;
      const shader = this.shader;
      if (!(count > 0) || !shader || !Number.isSafeInteger(shader.id)) return;
      const program = shader.impl?.glProgram;
      const native = this.isWebGL2 ? program : this.pipeline;
      if (!native) return;
      const key = pcNativeVariantKey(this.isWebGL2 ? 'webgl2' : 'webgpu', shader.id, native);
      let row = rows.get(key);
      if (!row) {
        row = { ...absent(), frame, shaderId: shader.id, name: shader.name ?? null, variantKey: key, draws: 0, submittedDraws: gpu ? 0 : null };
        rows.set(key, row);
        if (this.isWebGL2 && program) probes.set(key, new WebglProgramProbe(this, program));
      }
      row.draws += count;
      if (gpu && this.commandEncoder) {
        try { tagEncoder(this.commandEncoder, key, count); } catch (error) { finish(error); }
      }
    }));
  } catch (error) {
    finish();
    throw error;
  }
  return {
    frame,
    finish,
    async results(): Promise<PcDrawEvidence[]> {
      if (!closed) throw new Error('Finish the host evidence frame before reading it');
      let validationError: string | null = null;
      if (gpu) {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          validationError = await Promise.race([
            validation,
            new Promise<string>((resolve) => { timeout = setTimeout(() => resolve('webgpu-validation-timeout'), 5000); }),
          ]);
        } finally { clearTimeout(timeout); }
      }
      const deadline = performance.now() + 5000;
      const pending = new Map(probes);
      while (pending.size > 0) {
        for (const [key, probe] of pending) {
          if (probe.isComplete()) {
            Object.assign(rows.get(key)!, probe.evidence());
            pending.delete(key);
          }
        }
        if (!pending.size || performance.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      for (const key of pending.keys()) Object.assign(rows.get(key)!, absent('KHR-completion-timeout'));
      for (const [key, submittedDraws] of submittedCounts) {
        Object.assign(rows.get(key)!, {
          source: 'webgpu-pipeline-submit', submitted: true, submittedDraws, linkStatus: validationError === null, error: validationError,
        });
      }
      const error = captureError ?? (device.contextLost ? 'device-lost' : null);
      if (error) for (const row of rows.values()) Object.assign(row, { error, linkStatus: null });
      return Array.from(rows.values());
    },
  };
}

/** AB schedules its existing warmShaders frame. The binding identifies the actual pipeline or
 * program expected from this variant, and cannot be satisfied by another frame's results.
 */
export function createPcFrameCompilePort(
  graphics: GraphicsDevice,
  request: (variant: VariantSignature, signal: AbortSignal) => {
    frame: number;
    expectedVariantKey: string;
    evidence: Promise<readonly PcDrawEvidence[]>;
  },
) {
  const device = graphics as unknown as Device;
  return new PcShaderCompilePort({
    backend: device.isWebGPU ? 'webgpu' : device.isWebGL2 ? 'webgl2' : 'unknown',
    parallelCompileAvailable: Boolean(device.gl?.getExtension('KHR_parallel_shader_compile')),
    createProbe(variant) {
      const controller = new AbortController();
      let result: ShaderCompileEvidence | null = null;
      try {
        const binding = request(variant, controller.signal);
        binding.evidence.then((rows) => {
          result = rows.find((row) => row.variantKey === binding.expectedVariantKey && row.frame === binding.frame)
            ?? absent('requested-variant-missing-in-frame');
        }).catch((error) => { result = absent(String(error)); });
      } catch (error) { result = absent(String(error)); }
      return {
        isComplete: () => result !== null,
        evidence: () => result ?? absent(),
        cancel: () => controller.abort(),
      };
    },
  });
}
