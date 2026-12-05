export interface TimingCapability {
  available: boolean;
  source: string | null;
  evidence: string;
}

export interface TimingCapabilities {
  backend: string | null;
  backendEvidence: string | null;
  cpu: { raf: boolean; performanceMarks: boolean };
  gpu: TimingCapability;
  parallelShaderCompile: boolean | null;
  longAnimationFrame: boolean;
  longTask: boolean;
  unknown: readonly string[];
}

export interface CapabilityEnvironment {
  device?: unknown;
  windowLike?: Record<string, unknown>;
}

interface DeviceLike {
  renderer?: string;
  backend?: string;
  deviceType?: string;
  gpuProfiler?: { enabled?: boolean };
  gl?: {
    getExtension?: (name: string) => unknown;
    getParameter?: (parameter: number) => unknown;
  };
  adapter?: { features?: ReadonlySet<string> };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null;
}

export function detectTimingCapabilities(environment: CapabilityEnvironment = {}): TimingCapabilities {
  const device = asRecord(environment.device) as DeviceLike | null;
  const windowLike = environment.windowLike ?? asRecord(globalThis as unknown as Record<string, unknown>) ?? {};
  const unknown: string[] = [];
  let renderer = typeof device?.renderer === 'string' ? device.renderer : '';
  const gl = device?.gl;
  if (!renderer && gl?.getExtension && gl.getParameter) {
    try {
      const extension = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL?: number } | null;
      const parameter = extension?.UNMASKED_RENDERER_WEBGL;
      if (parameter !== undefined) renderer = String(gl.getParameter(parameter) ?? '');
    } catch {
      unknown.push('WEBGL_debug_renderer_info unavailable');
    }
  }
  const backend = typeof device?.backend === 'string' && device.backend.length > 0
    ? device.backend
    : renderer.length > 0 ? renderer : null;
  if (backend === null) unknown.push('backend identity not exposed by device');

  let gpu: TimingCapability = { available: false, source: null, evidence: 'no GPU timing capability detected' };
  if (device?.gpuProfiler) {
    gpu = {
      available: true,
      source: 'playcanvas-gpuProfiler',
      evidence: 'GraphicsDevice.gpuProfiler present; results are asynchronous and must be paired by frame',
    };
  } else if (gl?.getExtension) {
    const disjoint = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    gpu = disjoint
      ? { available: true, source: 'webgl2-EXT_disjoint_timer_query', evidence: 'WebGL2 timer query extension present' }
      : { available: false, source: null, evidence: 'WebGL2 timer query extension absent' };
  } else if (device?.adapter?.features) {
    const timestamp = device.adapter.features.has('timestamp-query');
    gpu = {
      available: timestamp,
      source: timestamp ? 'webgpu-timestamp-query' : null,
      evidence: timestamp ? 'adapter exposes timestamp-query' : 'adapter does not expose timestamp-query',
    };
  }

  let parallelShaderCompile: boolean | null = null;
  if (gl?.getExtension) {
    parallelShaderCompile = Boolean(gl.getExtension('KHR_parallel_shader_compile'));
  } else {
    unknown.push('KHR_parallel_shader_compile not probeable on this device');
  }

  const hasObserver = typeof windowLike.PerformanceObserver === 'function';
  return {
    backend,
    backendEvidence: renderer.length > 0 ? 'unmasked renderer string from device' : (device?.backend ? 'device.backend' : null),
    cpu: {
      raf: typeof windowLike.requestAnimationFrame === 'function',
      performanceMarks: typeof windowLike.performance === 'object' && windowLike.performance !== null,
    },
    gpu,
    parallelShaderCompile,
    longAnimationFrame: hasObserver,
    longTask: hasObserver,
    unknown,
  };
}
